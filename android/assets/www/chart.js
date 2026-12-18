/* Rotaeno chart reader + judgement helpers.
 *
 * Supported inputs:
 *  1. Official V2 text chart (.txt) — format used by RotaenoChartTool / community tools:
 *       # Version 2
 *       # BPM     -> time_ms,bpm
 *       # Tag     -> ignored
 *       # Speed   -> time_ms,speed,smooth
 *       # Note    -> type,time_ms,degree[, ...]
 *     type: 0 Tap, 1 Flick, 2 Slide, 4 Rotate, 5 Catch, 6 Bomb (trail),
 *           11 Trail, 21 Bomb (free), other = custom
 *     Tap/Flick/Catch: type,time,degree (type may be omitted: time,degree)
 *     Slide:  type,time,degree,slideType,end_degree,snap,amount,prev_curv,next_curv
 *     Rotate/Trail: type,time,degree,delta,prev_curv,next_curv
 *     Catch/Bomb-on-trail third field is a guide-trail side selector (0/1);
 *     legacy/hand-written charts may put a raw angle there — both are handled.
 *  2. RCE (RotaenoChartEditor) chart.json — note_type / time(ms) / degree / ...
 *  3. RCE project archives (.rces / .rce) — "RCE\0" (raw) or "RCEZ" (zlib)
 *     container holding chart.json + track.ogg/mp3 (+ bg.png, config.json).
 *
 * Guide-trail degree resolution, speed/time mapping, catch side resolution and
 * slide-node regeneration are ported from RotaenoChartEditor (RotaBotOrg,
 * crates/rce-core chart::{chart,math}, guide_trail.rs, time_mapper.rs).
 * zlib inflate is a small pure-JS implementation (no dependencies).
 */
