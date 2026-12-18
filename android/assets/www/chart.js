/* Rotaeno chart text parser + judgement helpers.
 * Format (from RotaenoChartTool):
 *   # Version 2
 *   # BPM     -> time_ms,bpm
 *   # Tag     -> ignored
 *   # Speed   -> time_ms,speed,smooth
 *   # Note    -> type,time_ms,degree[, ...]
 * type: 0 Tap, 1 Flick, 2 Slide, 4 Rotate, 5 Catch, 11 Trail, other = custom
 * Tap/Flick/Catch: type,time,degree (type may be omitted: time,degree)
 * Slide:  type,time,degree,slideType,end_degree,snap,amount,prev_curv,next_curv
 * Rotate/Trail: type,time,degree,delta,prev_curv,next_curv
 */
(function (root) {
  'use strict';

  var NOTE = { TAP: 0, FLICK: 1, SLIDE: 2, ROTATE: 4, CATCH: 5, BOMB: 6, TRAIL: 11, BOMB_FREE: 21 };
  var NOTE_NAME = { 0: 'tap', 1: 'flick', 2: 'slide', 4: 'rotate', 5: 'catch', 6: 'bomb', 11: 'trail', 21: 'bomb' };

  function num(v) {
    var n = parseFloat(v);
    return isNaN(n) ? null : n;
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
        type: NOTE.SLIDE, time: nums[o], deg: norm360(nums[o + 1]),
        slideType: nums[o + 2], endDeg: norm360(nums[o + 3]),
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
    if (n === 3 && typed(nums)) {
      type = nums[0]; time = nums[1]; deg = nums[2];
    } else if (n === 2) {
      type = NOTE.TAP; time = nums[0]; deg = nums[1];
    } else if (n >= 2) {
      // tolerate unknown/custom rows: first number is type
      type = nums[0]; time = nums[1]; deg = nums[2] === undefined ? 0 : nums[2];
    } else {
      return null;
    }
    return { type: type, time: time, deg: norm360(deg) };
  }

  function norm360(d) {
    d = d % 360;
    if (d < 0) d += 360;
    return d;
  }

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

    chart.duration = chart.notes.length ? chart.notes[chart.notes.length - 1].time : 0;
    return chart;
  }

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
    parseChart: parseChart, speedAt: speedAt, bpmAt: bpmAt,
    judgeTiming: judgeTiming, norm360: norm360,
    NOTE: NOTE, NOTE_NAME: NOTE_NAME
  };
  root.RotaChart = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
