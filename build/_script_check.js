
(function () {
  'use strict';
  var RC = window.RotaChart;
  if (!RC) { document.body.innerHTML = '<p style="padding:20px">chart.js missing</p>'; return; }

  var NOTE = RC.NOTE;
  var bridge = (window.AndroidBridge && window.AndroidBridge.getAppVersion) ? window.AndroidBridge : null;

  var el = {
    cv: document.getElementById('field'),
    banner: document.getElementById('banner'),
    timeLabel: document.getElementById('timeLabel'),
    seek: document.getElementById('seek'),
    play: document.getElementById('btnPlay'),
    speed: document.getElementById('speed'),
    speedVal: document.getElementById('speedVal'),
    ab: document.getElementById('btnAB'),
    reset: document.getElementById('btnReset'),
    chartInfo: document.getElementById('chartInfo'),
    stat: document.getElementById('stat'),
    sheet: document.getElementById('sheet'),
    hist: document.getElementById('hist'),
    offset: document.getElementById('offset'),
    offsetVal: document.getElementById('offsetVal'),
    fall: document.getElementById('fall'),
    fallVal: document.getElementById('fallVal'),
    size: document.getElementById('size'),
    sizeVal: document.getElementById('sizeVal'),
    rot: document.getElementById('rot'),
    rotVal: document.getElementById('rotVal'),
    rotMode: document.getElementById('btnRotMode'),
    rotSens: document.getElementById('rotSens'),
    rotSensVal: document.getElementById('rotSensVal'),
    rotSupport: document.getElementById('rotSupport'),
    calib: document.getElementById('btnCalib'),
    pitch: document.getElementById('btnPitch'),
    click: document.getElementById('btnClick'),
    auto: document.getElementById('btnAuto'),
    kind: document.getElementById('btnKind'),
    judge: document.getElementById('judge'),
    combo: document.getElementById('combo'),
    acc: document.getElementById('acc'),
    panel: document.getElementById('btnPanel')
  };
  var ctx = el.cv.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 3);

  var S = {
    chart: null, notes: [], audio: null, audioURL: null,
    playing: false, rate: 0.5, speed: 1,
    t0: 0, pausedAt: 0, baseChartT: 0, startWall: 0,
    offsetMs: 0, fallMs: 1600, noteScale: 11, viewAngle: 0, manualRot: 0,
    rotMode: 'off', rotSens: 1, deviceAngle: 0,
    auto: false, kind: 'both', metronome: false, preserve: true,
    ab: null, abStage: 0,
    stats: { pp: 0, p: 0, g: 0, miss: 0, offsets: [], early: 0, late: 0 },
    effects: [], particles: [], lastJudge: '', judgFx: [],
    filters: { tap: true, flick: true, slide: true, catch: true, rotate: false },
    chartName: '', audioName: '',
    totalWeight: 1, scoreWeight: 1,
    live: { score: 0, clear: 0, combo: 0, fc: true, ap: true, prefix: '' }
  };
  var geom = { w: 0, h: 0, cx: 0, cy: 0, R: 0, rHit: 0 };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function shortestDelta(from, to) {
    var d = ((to - from + 540) % 360) - 180;
    return d;
  }
  function fmt(ms) {
    if (!isFinite(ms) || ms < 0) ms = 0;
    var total = Math.floor(ms / 100) / 10;
    var m = Math.floor(total / 60);
    var s = total - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  // Rotaeno charts use clock angles: 0 deg = up, 90 deg = right, so canvas angle = deg - 90.
  function angleOf(n) { return (n.deg - 90) * Math.PI / 180; }

  /* ---------------- audio ---------------- */
  function ensureAudio() {
    if (S.audio) return S.audio;
    var a = document.createElement('audio');
    a.preload = 'auto';
    a.addEventListener('error', onAudioError);
    S.audio = a;
    return a;
  }
  function onAudioError() {
    if (!S.audio) return;
    if (bridge && bridge.getFallbackAudioUrl) {
      var url = bridge.getFallbackAudioUrl();
      if (url && S.audio.src !== url) {
        S.audio.src = url;
        S.audio.load();
        return;
      }
    }
    setInfo((S.chartName || '谱面') + ' · 音频读取失败（可以只用内部时钟练习）');
  }
  function applyRate() {
    var a = S.audio;
    if (!a) return;
    a.playbackRate = S.rate;
    try { a.preservesPitch = S.preserve; a.mozPreservesPitch = S.preserve; a.webkitPreservesPitch = S.preserve; } catch (e) {}
  }
  function hasAudio() { return !!(S.audio && S.audio.src); }
  function audioBpmOk() { return hasAudio() && S.audio.readyState >= 2; }
  function audioNow() {
    if (!audioBpmOk()) return null;
    var ct = S.audio.currentTime * 1000;
    if (!isFinite(ct) || ct < 0) return null;
    return ct + S.offsetMs;
  }
  function chartTime() {
    var a = audioNow();
    if (a !== null && (S.playing || S.audio.paused === false)) return a;
    if (S.playing) return (performance.now() - S.startWall) * S.rate + S.baseChartT;
    return Math.max(0, S.pausedAt);
  }
  function duration() {
    if (!S.chart) return 0;
    var d = S.chart.duration + 2000;
    if (hasAudio() && S.audio.duration && isFinite(S.audio.duration)) d = Math.max(d, S.audio.duration * 1000 + 200);
    return d;
  }

  function play() {
    if (!S.chart) return;
    S.playing = true;
    S.baseChartT = Math.max(0, S.pausedAt);
    S.startWall = performance.now();
    applyRate();
    if (hasAudio()) {
      try {
        var target = Math.max(0, S.baseChartT - S.offsetMs) / 1000;
        if (Math.abs(S.audio.currentTime - target) > 0.25) S.audio.currentTime = target;
        var p = S.audio.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    if (bridge && bridge.keepScreenOn) bridge.keepScreenOn(true);
    el.play.textContent = '暂停';
    document.body.classList.add('gplay');
    document.body.classList.remove('showpanel');
    el.sheet.classList.remove('open');
  }
  function pause() {
    if (!S.playing) return;
    S.pausedAt = chartTime();
    S.playing = false;
    if (hasAudio()) { try { S.audio.pause(); } catch (e) {} }
    if (bridge && bridge.keepScreenOn) bridge.keepScreenOn(false);
    el.play.textContent = '播放';
    if (S.chart) document.body.classList.add('showpanel');
  }
  function togglePlay() { if (S.playing) pause(); else play(); }

  function seek(ms) {
    ms = clamp(ms, 0, duration());
    S.pausedAt = ms;
    S.baseChartT = ms;
    S.startWall = performance.now();
    S.notes.forEach(function (st) {
      var judged = st.result;
      if (judged && st.n.time > ms) { st.result = null; st.autoMissed = false; recount(); }
    });
    if (hasAudio()) {
      try {
        var target = Math.max(0, ms - S.offsetMs) / 1000;
        var was = S.playing;
        if (was) S.audio.pause();
        S.audio.currentTime = Math.min(target, (S.audio.duration || target + 1));
        if (was) S.audio.play().catch(function () {});
      } catch (e) {}
    }
    updateTimeUI(ms);
  }

  /* ---------------- chart ---------------- */
  // slide 子节点由 chart.js（移植自 RCE regenerate_slide_notes）预先计算在 n.nodes：
  // 头节点 time,deg；后续 i=1..amount-1：t=i/amount，间隔=60/bpm/snap 秒，角度按曲率贝塞尔插值。
  function slideIntervalMs(chart, n) {
    var bpm = RC.bpmAt(chart, n.time) || 120;
    var snap = (n.snap && n.snap > 0) ? n.snap : 4;
    return (60000 / bpm) / snap;
  }
  function expandSlide(chart, n) {
    var nodes = (n.nodes && n.nodes.length) ? n.nodes : null;
    if (!nodes) {
      var amount = Math.max(1, Math.min(1024, Math.floor(n.amount || 1)));
      nodes = [{ time: n.time, deg: n.deg }];
      var snap = n.snap || 0;
      if (amount >= 2 && snap > 0) {
        var bpm = RC.bpmAt(chart, n.time) || 120;
        var pc = n.prevCurv || 0, nc = n.nextCurv || 0;
        var endDeg = n.endDeg == null ? n.deg : n.endDeg;
        for (var k = 1; k < amount; k++) {
          var t = k / amount;
          nodes.push({
            time: RC.roundBankers((n.time / 1000 + (60 / bpm / snap) * k) * 1000),
            deg: RC.norm360(RC.getYFromX(n.deg, endDeg, pc, nc, t))
          });
        }
      }
    }
    var count = nodes.length;
    return nodes.map(function (nd, idx) {
      return {
        type: NOTE.SLIDE, time: nd.time, deg: nd.deg,
        slideType: n.slideType, endDeg: n.endDeg, snap: n.snap, amount: n.amount,
        slideNode: true, slideIndex: idx, slideCount: count
      };
    });
  }
  function setChart(chart, name) {
    S.chart = chart;
    S.chartName = name || '谱面';
    var list = [];
    var O = 0, Sl = 0;
    chart.notes.forEach(function (n) {
      // 旋转是指令不是判定点（是否计分待对照官方机制核实）——不进 S.notes/judgeNotes
      if (n.type === NOTE.ROTATE) return;
      // 关掉的种类不进 S.notes：既不计分也不判定；bomb/trail 不受种类过滤影响
      if (!n.bomb && n.type !== NOTE.TRAIL && !S.filters[kindKey(n.type)]) return;
      if (n.type === NOTE.SLIDE) {
        Sl++;
        var nodes = expandSlide(chart, n);
        var w = 0.25 / nodes.length;
        nodes.forEach(function (nn) {
          list.push({ n: nn, result: null, delta: 0, autoMissed: false, born: 0, w: w });
        });
        return;
      }
      list.push({ n: n, result: null, delta: 0, autoMissed: false, born: 0, w: 1 });
      if (n.bomb || n.type === NOTE.TRAIL) return;
      O++;
    });
    list.sort(function (a, b) { return a.n.time - b.n.time; });
    S.notes = list;
    S.totalWeight = O + 0.25 * Sl;
    S.scoreWeight = 1.01 * O + 0.2525 * Sl;
    S.judgFx = [];
    S.effects = [];
    S.particles = [];
    resetStats();
    pause();
    S.pausedAt = 0; S.baseChartT = 0;
    S.judgeNotes = S.notes.filter(function (s) { return !s.n.bomb && s.n.type !== NOTE.TRAIL; });
    document.body.classList.add('gplay');
    document.body.classList.add('showpanel');
    el.sheet.classList.remove('open');
    el.banner.style.display = 'none';
    setInfo(buildInfo());
    updateTimeUI(0);
    draw();
  }
  function buildInfo() {
    var c = S.chart;
    if (!c) return '未载入谱面 · 点右上角「谱面」开始';
    var counts = { 0: 0, 1: 0, 2: 0, 4: 0, 5: 0, 11: 0 };
    c.notes.forEach(function (n) { if (counts[n.type] === undefined) counts[n.type] = 0; counts[n.type]++; });
    var parts = [];
    var trailCount = (c.trail && c.trail.length) ? c.trail.length : counts[11];
    if (counts[0]) parts.push('tap ' + counts[0]);
    if (counts[1]) parts.push('flick ' + counts[1]);
    if (counts[2]) parts.push('slide ' + counts[2]);
    if (counts[5]) parts.push('catch ' + counts[5]);
    if (counts[4]) parts.push('rotate ' + counts[4]);
    if (trailCount) parts.push('trail ' + trailCount);
    if (counts[6]) parts.push('bomb ' + counts[6]);
    if (counts[21]) parts.push('bomb ' + counts[21]);
    var bpm = c.bpms.length ? Math.round(c.bpms[0].bpm) : 120;
    return S.chartName + ' · ' + c.notes.length + ' 音符 · 时长 ' + fmt(c.duration) + ' · ' + parts.join(' / ') + ' · BPM ' + bpm;
  }
  function setInfo(text) { el.chartInfo.textContent = text; }

  var audioObjectURL = null;
  function releaseAudioObjectURL() {
    if (audioObjectURL) {
      try { URL.revokeObjectURL(audioObjectURL); } catch (e) {}
      audioObjectURL = null;
    }
  }
  function setAudioSource(url, name, ownObjectURL) {
    releaseAudioObjectURL();
    if (ownObjectURL) audioObjectURL = url;
    var a = ensureAudio();
    if (name) S.audioName = name;
    a.src = url;
    a.load();
    applyRate();
    if (bridge && bridge.keepScreenOn) bridge.keepScreenOn(true);
  }
  // 统一入口：text / chart.json 文本 / ArrayBuffer(Uint8Array)；支持官方 V2 txt、
  // RCE chart.json、RCE 归档（.rces/.rce，RCEZ 压缩或 RCE\0 原始，自动取出音频）。
  function loadChartFromData(data, name) {
    var res = RC.parseAny(data, name);
    var chart = res && res.chart;
    if (!chart || !chart.notes.length) { setInfo('这个谱面里没有可用的音符行'); return; }
    if (res.audioBytes && res.audioBytes.length) {
      try {
        var blob = new Blob([res.audioBytes], { type: res.audioMime || 'audio/mpeg' });
        var url = URL.createObjectURL(blob);
        setAudioSource(url, res.audioName || name || '内嵌音频', true);
        S.audioName = res.audioName || name || '内嵌音频';
      } catch (e) { setInfo('内嵌音频读取失败: ' + e.message); }
    }
    setChart(chart, res.displayName || name || '谱面');
  }
  function loadChartFromText(text, name) {
    loadChartFromData(text, name);
  }

  /* ---------------- judging ---------------- */
  function recount() {
    var st = { pp: 0, p: 0, g: 0, miss: 0, offsets: [], early: 0, late: 0 };
    S.notes.forEach(function (s) {
      var r = s.result;
      if (!r) return;
      if (r === 'perfect+') st.pp++;
      else if (r === 'perfect') st.p++;
      else if (r === 'good') st.g++;
      else if (r === 'miss') st.miss++;
      if (r !== 'miss' && s.delta !== 0) {
        st.offsets.push(s.delta);
        if (s.delta < 0) st.early++; else st.late++;
      }
    });
    S.stats = st;
    drawHist();
    layoutStats();
  }
  function resetStats() { S.stats = { pp: 0, p: 0, g: 0, miss: 0, offsets: [], early: 0, late: 0 }; drawHist(); layoutStats(); }

  function layoutStats() {
    var st = S.stats;
    var sum = 0;
    for (var i = 0; i < st.offsets.length; i++) sum += st.offsets[i];
    var mean = st.offsets.length ? Math.round(sum / st.offsets.length) : 0;
    var judged = st.pp + st.p + st.g + st.miss;
    el.stat.textContent = 'P+ ' + st.pp + ' · P ' + st.p + ' · G ' + st.g + ' · MISS ' + st.miss +
      ' | 平均偏差 ' + (mean > 0 ? '+' : '') + mean + 'ms | 早 ' + st.early + ' / 晚 ' + st.late +
      ' | 已打 ' + judged;
    var total = st.pp + st.p + st.g + st.miss;
    var acc = total ? (st.pp * 1 + st.p * 0.9 + st.g * 0.5) / total * 100 : 0;
    el.acc.textContent = total ? ('准度 ' + acc.toFixed(1) + '% · ' + total + '/' + (S.judgeNotes ? S.judgeNotes.length : S.notes.length)) : '';
    el.combo.textContent = '';

    // 逐项按权重计分：普通音符 w=1，slide 子节点 w=0.25/节点数 → 整条 slide 仍为 0.25。
    // 命中规则沿用旧版：P+ 1.01、P 1、G 0.2525、slide 非 miss 1.01；clear：P/P+ +1、G 0、miss -3、slide 非 miss +0.25、slide miss -0.75。
    var combo = 0;
    var fc = true, ap = true;
    var scoreVal = 0, clearVal = 0;
    for (var j = 0; j < S.notes.length; j++) {
      var s = S.notes[j], n = s.n, r = s.result;
      if (!r || n.bomb || n.type === NOTE.TRAIL) continue;
      var w = s.w || 1;
      var isSlide = n.type === NOTE.SLIDE;
      if (r === 'perfect+') {
        scoreVal += w * 1.01; clearVal += w; combo++;
      } else if (r === 'perfect') {
        scoreVal += isSlide ? w * 1.01 : w; clearVal += w; combo++; ap = false;
      } else if (r === 'good') {
        scoreVal += isSlide ? w * 1.01 : w * 0.2525; clearVal += isSlide ? w : 0; combo++; ap = false;
      } else if (r === 'miss') {
        clearVal -= w * 3; combo = 0; fc = false; ap = false;
      }
    }
    var sw = S.scoreWeight > 0 ? S.scoreWeight : 1;
    var tw = S.totalWeight > 0 ? S.totalWeight : 1;
    var score = Math.floor(1000000 * scoreVal / sw);
    if (score > 1000000) score = 1000000;
    if (score < 0) score = 0;
    var clear = 100 * clearVal / tw;
    clear = clamp(clear, 0, 100);
    S.live = {
      score: score, clear: clear, combo: combo,
      fc: fc, ap: ap, prefix: ap ? 'P. ' : (fc ? 'F. ' : '')
    };
  }

  function pushFx(sa, text, color) {
    S.judgFx.push({ a: sa, text: text, color: color, life: 1 });
    if (S.judgFx.length > 6) S.judgFx.shift();
  }
  function feedback(verdict, delta, sa) {
    if (verdict === 'miss') pushFx(sa, 'MISS', 'rgba(150,160,175,0.9)');
    else if (verdict === 'perfect+') pushFx(sa, 'PERFECT+', '#ffd21f');
    else if (verdict === 'perfect') pushFx(sa, 'PERFECT', '#ffd21f');
    else pushFx(sa, 'GOOD', '#e8ecf2');
  }

  function judgeNote(st, delta) {
    var verdict = RC.judgeTiming(st.n.type, delta);
    st.result = verdict;
    st.delta = delta;
    var sa = angleOf(st.n) + S.viewAngle;
    if (verdict === 'miss') {
      S.stats.miss++;
      spawnParticles(sa, 'miss');
    } else {
      if (verdict === 'perfect+') S.stats.pp++;
      else if (verdict === 'perfect') S.stats.p++;
      else S.stats.g++;
      S.stats.offsets.push(delta);
      if (delta < 0) S.stats.early++; else if (delta > 0) S.stats.late++;
      spawnParticles(sa, verdict);
      spawnRing(sa, st.n.type);
    }
    feedback(verdict, delta, sa);
    S.lastJudge = verdict;
    layoutStats();
    drawHist();
  }

  function normDiff(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
  function kindKey(type) { return RC.NOTE_NAME[type] || 'tap'; }
  function screenHitPoint(n) {
    var sa = angleOf(n) + S.viewAngle;
    return { x: geom.cx + Math.cos(sa) * geom.R, y: geom.cy + Math.sin(sa) * geom.R, a: sa };
  }
  function onScreen(x, y) { return x >= 0 && x <= geom.w && y >= 0 && y <= geom.h; }

  function pendingSlideNear(px, py) {
    if (!S.chart || !S.playing || !S.filters.slide) return false;
    var t = chartTime();
    var m = Math.min(geom.w, geom.h);
    var posTol = Math.max(46, m * 0.075);
    for (var i = 0; i < S.judgeNotes.length; i++) {
      var st = S.judgeNotes[i];
      if (st.result || st.n.type !== NOTE.SLIDE) continue;
      var dt = st.n.time - t;
      if (dt < -400 || dt > 300) continue;
      var hp = screenHitPoint(st.n);
      if (Math.hypot(px - hp.x, py - hp.y) <= posTol * 1.15) return true;
    }
    return false;
  }

  function hitAt(px, py, onlySlide) {
    if (!S.chart || !S.playing) return;
    var t = chartTime();
    var m = Math.min(geom.w, geom.h);
    var dx = px - geom.cx, dy = py - geom.cy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var ang = Math.atan2(dy, dx);
    var posTol = Math.max(46, m * 0.075);
    var best = null, bestScore = 1e9;
    for (var i = 0; i < S.judgeNotes.length; i++) {
      var st = S.judgeNotes[i];
      if (st.result) continue;
      if (!S.filters[kindKey(st.n.type)]) continue;
      if (onlySlide && st.n.type !== NOTE.SLIDE) continue;
      var dt = st.n.time - t;
      if (dt < -200 || dt > 260) continue;
      var hp = screenHitPoint(st.n);
      if (S.kind !== 'timing' && !onScreen(hp.x, hp.y)) continue;
      var score;
      if (S.kind === 'timing') {
        var da0 = Math.abs(normDiff(angleOf(st.n) - (ang - S.viewAngle)));
        score = Math.abs(dt) + da0 * 30;
      } else if (st.n.type === NOTE.CATCH) {
        var da = Math.abs(normDiff(ang, hp.a));
        if (da > 14 * Math.PI / 180) continue;
        if (Math.abs(dist - geom.R) > posTol * 1.4) continue;
        score = da * 400 + Math.abs(dt) * 0.5;
      } else {
        var d = Math.hypot(px - hp.x, py - hp.y);
        if (d > posTol) continue;
        score = d + Math.abs(dt) * 0.2;
      }
      if (score < bestScore) { bestScore = score; best = st; }
    }
    if (!best) return;
    judgeNote(best, best.n.time - t);
  }

  function autoJudge(t) {
    for (var i = 0; i < S.judgeNotes.length; i++) {
      var st = S.judgeNotes[i];
      if (st.result) continue;
      if (!S.filters[kindKey(st.n.type)]) continue;
      if (S.auto) {
        if (st.n.time <= t) judgeNote(st, 0);
        continue;
      }
      var late = st.n.type === NOTE.CATCH ? 80 : 200;
      if (t > st.n.time + late && !st.autoMissed) {
        st.autoMissed = true;
        judgeNote(st, st.n.time - t);
      }
    }
  }

  /* ---------------- effects ---------------- */
  function spawnParticles(sa, verdict) {
    var color = verdict === 'miss' ? '#64748b' : verdict === 'perfect+' ? '#7dd3fc' : verdict === 'perfect' ? '#facc15' : '#4ade80';
    var bx = geom.cx + Math.cos(sa) * geom.R, by = geom.cy + Math.sin(sa) * geom.R;
    for (var i = 0; i < 12; i++) {
      var a = sa + (Math.random() - 0.5) * 1.6;
      var sp = 50 + Math.random() * 170;
      S.particles.push({
        x: bx, y: by,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 1, color: color, size: 1.2 + Math.random() * 2
      });
    }
  }
  function spawnRing(sa, type) {
    var col = type === NOTE.FLICK ? 'rgba(180,120,255,0.9)' : type === NOTE.SLIDE ? 'rgba(255,210,60,0.9)' :
      type === NOTE.CATCH ? 'rgba(255,110,140,0.9)' : type === NOTE.ROTATE ? 'rgba(255,90,140,0.9)' : 'rgba(160,225,255,0.9)';
    S.effects.push({ a: sa, life: 1, color: col });
  }

  /* ---------------- draw ---------------- */
  function resize() {
    var rect = el.cv.getBoundingClientRect();
    var w = Math.max(1, rect.width), h = Math.max(1, rect.height);
    if (Math.abs(w - geom.w) < 0.5 && Math.abs(h - geom.h) < 0.5) return;
    geom.w = w; geom.h = h;
    el.cv.width = Math.round(w * dpr);
    el.cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    geom.cx = w / 2; geom.cy = h / 2;
    var m = Math.min(w, h);
    geom.R = m * 0.79;
    geom.rHit = geom.R;
    draw();
  }

  function noteRadius(p) {
    p = clamp(p, 0, 1);
    return geom.R * (0.03 + 0.97 * p);
  }

  function draw() {
    var w = geom.w, h = geom.h;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    // 判定圈内：模糊的灰蓝曲绘底色
    if (geom.R > 2) {
      ctx.save();
      ctx.beginPath(); ctx.arc(geom.cx, geom.cy, geom.R, 0, Math.PI * 2); ctx.clip();
      var bg = ctx.createRadialGradient(geom.cx - geom.R * 0.15, geom.cy - geom.R * 0.25, geom.R * 0.05, geom.cx, geom.cy, geom.R * 1.05);
      bg.addColorStop(0, '#53616f');
      bg.addColorStop(0.35, '#36444f');
      bg.addColorStop(0.7, '#1d2833');
      bg.addColorStop(1, '#0b1118');
      ctx.fillStyle = bg;
      ctx.fillRect(geom.cx - geom.R - 2, geom.cy - geom.R - 2, geom.R * 2 + 4, geom.R * 2 + 4);
      var blobs = [
        [-0.45, -0.30, 0.55, 'rgba(190,200,212,0.10)'],
        [0.42, 0.15, 0.62, 'rgba(130,150,175,0.09)'],
        [-0.15, 0.55, 0.48, 'rgba(160,170,185,0.07)'],
        [0.15, -0.55, 0.40, 'rgba(90,110,135,0.10)']
      ];
      for (var b = 0; b < blobs.length; b++) {
        var bx = geom.cx + blobs[b][0] * geom.R, by = geom.cy + blobs[b][1] * geom.R, br = blobs[b][2] * geom.R;
        var g2 = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g2.addColorStop(0, blobs[b][3]);
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(bx - br, by - br, br * 2, br * 2);
      }
      ctx.restore();
    }

    var t = S.chart ? chartTime() : 0;
    var live = !!(S.chart && S.playing);

    if (S.chart) {
      ctx.save();
      ctx.translate(geom.cx, geom.cy);
      ctx.rotate(S.viewAngle);
      drawNotes(t);
      ctx.restore();
    }

    drawRing();
    drawCaptureZones(t);
    drawRotateHints(t);
    drawEffects(live);
    drawJudgeFx(live);
    drawHUD(t);
    drawPauseButton();
  }

  function drawRing() {
    if (geom.R < 2) return;
    var m = Math.min(geom.w, geom.h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(geom.cx, geom.cy, geom.R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248,250,253,0.96)';
    ctx.lineWidth = Math.max(2, m * 0.0085);
    ctx.shadowColor = 'rgba(220,235,255,0.55)';
    ctx.shadowBlur = Math.max(4, m * 0.018);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(geom.cx, geom.cy, geom.R * 1.018, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(225,235,245,0.45)';
    ctx.lineWidth = Math.max(1, m * 0.0022);
    ctx.stroke();
    ctx.restore();
  }

  function drawEffects(live) {
    for (var i = S.effects.length - 1; i >= 0; i--) {
      var e = S.effects[i];
      if (live) e.life -= 0.05;
      if (e.life <= 0) { S.effects.splice(i, 1); continue; }
      var hx = geom.cx + Math.cos(e.a) * geom.R, hy = geom.cy + Math.sin(e.a) * geom.R;
      var rad = geom.R * (0.02 + (1 - e.life) * 0.11);
      ctx.beginPath();
      ctx.arc(hx, hy, rad, 0, Math.PI * 2);
      ctx.strokeStyle = e.color;
      ctx.globalAlpha = e.life * 0.8;
      ctx.lineWidth = Math.max(1.5, geom.R * 0.012 * e.life);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (var j = S.particles.length - 1; j >= 0; j--) {
      var p = S.particles[j];
      if (live) {
        p.life -= 0.035;
        p.x += p.vx * 0.016; p.y += p.vy * 0.016;
        p.vx *= 0.94; p.vy *= 0.94;
      }
      if (p.life <= 0) { S.particles.splice(j, 1); continue; }
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawJudgeFx(live) {
    var m = Math.min(geom.w, geom.h);
    var fs = Math.max(13, m * 0.042);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var i = S.judgFx.length - 1; i >= 0; i--) {
      var f = S.judgFx[i];
      if (live) f.life -= 0.03;
      if (f.life <= 0) { S.judgFx.splice(i, 1); continue; }
      var r = geom.R * (0.50 + (1 - f.life) * 0.06);
      var px = geom.cx + Math.cos(f.a) * r, py = geom.cy + Math.sin(f.a) * r;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(f.a + Math.PI / 2);
      ctx.globalAlpha = Math.min(1, f.life * 1.8);
      ctx.font = '700 ' + fs.toFixed(1) + 'px system-ui, "Microsoft YaHei", sans-serif';
      ctx.fillStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = fs * 0.45;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawCaptureZones(t) {
    if (geom.R < 2) return;
    var m = Math.min(geom.w, geom.h);
    var Z = 12 * Math.PI / 180;
    var glowR = 0, glowL = 0;
    if (S.chart) {
      var travel = S.fallMs / S.speed;
      for (var i = 0; i < S.notes.length; i++) {
        var st = S.notes[i], n = st.n;
        if (n.type !== NOTE.CATCH || st.result) continue;
        var dt = n.time - t;
        if (dt < -200 || dt > travel) continue;
        var sa = angleOf(n) + S.viewAngle;
        var gl = 1 - Math.max(0, dt) / 1200;
        if (Math.cos(sa) >= 0) glowR = Math.max(glowR, gl); else glowL = Math.max(glowL, gl);
      }
    }
    var zones = [[0, glowR], [Math.PI, glowL]];
    for (var z = 0; z < 2; z++) {
      var a = zones[z][0], on = zones[z][1] > 0, glv = clamp(zones[z][1], 0.35, 1);
      ctx.save();
      ctx.translate(geom.cx, geom.cy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.arc(0, 0, geom.R, -Z, Z);
      ctx.strokeStyle = on ? 'rgba(245,250,255,' + (0.5 + 0.5 * glv) + ')' : 'rgba(200,210,225,0.24)';
      ctx.lineWidth = Math.max(3, m * 0.015);
      if (on) { ctx.shadowColor = 'rgba(180,220,255,0.9)'; ctx.shadowBlur = m * 0.02 * glv; }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1.5, m * 0.0036);
      ctx.strokeStyle = 'rgba(240,246,252,0.9)';
      for (var sgn = -1; sgn <= 1; sgn += 2) {
        var ea = sgn * Z;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ea) * (geom.R - m * 0.012), Math.sin(ea) * (geom.R - m * 0.012));
        ctx.lineTo(Math.cos(ea) * (geom.R + m * 0.022), Math.sin(ea) * (geom.R + m * 0.022));
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(geom.R + m * 0.040, 0);
      ctx.beginPath();
      ctx.moveTo(-m * 0.010, 0);
      ctx.lineTo(m * 0.014, -m * 0.010);
      ctx.lineTo(m * 0.014, m * 0.010);
      ctx.closePath();
      ctx.fillStyle = 'rgba(245,248,252,' + (on ? 0.95 : 0.55) + ')';
      ctx.fill();
      ctx.restore();
      ctx.restore();
    }
  }

  // 旋转提示：提前 LEAD ms 出现 → 两段粗弧从左右向上下生长、在 rotate.time 闭合为整圈 → 之后 DUR ms 内淡出。
  // 时间/时长是参照录屏细帧的推断值（红环 46.20 出现 → 46.40 闭合 → 46.44 淡出），日后可核实调整。
  var ROTATE_LEAD = 260, ROTATE_DUR = 600;
  function activeRotate(t) {
    if (!S.chart || !S.filters.rotate) return null;
    var best = null, bd = 1e9;
    for (var i = 0; i < S.chart.notes.length; i++) {
      var n = S.chart.notes[i];
      if (n.type !== NOTE.ROTATE) continue;
      var dt = n.time - t; // 正数=还没到
      if (dt > ROTATE_LEAD || dt < -ROTATE_DUR) continue;
      if (Math.abs(dt) < bd) { bd = Math.abs(dt); best = n; }
    }
    return best;
  }

  function drawRotateHints(t) {
    if (!S.chart) return;
    var n = activeRotate(t);
    if (!n) return;
    var dt = n.time - t;
    var q = clamp(1 - dt / ROTATE_LEAD, 0, 1);
    var fade = dt <= 0 ? clamp(1 + dt / ROTATE_DUR, 0, 1) : 1;
    var cw = (n.delta || 0) >= 0;
    var col = cw ? '#ff3d7f' : '#3fa9ff';
    var glow = cw ? 'rgba(255,61,127,0.75)' : 'rgba(63,169,255,0.75)';
    var m = Math.min(geom.w, geom.h);
    var d = m * 0.062;
    var ringR = d * 2.6;
    var s = m * 0.022;

    // 中心：24 个切向 chevron 环 + 闭合中的粗弧（带箭头）
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(geom.cx, geom.cy);
    var count = 24;
    for (var i = 0; i < count; i++) {
      var a = i * Math.PI * 2 / count;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(ringR, 0);
      if (!cw) ctx.scale(1, -1);
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.35);
      ctx.lineTo(0, s * 0.45);
      ctx.lineTo(s * 0.55, -s * 0.35);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.2, s * 0.22);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = glow; ctx.shadowBlur = s * 0.8;
      ctx.stroke();
      ctx.restore();
    }
    var arcR = ringR * 1.22;
    var half = 0.42 + q * (Math.PI / 2 - 0.42);
    ctx.lineWidth = Math.max(2, s * 0.95);
    ctx.strokeStyle = col;
    ctx.shadowColor = glow; ctx.shadowBlur = s * 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, arcR, -half, half); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, arcR, Math.PI - half, Math.PI + half); ctx.stroke();
    function arrowHead(ang) {
      ctx.save();
      ctx.rotate(ang);
      ctx.translate(arcR, 0);
      ctx.rotate(cw ? Math.PI / 2 : -Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(s * 0.55, 0);
      ctx.lineTo(-s * 0.35, -s * 0.42);
      ctx.lineTo(-s * 0.35, s * 0.42);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.shadowColor = glow; ctx.shadowBlur = s * 0.8;
      ctx.fill();
      ctx.restore();
    }
    arrowHead(cw ? half : -half);
    arrowHead(cw ? Math.PI + half : Math.PI - half);
    ctx.restore();

    // 判定圈旋转侧边缘：约 13 个更大的切向 chevron，覆盖 ±0.45 rad
    var ex = cw ? 0 : Math.PI;
    var countE = 13;
    var eR = geom.R + m * 0.012;
    var es = m * 0.058;
    for (var j = 0; j < countE; j++) {
      var f = (j / (countE - 1) - 0.5) * 0.9;
      ctx.save();
      ctx.globalAlpha = (0.65 + 0.35 * (j / (countE - 1))) * fade;
      ctx.translate(geom.cx, geom.cy);
      ctx.rotate(ex + f);
      ctx.translate(eR, 0);
      if (!cw) ctx.scale(1, -1);
      ctx.beginPath();
      ctx.moveTo(-es * 0.55, -es * 0.35);
      ctx.lineTo(0, es * 0.45);
      ctx.lineTo(es * 0.55, -es * 0.35);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, es * 0.24);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = glow; ctx.shadowBlur = es * 0.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawDiamond(cx, cy, r, color, filled) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy);
    ctx.closePath();
    if (filled) {
      ctx.fillStyle = color;
      ctx.shadowColor = color; ctx.shadowBlur = r * 0.9;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = 'rgba(170,182,198,0.55)';
      ctx.lineWidth = Math.max(1, r * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHUD(t) {
    if (geom.R < 2) return;
    var w = geom.w, h = geom.h, m = Math.min(w, h), cx = geom.cx;
    var live = S.live || { score: 0, clear: 0, combo: 0, fc: true, ap: true, prefix: '' };
    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // 分数：7 位等宽，前导零变暗
    var score = Math.floor(live.score || 0);
    var str = ('0000000' + Math.min(9999999, score)).slice(-7);
    var fs = m * 0.040;
    ctx.font = '600 ' + fs.toFixed(1) + 'px system-ui, "Microsoft YaHei", sans-serif';
    var sp = fs * 1.12;
    var yS = Math.max(fs, m * 0.052);
    var startX = cx - sp * 3;
    var firstNZ = 0;
    while (firstNZ < 6 && str.charAt(firstNZ) === '0') firstNZ++;
    ctx.textAlign = 'center';
    for (var i = 0; i < 7; i++) {
      ctx.fillStyle = i < firstNZ ? 'rgba(190,200,215,0.38)' : 'rgba(245,248,252,0.95)';
      ctx.fillText(str.charAt(i), startX + i * sp, yS);
    }
    var dashY = yS - fs * 0.32;
    ctx.strokeStyle = 'rgba(220,228,240,0.75)';
    ctx.lineWidth = Math.max(1, fs * 0.07);
    ctx.beginPath();
    ctx.moveTo(startX - sp * 0.9, dashY); ctx.lineTo(startX - sp * 1.3, dashY);
    ctx.moveTo(startX + sp * 6 + sp * 0.9, dashY); ctx.lineTo(startX + sp * 6 + sp * 1.3, dashY);
    ctx.stroke();

    // Clear Rate 条
    var barW = m * 0.60, barH = Math.max(2, m * 0.0065);
    var bx0 = cx - barW / 2, bx1 = cx + barW / 2;
    var by = m * 0.108;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx0, by - barH / 2, barW, barH);
    var clr = clamp(live.clear, 0, 100);
    var fillW = barW * clr / 100;
    if (fillW > 0.5) {
      var fg = ctx.createLinearGradient(bx0, 0, bx0 + barW, 0);
      fg.addColorStop(0, 'rgba(79,211,245,0.95)');
      fg.addColorStop(1, 'rgba(160,238,255,0.95)');
      ctx.fillStyle = fg;
      if (clr >= 70) { ctx.shadowColor = 'rgba(90,220,255,0.8)'; ctx.shadowBlur = m * 0.012; }
      ctx.fillRect(bx0, by - barH / 2, fillW, barH);
      ctx.shadowBlur = 0;
    }
    var tickX = bx0 + barW * 0.70;
    ctx.fillStyle = 'rgba(235,242,250,0.9)';
    ctx.fillRect(tickX - Math.max(1, m * 0.0016), by - barH * 1.6, Math.max(2, m * 0.0032), barH * 3.2);
    var capW = Math.max(2, m * 0.0035), capH = barH * 2.8;
    ctx.fillRect(bx0 - capW, by - capH / 2, capW, capH);
    ctx.fillRect(bx1, by - capH / 2, capW, capH);

    var ds = Math.max(5, m * 0.012);
    var fFont = Math.max(9, m * 0.022);
    ctx.font = '500 ' + fFont.toFixed(1) + 'px system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(232,238,248,0.88)';
    ctx.fillText('Full Combo', bx0 - ds * 2.0, by);
    drawDiamond(bx0 - ds * 0.9, by, ds, '#35c6f4', live.fc);
    drawDiamond(bx1 + ds * 0.9, by, ds, '#f5cf1b', live.ap);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(232,238,248,0.88)';
    ctx.fillText('All Perfect', bx1 + ds * 2.0, by);

    // 曲名
    if (S.chartName) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = '500 ' + Math.max(9, m * 0.022).toFixed(1) + 'px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(220,228,240,0.55)';
      ctx.fillText(S.chartName, cx, h - m * 0.036, m * 0.84);
    }
    // 难度 + 紫色底线
    var lv = '--';
    var mm = /Lv[ .]*([0-9]+\+?)/i.exec(S.chartName || '');
    if (mm) lv = mm[1];
    var lvFont = Math.max(12, m * 0.048);
    ctx.font = '500 ' + lvFont.toFixed(1) + 'px system-ui, "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(235,240,248,0.72)';
    ctx.fillText('Lv.' + lv, w - m * 0.022, h - m * 0.030);
    var uw = m * 0.34, uh = Math.max(3, m * 0.008);
    ctx.fillStyle = '#d61cff';
    ctx.fillRect(w - uw, h - uh, uw, uh);
    ctx.restore();
  }

  function drawPauseButton() {
    var m = Math.min(geom.w, geom.h);
    var d = m * 0.058;
    var live = S.live || { combo: 0, prefix: '' };
    ctx.save();
    ctx.translate(geom.cx, geom.cy);
    ctx.beginPath();
    ctx.moveTo(0, -d); ctx.lineTo(d, 0); ctx.lineTo(0, d); ctx.lineTo(-d, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(235,240,248,0.88)';
    ctx.lineWidth = Math.max(1.2, m * 0.0022);
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, -d); ctx.lineTo(d, 0); ctx.lineTo(0, d); ctx.lineTo(-d, 0);
    ctx.closePath();
    ctx.clip();
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, d * (0.55 + i * 0.16), -2.5, -0.5);
      ctx.strokeStyle = 'rgba(200,215,235,0.10)';
      ctx.lineWidth = Math.max(1, d * 0.05);
      ctx.stroke();
    }
    ctx.restore();
    if (live.combo >= 10) {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      var txt = (live.prefix || '') + live.combo;
      var fsz = d * 0.95;
      if (txt.length > 6) fsz *= 6 / txt.length;
      ctx.font = '700 ' + fsz.toFixed(1) + 'px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(245,248,252,0.95)';
      ctx.fillText(txt, 0, -d * 0.08);
    } else {
      var u = d * 0.30;
      ctx.fillStyle = 'rgba(238,243,250,0.92)';
      if (S.playing) {
        ctx.fillRect(-u * 1.0, -u, u * 0.55, u * 2);
        ctx.fillRect(u * 0.45, -u, u * 0.55, u * 2);
      } else {
        ctx.beginPath();
        ctx.moveTo(-u * 0.55, -u); ctx.lineTo(u * 0.75, 0); ctx.lineTo(-u * 0.55, u);
        ctx.closePath(); ctx.fill();
      }
    }
    ctx.font = '600 ' + Math.max(5, m * 0.010).toFixed(1) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(200,210,225,0.45)';
    ctx.fillText('TARGET', 0, d * 0.62);
    ctx.restore();
  }

  function drawNotes(t) {
    var cs = (S.chart && RC.speedAt) ? RC.speedAt(S.chart, t) : 1;
    var travel = S.fallMs / Math.max(0.05, S.speed * (cs || 1));
    var scale = S.noteScale / 11;
    for (var i = 0; i < S.notes.length; i++) {
      var st = S.notes[i];
      if (st.result) continue;
      var n = st.n;
      if (n.type === NOTE.ROTATE || n.type === NOTE.TRAIL) continue;
      var dt = n.time - t;
      if (dt > travel) continue;
      var p = clamp(1 - dt / travel, 0, 1);
      var a = angleOf(n);
      var alpha = 1;
      if (p < 0.06) alpha = clamp(p / 0.06, 0, 1);
      if (dt < -80) alpha *= clamp(1 - (-dt - 80) / 120, 0, 1);
      if (n.type === NOTE.SLIDE) alpha *= clamp(0.35 + 0.65 * p, 0, 1);
      if (alpha <= 0.01) continue;
      var r = noteRadius(p);
      ctx.globalAlpha = alpha;
      drawNoteShape(n, Math.cos(a) * r, Math.sin(a) * r, a, scale * (0.16 + 0.84 * p), r, p);
      ctx.globalAlpha = 1;
    }
  }

  function diamondPath(cx, cy, R) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - R);
    ctx.lineTo(cx + R, cy);
    ctx.lineTo(cx, cy + R);
    ctx.lineTo(cx - R, cy);
    ctx.closePath();
  }

  function starPath(cx, cy, outer, inner, points, phase) {
    ctx.beginPath();
    var n = points * 2;
    for (var i = 0; i < n; i++) {
      var ang = (phase || 0) + i * Math.PI / points;
      var rr = (i % 2 === 0) ? outer : inner;
      var px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // SLIDE 菱形：白描边 + 金色边框 + 深棕底 + 中心星芒
  function drawSlideGlyph(cx, cy, R, bright) {
    ctx.save();
    ctx.translate(cx, cy);
    diamondPath(0, 0, R);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(1, R * 0.055);
    ctx.stroke();
    diamondPath(0, 0, R * 0.86);
    ctx.strokeStyle = bright ? '#ffd21e' : '#f5b800';
    ctx.lineWidth = Math.max(1.2, R * 0.15);
    ctx.shadowColor = 'rgba(255,190,20,0.75)';
    ctx.shadowBlur = R * 0.35;
    ctx.stroke();
    ctx.shadowBlur = 0;
    diamondPath(0, 0, R * 0.74);
    var fg = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R * 0.8);
    fg.addColorStop(0, '#7a3d05');
    fg.addColorStop(0.6, '#3d1f03');
    fg.addColorStop(1, '#2a1502');
    ctx.fillStyle = fg;
    ctx.fill();
    starPath(0, 0, R * 0.42, R * 0.10, 4, -Math.PI / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.shadowColor = 'rgba(255,200,60,0.95)';
    ctx.shadowBlur = R * 0.45;
    ctx.fill();
    ctx.shadowBlur = 0;
    starPath(0, 0, R * 0.24, R * 0.06, 4, -Math.PI / 2);
    ctx.fillStyle = '#fff8d8';
    ctx.fill();
    ctx.restore();
  }

  // CATCH 圆环：灰底环 + 白环 + 紫红→橙渐变环 + 左侧小尾巴 + 中心星芒
  function drawCatchGlyph(R) {
    ctx.beginPath(); ctx.arc(0, 0, R * 0.94, 0, Math.PI * 2);
    ctx.strokeStyle = '#464d5c';
    ctx.lineWidth = R * 0.20;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(1, R * 0.065);
    ctx.stroke();
    var gg = ctx.createLinearGradient(-R * 0.6, 0, R * 0.6, 0);
    gg.addColorStop(0, '#ff2ec4');
    gg.addColorStop(0.35, '#ff2e5c');
    gg.addColorStop(0.7, '#ff5a2a');
    gg.addColorStop(1, '#ffa321');
    ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = gg;
    ctx.lineWidth = R * 0.22;
    ctx.shadowColor = 'rgba(255,70,120,0.65)';
    ctx.shadowBlur = R * 0.30;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // 左侧尾巴
    ctx.beginPath();
    ctx.moveTo(-R * 0.46, R * 0.22);
    ctx.lineTo(-R * 0.98, R * 0.36);
    ctx.lineTo(-R * 0.62, -R * 0.04);
    ctx.closePath();
    ctx.fillStyle = '#ff2ec4';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(1, R * 0.05);
    ctx.stroke();
    // 中心星芒
    starPath(0, 0, R * 0.36, R * 0.09, 4, 0);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(255,160,40,0.95)';
    ctx.shadowBlur = R * 0.45;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.10, 0, Math.PI * 2);
    ctx.fillStyle = '#fff6e0';
    ctx.fill();
  }

  function drawNoteShape(n, x, y, a, scale, r, p) {
    var base = Math.min(geom.w, geom.h) * 0.36 * scale;
    var TAU = Math.PI * 2;
    if (n.type === NOTE.SLIDE) {
      // slide 节点：屏幕/场地轴对齐的直立菱形，不随所在角度旋转
      ctx.save();
      ctx.translate(x, y);
      var sr = base * (n.slideType === 3 ? 0.235 : 0.195);
      drawSlideGlyph(0, 0, sr, p > 0.6);
      ctx.restore();
      return;
    }
    var rot = a + Math.PI / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    if (n.bomb) {
      var br = base * 0.19;
      ctx.beginPath();
      for (var k = 0; k < 10; k++) {
        var ka = -Math.PI / 2 + k * Math.PI / 5;
        var kr = k % 2 === 0 ? br : br * 0.55;
        var kx = Math.cos(ka) * kr, ky = Math.sin(ka) * kr;
        if (k === 0) ctx.moveTo(kx, ky); else ctx.lineTo(kx, ky);
      }
      ctx.closePath();
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = 'rgba(239,68,68,0.85)'; ctx.shadowBlur = br;
      ctx.fill(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,225,225,0.9)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
      return;
    }

    if (n.type === NOTE.TAP) {
      // TAP：白外环 + 青色粗环 + 深蓝底 + 上下白色卡口 + 中央竖直光梭
      var R = base * 0.27;
      var bg = ctx.createRadialGradient(0, -R * 0.15, R * 0.08, 0, 0, R * 0.86);
      bg.addColorStop(0, '#12507f');
      bg.addColorStop(0.55, '#0b2949');
      bg.addColorStop(1, '#061428');
      ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, TAU);
      ctx.fillStyle = bg; ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, TAU);
      ctx.strokeStyle = '#14c8f2';
      ctx.lineWidth = R * 0.20;
      ctx.shadowColor = 'rgba(20,200,242,0.70)'; ctx.shadowBlur = R * 0.35;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.97, -Math.PI * 0.92, -Math.PI * 0.12);
      ctx.strokeStyle = 'rgba(180,245,255,0.65)';
      ctx.lineWidth = R * 0.055;
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(1, R * 0.085);
      ctx.stroke();
      ctx.fillStyle = 'rgba(240,250,255,0.95)';
      roundRect(-R * 0.20, -R * 0.80, R * 0.40, R * 0.095, R * 0.04); ctx.fill();
      roundRect(-R * 0.20, R * 0.705, R * 0.40, R * 0.095, R * 0.04); ctx.fill();
      var sy = R * 0.66, sx = R * 0.115;
      ctx.beginPath();
      ctx.moveTo(0, -sy); ctx.lineTo(sx, 0); ctx.lineTo(0, sy); ctx.lineTo(-sx, 0);
      ctx.closePath();
      var cg = ctx.createLinearGradient(0, -sy, 0, sy);
      cg.addColorStop(0, 'rgba(110,255,225,0)');
      cg.addColorStop(0.35, '#3ff2e0');
      cg.addColorStop(0.5, '#ffffff');
      cg.addColorStop(0.65, '#3ff2e0');
      cg.addColorStop(1, 'rgba(110,255,225,0)');
      ctx.fillStyle = cg;
      ctx.shadowColor = 'rgba(80,255,230,0.9)'; ctx.shadowBlur = R * 0.22;
      ctx.fill(); ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.085, 0, TAU);
      ctx.fillStyle = '#ffffff'; ctx.fill();
    } else if (n.type === NOTE.FLICK) {
      // FLICK：紫圆 + 贯穿竖直长针
      var fr = base * 0.15;
      var pg = ctx.createRadialGradient(0, 0, fr * 0.1, 0, 0, fr);
      pg.addColorStop(0, '#f0b5ff');
      pg.addColorStop(0.35, '#8b3dff');
      pg.addColorStop(1, '#4b1fb8');
      ctx.beginPath(); ctx.arc(0, 0, fr, 0, TAU);
      ctx.fillStyle = pg;
      ctx.shadowColor = 'rgba(160,90,255,0.85)'; ctx.shadowBlur = fr * 0.9;
      ctx.fill(); ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, fr, 0, TAU);
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = Math.max(1, fr * 0.10);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, fr * 0.76, 0, TAU);
      ctx.strokeStyle = 'rgba(205,170,255,0.9)';
      ctx.lineWidth = Math.max(1, fr * 0.08);
      ctx.stroke();
      var nl = base * 0.47, nw = base * 0.045;
      ctx.beginPath();
      ctx.moveTo(0, -nl); ctx.lineTo(nw, 0); ctx.lineTo(0, nl); ctx.lineTo(-nw, 0);
      ctx.closePath();
      var ng = ctx.createLinearGradient(0, -nl, 0, nl);
      ng.addColorStop(0, '#ffffff');
      ng.addColorStop(0.5, '#e9e2ff');
      ng.addColorStop(1, '#ffffff');
      ctx.fillStyle = ng;
      ctx.shadowColor = 'rgba(230,210,255,0.95)'; ctx.shadowBlur = fr * 0.5;
      ctx.fill(); ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, fr * 0.30, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fill();
    } else if (n.type === NOTE.CATCH) {
      drawCatchGlyph(base * 0.27);
    }
    ctx.restore();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawDeviceHint() {
    if (S.rotMode === 'off' || !S.chart) return;
    var r = geom.R * 1.08;
    ctx.save();
    ctx.translate(geom.cx, geom.cy);
    ctx.rotate(S.deviceAngle * Math.PI / 180);
    ctx.beginPath();
    ctx.arc(0, 0, r, -0.12, 0.12);
    ctx.strokeStyle = 'rgba(120,220,180,0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI - 0.12, Math.PI + 0.12);
    ctx.strokeStyle = 'rgba(120,220,180,0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  function drawHist() {
    var c = el.hist;
    if (!c || !c.clientWidth) return;
    var w = c.clientWidth, h = c.clientHeight || 62;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    }
    var g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    var bins = new Array(11).fill(0);
    S.stats.offsets.forEach(function (d) {
      var i = clamp(Math.floor((d + 110) / 20), 0, 10);
      bins[i]++;
    });
    var max = Math.max(1, Math.max.apply(null, bins));
    var bw = w / 11;
    for (var i = 0; i < 11; i++) {
      var bh = (bins[i] / max) * (h - 14);
      var x = i * bw + 1;
      g.fillStyle = i < 5 ? 'rgba(96,165,250,0.85)' : i > 5 ? 'rgba(248,113,113,0.85)' : 'rgba(226,232,240,0.9)';
      g.fillRect(x, h - 8 - bh, bw - 2, bh);
    }
    g.fillStyle = 'rgba(148,163,184,0.75)';
    g.font = '10px system-ui, sans-serif';
    g.textAlign = 'left'; g.fillText('EARLY', 1, h);
    g.textAlign = 'right'; g.fillText('LATE', w - 1, h);
    g.strokeStyle = 'rgba(120,140,170,0.35)';
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h - 8); g.stroke();
  }

  /* ---------------- rotation input ---------------- */
  function rotationSupport() {
    try {
      var s = bridge && bridge.getRotationSupport ? bridge.getRotationSupport() : 'none';
      return s || 'none';
    } catch (e) { return 'none'; }
  }

  function pollRotation() {
    if (S.rotMode === 'off' || !bridge) { S.deviceAngle = 0; return; }
    try {
      var d = bridge.getRotationDeg(S.rotMode);
      if (typeof d === 'number' && isFinite(d)) {
        S.deviceAngle = d;
        var target = (-d * S.rotSens + S.manualRot) * Math.PI / 180;
        var diff = target - S.viewAngle;
        S.viewAngle += diff * 0.4;
      }
    } catch (e) {}
  }

  /* ---------------- loop ---------------- */
  var lastUI = -1;
  function frame() {
    requestAnimationFrame(frame);
    if (geom.w === 0) resize();
    pollRotation();
    var t = S.chart ? chartTime() : 0;
    if (S.chart && S.playing) {
      autoJudge(t);
      if (S.metronome) tick(t);
      if (S.ab && t > S.ab.b) seek(S.ab.a);
      if (t >= duration() - 60) {
        S.pausedAt = duration(); S.playing = false;
        if (hasAudio()) { try { S.audio.pause(); } catch (e) {} }
        el.play.textContent = '播放';
        if (S.chart) document.body.classList.add('showpanel');
      }
    }
    draw();
    if (Math.abs(t - lastUI) > 16) { lastUI = t; updateTimeUI(t); }
  }

  var lastClick = -1;
  function tick(t) {
    var bpm = S.chart ? RC.bpmAt(S.chart, t) : 120;
    var interval = 60000 / bpm;
    var k = Math.floor(t / interval);
    if (k !== lastClick) { lastClick = k; click(); }
  }
  var actx = null;
  function click() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var o = actx.createOscillator(), gain = actx.createGain();
      o.frequency.value = 1760;
      gain.gain.setValueAtTime(0.16, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.05);
      o.connect(gain); gain.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + 0.06);
    } catch (e) {}
  }

  function updateTimeUI(t) {
    var d = duration();
    el.timeLabel.textContent = fmt(t) + ' / ' + fmt(d);
    if (document.activeElement !== el.seek) el.seek.value = String(d > 0 ? Math.round(t / d * 1000) : 0);
    if (S.chart && S.notes.length) layoutStats();
  }

  /* ---------------- events ---------------- */
  var pointers = {};
  function canvasPoint(e) {
    var rect = el.cv.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  el.cv.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    var pt = canvasPoint(e);
    var m = Math.min(geom.w, geom.h);
    var d = m * 0.058;
    if (S.chart && Math.abs(pt.x - geom.cx) + Math.abs(pt.y - geom.cy) <= d * 1.05) {
      togglePlay();
      return;
    }
    pointers[e.pointerId] = {
      downX: pt.x, downY: pt.y, x: pt.x, y: pt.y,
      dragging: false,
      mode: pendingSlideNear(pt.x, pt.y) ? 'slide' : 'none',
      dragAngle: S.viewAngle
    };
    try { el.cv.setPointerCapture(e.pointerId); } catch (err) {}
  });
  el.cv.addEventListener('pointermove', function (e) {
    var p = pointers[e.pointerId];
    if (!p) return;
    var pt = canvasPoint(e);
    p.x = pt.x; p.y = pt.y;
    var dx = pt.x - p.downX, dy = pt.y - p.downY;
    if (!p.dragging && Math.hypot(dx, dy) > 14) {
      p.dragging = true;
      if (p.mode === 'none') p.mode = 'rotate';
    }
    if (p.mode === 'slide') {
      if (S.playing && S.filters.slide) hitAt(pt.x, pt.y, true);
    } else if (p.dragging && p.mode === 'rotate') {
      var cx = geom.cx, cy = geom.cy;
      var a0 = Math.atan2(p.downY - cy, p.downX - cx);
      var a1 = Math.atan2(pt.y - cy, pt.x - cx);
      S.viewAngle = p.dragAngle + normDiff(a1 - a0);
      S.manualRot = S.viewAngle * 180 / Math.PI;
    }
  });
  function pointerEnd(e) {
    var p = pointers[e.pointerId];
    if (!p) return;
    delete pointers[e.pointerId];
    var pt = canvasPoint(e);
    if (!p.dragging) hitAt(pt.x, pt.y);
    else if (p.mode === 'slide') hitAt(pt.x, pt.y, true);
  }
  el.cv.addEventListener('pointerup', pointerEnd);
  el.cv.addEventListener('pointercancel', function (e) { delete pointers[e.pointerId]; });
  el.cv.addEventListener('dblclick', function () { S.viewAngle = 0; S.manualRot = 0; el.rot.value = '0'; el.rotVal.textContent = '0°'; });

  el.play.onclick = togglePlay;
  el.reset.onclick = function () { seek(0); resetStats(); };
  el.speed.oninput = function () {
    S.rate = parseFloat(el.speed.value);
    el.speedVal.textContent = S.rate.toFixed(2) + 'x';
    applyRate();
    persist();
  };
  el.seek.oninput = function () { var d = duration(); seek(d * parseFloat(el.seek.value) / 1000); };
  el.ab.onclick = function () {
    var t = chartTime();
    S.abStage = (S.abStage + 1) % 3;
    if (S.abStage === 1) { S.ab = { a: t, b: null }; el.ab.classList.add('on'); el.ab.textContent = 'A→B'; }
    else if (S.abStage === 2) { if (S.ab) S.ab.b = Math.max(t, S.ab.a + 300); el.ab.classList.add('on'); el.ab.textContent = 'A/B 循环'; }
    else { S.ab = null; el.ab.classList.remove('on'); el.ab.textContent = 'A/B'; }
  };

  Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (btn) {
    btn.onclick = function () {
      var k = btn.getAttribute('data-t');
      S.filters[k] = !S.filters[k];
      btn.classList.toggle('on', S.filters[k]); persist();
      if (S.chart) setChart(S.chart, S.chartName);
    };
  });

  el.offset.oninput = function () { S.offsetMs = parseFloat(el.offset.value); el.offsetVal.textContent = S.offsetMs + ' ms'; persist(); };
  el.fall.oninput = function () { S.fallMs = parseFloat(el.fall.value); el.fallVal.textContent = S.fallMs + ' ms'; persist(); };
  el.size.oninput = function () { S.noteScale = parseFloat(el.size.value); el.sizeVal.textContent = String(S.noteScale); persist(); };
  el.rot.oninput = function () { S.manualRot = parseFloat(el.rot.value); el.rotVal.textContent = el.rot.value + '°'; if (S.rotMode === 'off') S.viewAngle = S.manualRot * Math.PI / 180; };
  el.rotSens.oninput = function () { S.rotSens = parseFloat(el.rotSens.value) / 100; el.rotSensVal.textContent = S.rotSens.toFixed(2) + '×'; persist(); };

  el.rotMode.onclick = function () {
    var order = ['off', 'desk', 'hand'];
    var label = { off: '关', desk: '桌面', hand: '手持' };
    var i = order.indexOf(S.rotMode);
    var support = rotationSupport();
    for (var k = 1; k <= order.length; k++) {
      var cand = order[(i + k) % order.length];
      if (cand === 'off') { S.rotMode = 'off'; break; }
      if (cand === 'desk' && support.indexOf('rot') < 0) continue;
      if (cand === 'hand' && support.indexOf('gyro') < 0) continue;
      S.rotMode = cand;
      break;
    }
    el.rotMode.textContent = label[S.rotMode];
    el.rotMode.classList.toggle('on', S.rotMode !== 'off');
    if (S.rotMode === 'off') { S.viewAngle = S.manualRot * Math.PI / 180; S.deviceAngle = 0; }
    else { try { bridge && bridge.calibrateRotation && bridge.calibrateRotation(); } catch (e) {} }
    persist();
    setInfo(S.rotMode === 'off' ? buildInfo() : (S.rotMode === 'desk' ? '旋转输入：桌面（平放转动手机）' : '旋转输入：手持（扭转手机）'));
  };
  el.calib.onclick = function () {
    try { bridge && bridge.calibrateRotation && bridge.calibrateRotation(); } catch (e) {}
    el.calib.textContent = '已校准';
    setTimeout(function () { el.calib.textContent = '校准为 0°'; }, 900);
  };

  el.pitch.onclick = function () { S.preserve = !S.preserve; el.pitch.classList.toggle('on', S.preserve); el.pitch.textContent = S.preserve ? '开' : '关'; applyRate(); persist(); };
  el.click.onclick = function () { S.metronome = !S.metronome; el.click.classList.toggle('on', S.metronome); el.click.textContent = S.metronome ? '开' : '关'; persist(); };
  el.auto.onclick = function () {
    S.auto = !S.auto;
    el.auto.classList.toggle('on', S.auto);
    el.auto.textContent = S.auto ? '开' : '关';
    if (S.auto) { resetStats(); S.notes.forEach(function (s) { s.result = null; s.autoMissed = false; }); }
  };
  el.kind.onclick = function () {
    S.kind = S.kind === 'timing' ? 'both' : 'timing';
    el.kind.textContent = S.kind === 'timing' ? '只看时机' : '时机+位置';
    el.kind.classList.toggle('on', S.kind === 'timing');
  };

  document.getElementById('btnMenu').onclick = function () {
    var open = !el.sheet.classList.contains('open');
    el.sheet.classList.toggle('open', open);
    if (open) { document.body.classList.add('showpanel'); resize(); drawHist(); }
  };
  document.getElementById('btnClose').onclick = function () { el.sheet.classList.remove('open'); };
  el.panel.onclick = function () { document.body.classList.toggle('showpanel'); resize(); drawHist(); };
  document.getElementById('btnChart').onclick = function () { if (bridge && bridge.pickFile) bridge.pickFile('chart'); };
  document.getElementById('btnAudio').onclick = function () { if (bridge && bridge.pickFile) bridge.pickFile('audio'); };
  document.getElementById('btnDemo').onclick = function () {
    try {
      if (typeof window.__demoChart !== 'function') { setInfo('示例谱面不可用'); return; }
      loadChartFromText(window.__demoChart(), '示例谱面');
    } catch (e) { setInfo('示例谱面出错: ' + e.message); }
  };

  window.onFilePicked = function (kind, size, name) {
    if (size < 0) { setInfo('没有选中文件'); return; }
    if (kind === 'chart') {
      el.banner.style.display = 'none';
      S.chartName = name;
      setInfo('读取谱面中…');
      if (window.__webChartData != null || window.__webChartText != null) {
        var webData = window.__webChartData != null ? window.__webChartData : window.__webChartText;
        window.__webChartData = null;
        window.__webChartText = null;
        try { loadChartFromData(webData, name); }
        catch (e) { setInfo('谱面解析失败: ' + e.message); }
        return;
      }
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'https://appassets.local/chart.txt?t=' + Date.now());
      xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) {
          try { loadChartFromData(xhr.response, name); }
          catch (e) { setInfo('谱面解析失败: ' + e.message); }
        } else setInfo('谱面读取失败（HTTP ' + xhr.status + '）');
      };
      xhr.onerror = function () { setInfo('谱面读取失败（网络层）'); };
      xhr.send();
    } else {
      var url = window.__webAudioURL || ('https://appassets.local/audio?t=' + Date.now());
      var own = !!window.__webAudioURL;
      window.__webAudioURL = null;
      setAudioSource(url, name, own);
      setInfo((S.chartName || '谱面') + ' · ' + name);
    }
  };

  window.onAndroidBack = function () {
    if (el.sheet.classList.contains('open')) { el.sheet.classList.remove('open'); return true; }
    if (S.playing) { pause(); return true; }
    if (document.body.classList.contains('showpanel')) { document.body.classList.remove('showpanel'); return true; }
    return false;
  };

  window.__demoChart = function () {
    var lines = ['# Version 2', '', '# BPM', '0,150', '', '# Note'];
    [[0,1200,90],[0,1600,70],[0,2000,110],[0,2400,270],[1,2800,90],
     [2,3200,60,2,120,4,5,50,50],[0,3600,250],[0,3800,290],[0,4000,270],[0,4200,250],
     [5,4600,90],[0,5000,90],[5,5200,270],[0,5400,90],[1,5400,270],
     [4,5800,90,180,0,0],[4,6200,270,-180,0,0]].forEach(function (n) { lines.push(n.join(',')); });
    return lines.join('\n');
  };
  var SETTINGS_KEY = 'rotaeno.practice.settings.v2';
  function persist() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({
        rate: S.rate, offsetMs: S.offsetMs, fallMs: S.fallMs, noteScale: S.noteScale,
        rotMode: S.rotMode, rotSens: S.rotSens, preserve: S.preserve,
        metronome: S.metronome, kind: S.kind, filters: S.filters
      }));
    } catch (e) {}
  }
  function loadSettings() {
    try {
      var o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
      if (!o) return;
      if (typeof o.rate === 'number') S.rate = clamp(o.rate, 0.25, 1);
      if (typeof o.offsetMs === 'number') S.offsetMs = o.offsetMs;
      if (typeof o.fallMs === 'number') S.fallMs = o.fallMs;
      if (typeof o.noteScale === 'number') S.noteScale = o.noteScale;
      if (typeof o.rotMode === 'string') S.rotMode = o.rotMode;
      if (typeof o.rotSens === 'number') S.rotSens = o.rotSens;
      if (typeof o.preserve === 'boolean') S.preserve = o.preserve;
      if (typeof o.metronome === 'boolean') S.metronome = o.metronome;
      if (typeof o.kind === 'string') S.kind = o.kind;
      if (o.filters && typeof o.filters === 'object') S.filters = Object.assign({}, S.filters, o.filters);
    } catch (e) {}
  }
  function syncUI() {
    el.speed.value = String(S.rate); el.speedVal.textContent = S.rate.toFixed(2) + 'x';
    el.offset.value = String(S.offsetMs); el.offsetVal.textContent = S.offsetMs + ' ms';
    el.fall.value = String(S.fallMs); el.fallVal.textContent = S.fallMs + ' ms';
    el.size.value = String(S.noteScale); el.sizeVal.textContent = String(S.noteScale);
    el.rotSens.value = String(Math.round(S.rotSens * 100)); el.rotSensVal.textContent = S.rotSens.toFixed(2) + '×';
    el.rotMode.textContent = { off: '关', desk: '桌面', hand: '手持' }[S.rotMode] || '关';
    el.rotMode.classList.toggle('on', S.rotMode !== 'off');
    el.pitch.classList.toggle('on', S.preserve); el.pitch.textContent = S.preserve ? '开' : '关';
    el.click.classList.toggle('on', S.metronome); el.click.textContent = S.metronome ? '开' : '关';
    el.kind.textContent = S.kind === 'timing' ? '只看时机' : '时机+位置';
    el.kind.classList.toggle('on', S.kind === 'timing');
    el.auto.classList.toggle('on', S.auto); el.auto.textContent = S.auto ? '开' : '关';
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (btn) {
      var k = btn.getAttribute('data-t');
      btn.classList.toggle('on', !!S.filters[k]);
    });
    applyRate();
  }
  function boot() {
    loadSettings();
    resize();
    drawHist();
    syncUI();
    requestAnimationFrame(frame);
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 250); });
    var support = rotationSupport();
    el.rotSupport.textContent = support === 'none' ? '无传感器' : support;
    var q = location.search;
    if (q.indexOf('auto') >= 0) S.auto = true;
    if (q.indexOf('rotate') >= 0) S.filters.rotate = true;
    syncUI();
    if (q.indexOf('demo') >= 0) {
      loadChartFromText(window.__demoChart(), '示例谱面');
      play();
    }
  }

  // ---- 网页兼容层：iOS Safari / 桌面浏览器（没有 AndroidBridge 时启用）----
  (function webLayer() {
    if (window.AndroidBridge) return;
    var web = { deg: 0, base: null, hand: 0, desk: 0 };
    function pick(kind) {
      var inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = kind === 'chart'
        ? '.txt,.json,.rces,.rce,.rcez,text/plain,application/json,application/octet-stream'
        : 'audio/*';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) { setInfo('没有选中文件'); return; }
        if (kind === 'chart') {
          var r = new FileReader();
          r.onload = function () {
            window.__webChartData = r.result;
            window.onFilePicked('chart', f.size, f.name);
          };
          r.readAsArrayBuffer(f);
        } else {
          window.__webAudioURL = URL.createObjectURL(f);
          window.onFilePicked('audio', f.size, f.name);
        }
        document.body.removeChild(inp);
      };
      inp.click();
    }
    function onOrient(e) {
      var mode = S.rotMode;
      if (mode === 'off') return;
      var raw = (mode === 'desk') ? (e.alpha || 0) : (e.gamma || 0);
      if (web.base == null) { web.base = raw; }
      var d = ((raw - web.base) % 360 + 540) % 360 - 180;
      web.deg = d * (mode === 'desk' ? -1 : -1);
    }
    var hasMotion = (typeof DeviceOrientationEvent !== 'undefined');
    window.AndroidBridge = {
      getRotationSupport: function () {
        if (window.__nativeMode || window.__nativeDeg !== undefined) return 'gyro';
        return hasMotion ? 'gyro' : 'none';
      },
      getRotationDeg: function () {
        if (window.__nativeMode) {
          var r = (S.rotMode === 'desk') ? (window.__nativeYaw || 0) : (window.__nativeRoll || 0);
          var deg = (S.rotMode === 'desk' ? 1 : -1) * r * 180 / Math.PI;
          if (window.__baseDeg == null) window.__baseDeg = deg;
          return deg - window.__baseDeg;
        }
        if (typeof window.__nativeDeg === 'number') {
          if (window.__baseDeg == null) window.__baseDeg = window.__nativeDeg;
          return window.__nativeDeg - window.__baseDeg;
        }
        return hasMotion ? (web.deg || 0) : 0;
      },
      calibrateRotation: function () { web.base = null; web.deg = 0; window.__baseDeg = null; },
      setKeepScreen: function () {},
      pickFile: pick,
      getAppVersion: function () { return 'web'; }
    };
    if (hasMotion) window.addEventListener('deviceorientation', onOrient);
    el.rotMode.addEventListener('click', function () {
      if (typeof DeviceOrientationEvent !== 'undefined' &&
          typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission().then(function (st) {
          web.base = null;
          if (st !== 'granted') setInfo('陀螺仪权限被拒绝，可以先用触屏旋转');
        }).catch(function () {});
      }
    });
  })();

  window.resize = resize;
  boot();
})();