(function (root) {
  'use strict';

  var NOTE = { TAP: 0, FLICK: 1, SLIDE: 2, ROTATE: 4, CATCH: 5, BOMB: 6, TRAIL: 11, BOMB_FREE: 21 };
  var NOTE_NAME = { 0: 'tap', 1: 'flick', 2: 'slide', 4: 'rotate', 5: 'catch', 6: 'bomb', 11: 'trail', 21: 'bomb' };

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = parseFloat(v);
    return isNaN(n) ? null : n;
  }

  function aNum(v, dflt) {
    var n = num(v);
    return n === null ? dflt : n;
  }

  function splitNums(line) {
    var out = [];
    var parts = line.split(',');
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i].trim();
      if (s === '') return null;
      var n = num(s);
      if (n === null) return null;
      out.push(n);
    }
    return out.length ? out : null;
  }

  function typed(nums) {
    var t = nums[0];
    return (t === 0 || t === 1 || t === 2 || t === 4 || t === 5 || t === 6 || t === 11 || t === 21);
  }

  function makeNote(nums) {
    var t, time, deg, type;
    var n = nums.length;
    // Slide: 8 (untyped) / 9 (typed)
    if ((n === 9 && typed(nums) && nums[0] === 2) || (n === 8 && !typed(nums))) {
      var o = n === 9 ? 1 : 0;
      return {
        // keep raw degrees: official charts use values like endDeg=360 to mean
        // "continue clockwise", so normalizing here would flip the slide shape
        type: NOTE.SLIDE, time: nums[o], deg: nums[o + 1],
        slideType: nums[o + 2], endDeg: nums[o + 3],
        snap: nums[o + 4], amount: nums[o + 5],
        prevCurv: nums[o + 6], nextCurv: nums[o + 7]
      };
    }
    // Rotate / Trail: 5 (untyped) / 6 (typed)
    if ((n === 6 && typed(nums) && (nums[0] === 4 || nums[0] === 11)) || (n === 5 && !typed(nums))) {
      var p = n === 6 ? 1 : 0;
      type = n === 6 ? nums[0] : NOTE.ROTATE;
      return {
        type: type, time: nums[p], deg: norm360(nums[p + 1]),
        delta: nums[p + 2], prevCurv: nums[p + 3], nextCurv: nums[p + 4]
      };
    }
    // Bombs: 6,time,side (on the guide trail) / 21,time,degree (free)
    if (n === 3 && nums[0] === 6) {
      return { type: NOTE.BOMB, time: nums[1], deg: norm360(nums[2] * 180), bomb: true, side: nums[2] };
    }
    if (n === 3 && nums[0] === 21) {
      return { type: NOTE.BOMB_FREE, time: nums[1], deg: norm360(nums[2]), bomb: true };
    }
    // Simple notes: 2 (untyped) / 3 (typed)
    var rawDeg;
    if (n === 3 && typed(nums)) {
      type = nums[0]; time = nums[1]; rawDeg = nums[2];
    } else if (n === 2) {
      type = NOTE.TAP; time = nums[0]; rawDeg = nums[1];
    } else if (n >= 2) {
      // tolerate unknown/custom rows: first number is type
      type = nums[0]; time = nums[1]; rawDeg = nums[2] === undefined ? 0 : nums[2];
    } else {
      return null;
    }
    var out = { type: type, time: time, deg: norm360(rawDeg === undefined ? 0 : rawDeg) };
    if (type === NOTE.CATCH) out.side = rawDeg;   // raw selector/legacy angle, resolved in finalize
    return out;
  }

  function norm360(d) {
    d = d % 360;
    if (d < 0) d += 360;
    return d;
  }

  /* ---------------- math (ported from rce-core chart/math.rs) ---------------- */

  function roundBankers(x) {
    var floor = Math.floor(x);
    var frac = x - floor;
    if (Math.abs(frac - 0.5) < 1e-9) {
      return (floor / 2 === Math.floor(floor / 2)) ? floor : floor + 1;
    }
    return Math.round(x);
  }

  function bezierX(a, b, t) {
    var t1 = 1 - t;
    return 3 * a * t1 * t1 * t + 3 * b * t * t * t1 + t * t * t;
  }

  function bezierY(t) {
    return -2 * t * t * t + 3 * t * t;
  }

  function getYFromX(a, b, ca, cb, x) {
    var l = 0, u = 1, t = 0;
    for (var i = 0; i < 20; i++) {
      t = (l + u) / 2;
      var searchX = bezierX(ca / 100, 1 - cb / 100, t);
      if (searchX < x) l = t; else u = t;
    }
    return bezierY(t) * (b - a) + a;
  }

  /* ---------------- speed / chart-time mapping (rce-core time_mapper.rs) ---------------- */

  function buildTimeMapper(speeds) {
    var pts = [];
    if (!speeds || !speeds.length) {
      pts.push({ song: 0, chart: 0, speed: 1 });
      return pts;
    }
    pts.push({ song: 0, chart: 0, speed: 1 }); // dummy point, game behaviour
    var chartTime = 0, prevSong = 0, prevSpeed = 1;
    for (var i = 0; i < speeds.length; i++) {
      var cur = speeds[i];
      var curSong = cur.time / 1000;
      var ds = curSong - prevSong;
      var dc = (cur.smooth === 1) ? ds * (cur.speed + prevSpeed) * 0.5 : ds * prevSpeed;
      chartTime += dc;
      pts.push({ song: curSong, chart: chartTime, speed: cur.speed });
      prevSong = curSong; prevSpeed = cur.speed;
    }
    return pts;
  }

  function songToChart(pts, song) {
    if (!pts || !pts.length) return song;
    if (pts.length === 1) return pts[0].chart + (song - pts[0].song);
    if (song <= pts[0].song) return pts[0].chart + (song - pts[0].song);
    var lo = 0, hi = pts.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (pts[mid].song <= song) lo = mid; else hi = mid - 1;
    }
    var prev = pts[lo];
    if (lo + 1 >= pts.length) return prev.chart + (song - prev.song) * prev.speed;
    var next = pts[lo + 1];
    var ds = next.song - prev.song;
    if (Math.abs(ds) < 0.0001) return prev.chart;
    var ratio = (song - prev.song) / ds;
    return prev.chart + ratio * (next.chart - prev.chart);
  }

  /* ---------------- guide trail (rce-core guide_trail.rs) ---------------- */

  function buildTrailCalc(chart, tm) {
    var raw = [];
    var trail = chart.trail || [];
    var i, t;
    for (i = 0; i < trail.length; i++) {
      t = trail[i];
      var st = t.time / 1000;
      raw.push({ song: st, deg: t.deg, isDelta: false, pc: t.prevCurv || 0, nc: t.nextCurv || 0 });
      if (t.delta) raw.push({ song: st + 0.001, deg: t.delta, isDelta: true, pc: 0, nc: 0 });
    }
    var notes = chart.notes || [];
    for (i = 0; i < notes.length; i++) {
      var n = notes[i];
      if (n.type !== NOTE.ROTATE) continue;
      var st2 = n.time / 1000;
      var delta = n.delta || 0;
      var pc = n.prevCurv || 0, nc = n.nextCurv || 0;
      raw.push({ song: st2, deg: n.deg, isDelta: false, pc: pc, nc: 0 });
      if (delta !== 0) raw.push({ song: st2 + 0.001, deg: n.deg + delta, isDelta: false, pc: 0, nc: nc });
    }
    if (!raw.length) {
      return {
        hasRealData: false,
        times: [0], songTimes: [0], degrees: [0], pivots: [],
        getDegree: function () { return 0; },
        getCatchDegree: function (ct, isRight) {
          var base = 0, abs = 0;
          return (isRight !== (abs > 180)) ? (abs + 180) % 360 : abs;
        }
      };
    }

    raw.sort(function (a, b) { return a.song - b.song; }); // stable
    var corrected = [];
    var first = raw[0];
    corrected.push({ song: first.song, deg: first.deg, pc: first.pc, nc: first.nc });
    for (i = 1; i < raw.length; i++) {
      var cur = raw[i];
      var prevDeg = corrected[i - 1].deg;
      var newDeg;
      if (cur.isDelta) {
        newDeg = cur.deg + prevDeg;
      } else {
        var diff = cur.deg - prevDeg;
        diff -= Math.floor(diff / 360) * 360;
        if (diff < 0) diff += 360;
        if (diff > 180) diff -= 360;
        if (Math.abs(diff) >= 91) {
          diff -= 180;
          diff -= Math.floor(diff / 360) * 360;
          if (diff > 180) diff -= 360;
        }
        newDeg = prevDeg + diff;
      }
      corrected.push({ song: cur.song, deg: newDeg, pc: cur.pc, nc: cur.nc });
    }

    var pivots = [];
    for (i = 0; i < corrected.length; i++) {
      var c = corrected[i];
      pivots.push({
        chartTime: songToChart(tm, c.song), song: c.song, deg: c.deg,
        prevCurv: c.pc, nextCurv: c.nc
      });
    }
    var firstDeg = pivots[0].deg;
    var lastP = pivots[pivots.length - 1];
    var lastDeg = lastP.deg, lastChart = lastP.chartTime, lastSong = lastP.song;
    pivots.unshift({ chartTime: 0, song: 0, deg: firstDeg, prevCurv: 0, nextCurv: 0 });
    pivots.push({ chartTime: lastChart * 10, song: lastSong * 10, deg: lastDeg, prevCurv: 0, nextCurv: 0 });

    var times = [], songTimes = [], degrees = [];
    for (i = 0; i < pivots.length - 1; i++) {
      var a = pivots[i], b = pivots[i + 1];
      var tA = a.chartTime, stA = a.song, degA = a.deg, ncRaw = a.nextCurv;
      var tB = b.chartTime, stB = b.song, degB = b.deg, pcRaw = b.prevCurv;
      var timeDiff = tB - tA;
      if (timeDiff < 0.0001) continue;
      var ncA = 0, pcB = 0;
      if (timeDiff >= 0.01) { ncA = ncRaw; pcB = pcRaw; }
      var degDiff = Math.abs(degB - degA);
      var steps = Math.floor(Math.max(degDiff * 0.2, timeDiff * 10 + 1));
      if (steps < 1) steps = 1;
      var songDiff = stB - stA;
      for (var s = 0; s <= steps; s++) {
        var tt = s / steps;
        var ct = tA + timeDiff * tt;
        var stt = stA + songDiff * tt;
        var deg = getYFromX(degA, degB, ncA, pcB, tt);
        if (!times.length || Math.abs(ct - times[times.length - 1]) > 0.0001) {
          times.push(ct); songTimes.push(stt); degrees.push(deg);
        }
      }
    }

    function getPrevId(ct) {
      if (!times.length) return 0;
      var lo = 0, hi = times.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (times[mid] <= ct) lo = mid + 1; else hi = mid;
      }
      return lo > 0 ? lo - 1 : 0;
    }

    function getDegree(ct) {
      if (!times.length) return 0;
      if (times.length === 1 || ct <= times[0]) return degrees[0];
      var last = times.length - 1;
      if (ct >= times[last]) return degrees[last];
      var prev = getPrevId(ct);
      var next = Math.min(prev + 1, last);
      if (prev === next) return degrees[prev];
      var td = times[next] - times[prev];
      if (Math.abs(td) < 0.0001) return degrees[prev];
      var ratio = (ct - times[prev]) / td;
      return degrees[prev] + ratio * (degrees[next] - degrees[prev]);
    }

    function getCatchDegree(ct, isRight) {
      var base = getDegree(ct);
      var abs = ((base % 360) + 360) % 360;
      if (isRight !== (abs > 180)) return (abs + 180) % 360;
      return abs;
    }

    return {
      hasRealData: true, times: times, songTimes: songTimes, degrees: degrees,
      pivots: pivots, getDegree: getDegree, getCatchDegree: getCatchDegree
    };
  }

  /* ---------------- slide node regeneration (rce-core chart/chart.rs) ---------------- */

  function buildSlideNodes(chart, n) {
    var amount = Math.floor(aNum(n.amount, 1));
    if (amount < 1) amount = 1;
    if (amount > 1024) amount = 1024;
    var headDeg = aNum(n.deg, 0);
    var endDeg = aNum(n.endDeg, headDeg);
    var pc = aNum(n.prevCurv, 0), nc = aNum(n.nextCurv, 0);
    var nodes = [{ time: n.time, deg: norm360(headDeg) }];
    var snap = aNum(n.snap, 0);
    if (amount >= 2 && snap !== 0) {
      var bpm = bpmAt(chart, n.time);
      var tickDur = 60 / bpm / snap; // seconds
      for (var i = 1; i < amount; i++) {
        var t = i / amount;
        var deg = getYFromX(headDeg, endDeg, pc, nc, t);
        var timeMs = roundBankers((n.time / 1000 + tickDur * i) * 1000);
        nodes.push({ time: timeMs, deg: norm360(deg) });
      }
    }
    return nodes;
  }

  /* ---------------- RCE chart.json ---------------- */

  function parseRceJson(json) {
    if (!json || typeof json !== 'object') throw new Error('不是有效的 chart.json');
    var chart = {
      version: json.version != null ? ('RCE v' + json.version) : 'RCE',
      offset: aNum(json.offset, 0),
      title: json.name || '', difficulty: json.difficulty || '',
      difficultyInfo: json.difficulty_info || '', artist: json.artist || '',
      charter: json.charter || '',
      bpms: [], speeds: [], notes: [], trail: [], unknown: 0, unitScale: 1
    };
    var bpms = json.bpm || [];
    for (var i = 0; i < bpms.length; i++) {
      var b = bpms[i];
      if (num(b.time) !== null && num(b.bpm) !== null) chart.bpms.push({ time: +b.time, bpm: +b.bpm });
    }
    var spd = json.speed || [];
    for (var j = 0; j < spd.length; j++) {
      var s = spd[j];
      if (num(s.time) === null || num(s.speed) === null) continue;
      chart.speeds.push({ time: +s.time, speed: +s.speed, smooth: (s.smooth === 1 || s.smooth === true) ? 1 : 0 });
    }
    if (!chart.bpms.length) chart.bpms.push({ time: 0, bpm: 130 });
    if (!chart.speeds.length) chart.speeds.push({ time: 0, speed: 1, smooth: 0 });

    var trailKeys = {};
    function addTrail(pt) {
      var t = aNum(pt.time, 0);
      var d = aNum(pt.degree, 0);
      var k = Math.round(t) + ':' + Math.round(d * 100);
      if (trailKeys[k]) return;
      trailKeys[k] = 1;
      chart.trail.push({
        time: t, deg: d, delta: aNum(pt.delta, 0),
        prevCurv: aNum(pt.prev_curv != null ? pt.prev_curv : pt.prevCurv, 0),
        nextCurv: aNum(pt.next_curv != null ? pt.next_curv : pt.nextCurv, 0)
      });
    }

    var notes = json.note || [];
    for (var k = 0; k < notes.length; k++) {
      var n = notes[k];
      if (!n) continue;
      var type = (n.type != null) ? +n.type : (n.note_type != null ? +n.note_type : null);
      if (type === null || isNaN(type)) { chart.unknown++; continue; }
      var time = aNum(n.time, 0);
      var deg = aNum(n.degree, 0);
      if (type === 0 || type === 1) {
        chart.notes.push({ type: type, time: time, deg: norm360(deg) });
      } else if (type === 2 || type === 3) {
        chart.notes.push({
          type: NOTE.SLIDE, time: time, deg: deg,
          slideType: aNum(n.slidetype != null ? n.slidetype : n.slideType, 2),
          endDeg: aNum(n.end_degree != null ? n.end_degree : n.endDeg, deg),
          snap: aNum(n.snap, 0), amount: aNum(n.amount, 1),
          prevCurv: aNum(n.prev_curv != null ? n.prev_curv : n.prevCurv, 0),
          nextCurv: aNum(n.next_curv != null ? n.next_curv : n.nextCurv, 0)
        });
      } else if (type === 4) {
        chart.notes.push({
          type: NOTE.ROTATE, time: time, deg: norm360(deg),
          delta: aNum(n.delta, 1),
          prevCurv: aNum(n.prev_curv != null ? n.prev_curv : n.prevCurv, 0),
          nextCurv: aNum(n.next_curv != null ? n.next_curv : n.nextCurv, 0)
        });
      } else if (type === 5) {
        // RCE stores the guide-trail side selector (0 left / 1 right) in degree.
        var cn = { type: NOTE.CATCH, time: time, deg: norm360(deg), side: deg };
        chart.notes.push(cn);
      } else if (type === 11) {
        var tn = {
          type: NOTE.TRAIL, time: time, deg: norm360(deg),
          delta: aNum(n.delta, 0),
          prevCurv: aNum(n.prev_curv != null ? n.prev_curv : n.prevCurv, 0),
          nextCurv: aNum(n.next_curv != null ? n.next_curv : n.nextCurv, 0)
        };
        chart.notes.push(tn);
        addTrail({ time: time, degree: tn.deg, delta: tn.delta, prev_curv: tn.prevCurv, next_curv: tn.nextCurv });
      } else {
        chart.unknown++;
      }
    }
    var jt = json.trail || [];
    for (var m = 0; m < jt.length; m++) addTrail(jt[m]);
    return finalizeChart(chart);
  }

  /* ---------------- finalize: sort, slides, trail, catch sides, duration ---------------- */

  function finalizeChart(chart) {
    if (!chart || chart.finalized) return chart;
    if (!chart.bpms) chart.bpms = [];
    if (!chart.speeds) chart.speeds = [];
    if (!chart.notes) chart.notes = [];
    if (!chart.trail) chart.trail = [];
    chart.notes.forEach(function (n) { if (n.time == null) n.time = 0; if (n.deg == null) n.deg = 0; });
    chart.bpms.sort(function (a, b) { return a.time - b.time; });
    chart.speeds.sort(function (a, b) { return a.time - b.time; });
    chart.notes.sort(function (a, b) { return a.time - b.time; });

    // text charts carry trail points as type-11 notes; RCE carries a trail array
    if (!chart.trail.length) {
      var seen = {};
      chart.notes.forEach(function (n) {
        if (n.type !== NOTE.TRAIL) return;
        var k = Math.round(n.time) + ':' + Math.round(n.deg * 100);
        if (seen[k]) return;
        seen[k] = 1;
        chart.trail.push({
          time: n.time, deg: n.deg, delta: aNum(n.delta, 0),
          prevCurv: aNum(n.prevCurv, 0), nextCurv: aNum(n.nextCurv, 0)
        });
      });
    }
    chart.trail.sort(function (a, b) { return a.time - b.time; });

    chart.notes.forEach(function (n) {
      if (n.type === NOTE.SLIDE) n.nodes = buildSlideNodes(chart, n);
    });

    var tm = buildTimeMapper(chart.speeds);
    var calc = buildTrailCalc(chart, tm);
    chart.timeMapper = tm;
    chart.trailCalc = calc;

    chart.notes.forEach(function (n) {
      if (n.type === NOTE.CATCH || n.type === NOTE.BOMB) {
        if (n.side === 0 || n.side === 1) {
          var ct = songToChart(tm, n.time / 1000);
          n.deg = calc.getCatchDegree(ct, n.side === 1);
        }
      }
    });

    var dur = 0;
    chart.notes.forEach(function (n) {
      if (n.nodes) n.nodes.forEach(function (nd) { if (nd.time > dur) dur = nd.time; });
      if (n.time > dur) dur = n.time;
    });
    chart.trail.forEach(function (t) { if (t.time > dur) dur = t.time; });
    chart.duration = dur;
    chart.finalized = true;
    return chart;
  }

  /* ---------------- official text chart ---------------- */

  function parseChart(text) {
    var chart = { bpms: [], speeds: [], notes: [], version: '', unknown: 0 };
    var section = null;
    var lines = String(text).replace(/\r/g, '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.trim();
      if (line === '') { section = null; continue; }
      if (line.charAt(0) === '#') {
        var h = line.replace(/^#\s*/, '').toLowerCase();
        if (h.indexOf('version') === 0) { chart.version = line; section = null; }
        else if (h === 'bpm') section = 'bpm';
        else if (h === 'tag') section = 'tag';
        else if (h === 'speed') section = 'speed';
        else if (h === 'note') section = 'note';
        else section = null;
        continue;
      }
      var nums = splitNums(line);
      if (!nums) { chart.unknown++; continue; }
      if (section === 'bpm') {
        chart.bpms.push({ time: nums[0], bpm: nums[1] });
      } else if (section === 'speed') {
        chart.speeds.push({ time: nums[0], speed: nums[1], smooth: nums[2] || 0 });
      } else if (section === 'note') {
        var note = makeNote(nums);
        if (note) chart.notes.push(note); else chart.unknown++;
      }
    }
    chart.notes.sort(function (a, b) { return a.time - b.time; });
    chart.bpms.sort(function (a, b) { return a.time - b.time; });
    chart.speeds.sort(function (a, b) { return a.time - b.time; });

    // Charts are written either in seconds (most Rotaeno tools) or in
    // milliseconds (the newer tooling). A whole chart never ends before
    // 1 second, so a tiny last timestamp means "this file is in seconds".
    if (chart.notes.length && chart.notes[chart.notes.length - 1].time < 1000) {
      chart.unitScale = 1000;
      chart.notes.forEach(function (n) { n.time *= 1000; });
      chart.bpms.forEach(function (b) { b.time *= 1000; });
      chart.speeds.forEach(function (s) { s.time *= 1000; });
    } else {
      chart.unitScale = 1;
    }
    return finalizeChart(chart);
  }

  /* ---------------- zlib inflate (RFC1950/1951), pure JS ---------------- */

  function inflateZlib(u8) {
    if (!u8 || u8.length < 2) throw new Error('zlib 数据过短');
    var cmf = u8[0], flg = u8[1];
    if ((cmf & 0x0f) !== 8) throw new Error('不支持的压缩格式');
    if (((cmf << 8) + flg) % 31 !== 0) throw new Error('zlib 头校验失败');
    var pos = 2;
    if (flg & 0x20) {
      if (u8.length < 6) throw new Error('zlib 数据过短');
      pos += 4;
    }
    return inflateRaw(u8, pos);
  }

  function inflateRaw(u8, start) {
    var pos = start;
    var bitBuf = 0, bitCnt = 0;
    var out = [];
    var LIT_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    var LIT_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    var DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    var DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

    function ensureBytes(n) {
      if (pos + n > u8.length) throw new Error('压缩数据不完整');
    }
    function bits(n) {
      while (bitCnt < n) {
        ensureBytes(1);
        bitBuf |= u8[pos++] << bitCnt;
        bitCnt += 8;
      }
      var v = bitBuf & ((1 << n) - 1);
      bitBuf >>>= n;
      bitCnt -= n;
      return v;
    }
    function makeHuff(lengths) {
      var counts = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      var i;
      for (i = 0; i < lengths.length; i++) counts[lengths[i]]++;
      var offs = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (i = 1; i < 15; i++) offs[i + 1] = offs[i] + counts[i];
      var symbols = new Array(lengths.length);
      for (i = 0; i < lengths.length; i++) {
        var len = lengths[i];
        if (len) symbols[offs[len]++] = i;
      }
      return { counts: counts, symbols: symbols };
    }
    function decode(huff) {
      var code = 0, first = 0, index = 0;
      for (var len = 1; len <= 15; len++) {
        code |= bits(1);
        var count = huff.counts[len];
        if (code - count < first) return huff.symbols[index + (code - first)];
        index += count;
        first += count;
        first <<= 1;
        code <<= 1;
      }
      throw new Error('Huffman 码无效');
    }
    var fixedLit = null, fixedDist = null;
    function getFixed() {
      if (fixedLit) return;
      var l = new Array(288);
      for (var i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
      fixedLit = makeHuff(l);
      var d = new Array(32);
      for (var j = 0; j < 32; j++) d[j] = 5;
      fixedDist = makeHuff(d);
    }
    function inflateBlock(litHuff, distHuff) {
      while (true) {
        var sym = decode(litHuff);
        if (sym < 256) {
          out.push(sym);
        } else if (sym === 256) {
          return;
        } else {
          var li = sym - 257;
          if (li < 0 || li >= LIT_BASE.length) throw new Error('长度码越界');
          var len = LIT_BASE[li] + bits(LIT_EXTRA[li]);
          var dsym = decode(distHuff);
          if (dsym < 0 || dsym >= DIST_BASE.length) throw new Error('距离码越界');
          var dist = DIST_BASE[dsym] + bits(DIST_EXTRA[dsym]);
          if (dist > out.length) throw new Error('距离越界');
          for (var i = 0; i < len; i++) out.push(out[out.length - dist]);
        }
      }
    }

    var final = false;
    while (!final) {
      final = bits(1) === 1;
      var btype = bits(2);
      if (btype === 0) {
        bitBuf = 0; bitCnt = 0;
        ensureBytes(4);
        var len = u8[pos] | (u8[pos + 1] << 8);
        var nlen = u8[pos + 2] | (u8[pos + 3] << 8);
        pos += 4;
        if ((len ^ 0xffff) !== nlen) throw new Error('stored 段长度校验失败');
        ensureBytes(len);
        for (var s = 0; s < len; s++) out.push(u8[pos++]);
      } else if (btype === 1) {
        getFixed();
        inflateBlock(fixedLit, fixedDist);
      } else if (btype === 2) {
        var hlit = bits(5) + 257;
        var hdist = bits(5) + 1;
        var hclen = bits(4) + 4;
        var order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
        var clen = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        for (var c = 0; c < hclen; c++) clen[order[c]] = bits(3);
        var clHuff = makeHuff(clen);
        var lengths = [];
        var total = hlit + hdist;
        while (lengths.length < total) {
          var sym = decode(clHuff);
          if (sym < 16) {
            lengths.push(sym);
          } else if (sym === 16) {
            if (!lengths.length) throw new Error('重复码无前置长度');
            var rep = 3 + bits(2), prev = lengths[lengths.length - 1];
            for (var r = 0; r < rep && lengths.length < total; r++) lengths.push(prev);
          } else if (sym === 17) {
            var rep17 = 3 + bits(3);
            for (var r17 = 0; r17 < rep17 && lengths.length < total; r17++) lengths.push(0);
          } else {
            var rep18 = 11 + bits(7);
            for (var r18 = 0; r18 < rep18 && lengths.length < total; r18++) lengths.push(0);
          }
        }
        if (lengths.length !== total) throw new Error('Huffman 表长度不符');
        inflateBlock(makeHuff(lengths.slice(0, hlit)), makeHuff(lengths.slice(hlit)));
      } else {
        throw new Error('无效的 deflate 块类型');
      }
    }
    return new Uint8Array(out);
  }

  /* ---------------- text decoding / RCE archive ---------------- */

  function decodeUtf8(bytes) {
    var text;
    if (typeof TextDecoder !== 'undefined') {
      text = new TextDecoder('utf-8').decode(bytes);
    } else {
      var bin = '';
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      try { text = decodeURIComponent(escape(bin)); } catch (e) { text = bin; }
    }
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    return text;
  }

  function extractArchive(u8) {
    if (!u8 || u8.length < 5) throw new Error('归档文件过短');
    var magic = String.fromCharCode(u8[0], u8[1], u8[2], u8[3]);
    var payload;
    if (magic === 'RCEZ') payload = inflateZlib(u8.subarray(4));
    else if (magic === 'RCE\u0000') payload = u8.subarray(4);
    else throw new Error('不是 RCE 归档');
    if (payload.length < 4) throw new Error('归档数据损坏');
    var view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    var count = view.getUint32(0, true);
    var pos = 4;
    var files = {};
    for (var i = 0; i < count; i++) {
      if (pos + 2 > payload.length) throw new Error('归档数据损坏');
      var nameLen = view.getUint16(pos, true); pos += 2;
      if (pos + nameLen + 4 > payload.length) throw new Error('归档数据损坏');
      var nm = decodeUtf8(payload.subarray(pos, pos + nameLen)); pos += nameLen;
      var dataLen = view.getUint32(pos, true); pos += 4;
      if (pos + dataLen > payload.length) throw new Error('归档数据损坏');
      files[nm] = payload.slice(pos, pos + dataLen);
      pos += dataLen;
    }
    return files;
  }

  function mimeFromName(name) {
    var ext = String(name).toLowerCase().split('.').pop();
    if (ext === 'ogg' || ext === 'oga') return 'audio/ogg';
    if (ext === 'mp3') return 'audio/mpeg';
    if (ext === 'wav') return 'audio/wav';
    if (ext === 'm4a' || ext === 'aac') return 'audio/mp4';
    if (ext === 'flac') return 'audio/flac';
    return 'audio/mpeg';
  }

  function toBytes(input) {
    if (input == null) return null;
    if (input instanceof Uint8Array) return input;
    if (typeof ArrayBuffer !== 'undefined' && input instanceof ArrayBuffer) return new Uint8Array(input);
    if (input.buffer && typeof ArrayBuffer !== 'undefined' && input.buffer instanceof ArrayBuffer) {
      return new Uint8Array(input.buffer, input.byteOffset || 0, input.byteLength);
    }
    return null;
  }

  function displayNameFor(chart, name) {
    var t = chart.title || '';
    if (t) {
      var s = String(t);
      if (chart.difficulty) s += ' [' + chart.difficulty + ']';
      return s;
    }
    return name || '谱面';
  }

  function fromArchive(files, name) {
    var keys = Object.keys(files);
    var chartBytes = null;
    for (var i = 0; i < keys.length; i++) {
      if (/(^|\/)chart\.json$/i.test(keys[i])) { chartBytes = files[keys[i]]; break; }
    }
    if (!chartBytes) {
      for (var j = 0; j < keys.length; j++) {
        if (!/\.json$/i.test(keys[j])) continue;
        try {
          var maybe = JSON.parse(decodeUtf8(files[keys[j]]));
          if (maybe && (maybe.note || maybe.note_type)) { chartBytes = files[keys[j]]; break; }
        } catch (e) {}
      }
    }
    if (!chartBytes) throw new Error('归档里没有 chart.json');
    var chart = parseRceJson(JSON.parse(decodeUtf8(chartBytes)));
    var audioBytes = null, audioName = '';
    var prefer = ['track.ogg', 'track.mp3', 'track.wav', 'audio.ogg', 'audio.mp3', 'song.ogg', 'song.mp3'];
    for (var p = 0; p < prefer.length; p++) {
      if (files[prefer[p]]) { audioBytes = files[prefer[p]]; audioName = prefer[p]; break; }
    }
    if (!audioBytes) {
      for (var q = 0; q < keys.length; q++) {
        if (/\.(ogg|oga|mp3|wav|m4a|aac|flac)$/i.test(keys[q])) {
          audioBytes = files[keys[q]]; audioName = keys[q]; break;
        }
      }
    }
    return {
      chart: chart, displayName: displayNameFor(chart, name),
      audioBytes: audioBytes, audioMime: audioBytes ? mimeFromName(audioName) : '',
      audioName: audioName, source: 'rce-archive'
    };
  }

  function parseAnyText(text, name) {
    var trimmed = String(text).replace(/^\uFEFF/, '').trim();
    if (trimmed.charAt(0) === '{') {
      var json = JSON.parse(trimmed);
      var chart = parseRceJson(json);
      return { chart: chart, displayName: displayNameFor(chart, name), audioBytes: null, audioMime: '', audioName: '', source: 'rce-json' };
    }
    var chart2 = parseChart(text);
    return { chart: chart2, displayName: name || '谱面', audioBytes: null, audioMime: '', audioName: '', source: 'txt' };
  }

  function parseAny(input, name) {
    var bytes = toBytes(input);
    if (!bytes) return parseAnyText(input, name);
    if (bytes.length >= 5) {
      var m0 = bytes[0], m1 = bytes[1], m2 = bytes[2], m3 = bytes[3];
      if (m0 === 0x52 && m1 === 0x43 && m2 === 0x45 && (m3 === 0x00 || m3 === 0x5a)) {
        return fromArchive(extractArchive(bytes), name);
      }
    }
    return parseAnyText(decodeUtf8(bytes), name);
  }

  /* ---------------- judgement helpers (unchanged) ---------------- */

  function speedAt(chart, t) {
    var s = 1;
    for (var i = 0; i < chart.speeds.length; i++) {
      if (chart.speeds[i].time <= t) s = chart.speeds[i].speed;
      else break;
    }
    return s > 0 ? s : 1;
  }

  function bpmAt(chart, t) {
    var b = 120;
    for (var i = 0; i < chart.bpms.length; i++) {
      if (chart.bpms[i].time <= t) b = chart.bpms[i].bpm;
      else break;
    }
    return b > 0 ? b : 120;
  }

  /* windows in chart-time ms (identical at any playback rate) */
  var WINDOW = {
    0: { pp: 40, p: 80, g: 130 },     // tap
    1: { pp: 80, p: 130, g: 130, flickOnly: true }, // flick: 0..+80 / +80..+130
    2: { pp: 80, p: 130, g: 130 },    // slide
    5: { pp: 25, p: 68, g: 125 }      // catch (angle-degrees reused as loose time buckets)
  };

  function judgeTiming(type, delta) {
    var w = WINDOW[type] || WINDOW[0];
    if (type === 1) { // flick: no early hit
      if (delta < 0) return delta < -35 ? 'miss' : 'good';
      if (delta <= w.pp) return 'perfect+';
      if (delta <= w.g) return 'good';
      return 'miss';
    }
    var a = Math.abs(delta);
    if (a <= w.pp) return 'perfect+';
    if (a <= w.p) return 'perfect';
    if (a <= w.g) return 'good';
    return 'miss';
  }

  var api = {
    parseChart: parseChart, parseRceJson: parseRceJson, parseAny: parseAny,
    extractArchive: extractArchive, inflateZlib: inflateZlib,
    finalizeChart: finalizeChart, buildTimeMapper: buildTimeMapper, songToChart: songToChart,
    buildTrailCalc: buildTrailCalc, buildSlideNodes: buildSlideNodes,
    roundBankers: roundBankers, getYFromX: getYFromX,
    speedAt: speedAt, bpmAt: bpmAt, judgeTiming: judgeTiming, norm360: norm360,
    NOTE: NOTE, NOTE_NAME: NOTE_NAME
  };
  root.RotaChart = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
