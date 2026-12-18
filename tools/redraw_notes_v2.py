import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

start = s.index("  function drawNoteShape(")
end = s.index("  function roundRect(")

new = r'''  function diamondPath(cx, cy, R) {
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

  function drawNoteShape(n, x, y, a, scale, r) {
    var rot = a + Math.PI / 2;
    var base = geom.rHit * scale;
    var TAU = Math.PI * 2;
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
    } else if (n.type === NOTE.SLIDE) {
      // SLIDE：菱形，按 amount 沿弧排成一串
      var cnt = Math.max(2, Math.min(7, n.amount || 3));
      var span = (n.endDeg == null ? 0 : shortestDelta(n.deg, n.endDeg)) * Math.PI / 180;
      if (!span) span = Math.PI / 7;
      var half = r * Math.sin(span / 2);
      var sr = base * (n.slideType === 3 ? 0.235 : 0.195) / Math.sqrt(Math.max(1, cnt / 3));
      for (var si = 0; si < cnt; si++) {
        var f = si / (cnt - 1);
        var px = -half + 2 * half * f;
        drawSlideGlyph(px, 0, sr, si === 0);
      }
    } else if (n.type === NOTE.CATCH) {
      drawCatchGlyph(base * 0.27);
    } else if (n.type === NOTE.ROTATE) {
      // 顺时针=红环，逆时针=蓝环
      var arcR = base * 0.185;
      var cw = (n.delta || 0) >= 0;
      var col = cw ? '#ff4d6d' : '#38bdf8';
      var glow = cw ? 'rgba(255,77,109,0.9)' : 'rgba(56,189,248,0.9)';
      if (!cw) ctx.scale(-1, 1);
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -Math.PI * 0.62, Math.PI * 0.62);
      ctx.strokeStyle = col; ctx.lineWidth = arcR * 0.34;
      ctx.shadowColor = glow; ctx.shadowBlur = arcR * 1.2;
      ctx.stroke();
      ctx.shadowBlur = 0;
      var tip = Math.PI * 0.62;
      var tx = Math.cos(tip) * arcR, ty = Math.sin(tip) * arcR;
      ctx.beginPath();
      ctx.moveTo(tx + arcR * 0.42, ty);
      ctx.lineTo(tx - arcR * 0.16, ty - arcR * 0.40);
      ctx.lineTo(tx - arcR * 0.16, ty + arcR * 0.40);
      ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
    }
    ctx.restore();
  }

'''
s = s[:start] + new + s[end:]
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("noteskin v2 written")
