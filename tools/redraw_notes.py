import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

start = s.index("  function drawNoteShape(")
end = s.index("  function roundRect(")

new = r'''  function drawNoteShape(n, x, y, a, scale, r) {
    var rot = a + Math.PI / 2;
    var base = geom.rHit * scale;
    var TAU = Math.PI * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);

    if (n.bomb) {
      var br = base * 0.18;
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
      // 双层圆环
      var R1 = base * 0.215, R2 = R1 * 0.60;
      ctx.beginPath(); ctx.arc(0, 0, R1, 0, TAU);
      ctx.strokeStyle = 'rgba(120,240,255,0.95)';
      ctx.lineWidth = R1 * 0.24;
      ctx.shadowColor = 'rgba(34,211,238,0.95)'; ctx.shadowBlur = R1 * 1.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, R2, 0, TAU);
      ctx.strokeStyle = 'rgba(240,255,255,0.98)';
      ctx.lineWidth = R2 * 0.26;
      ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, R2 * 0.30, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
    } else if (n.type === NOTE.FLICK) {
      // 三角形
      var s = base * 0.27;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.88, s * 0.58);
      ctx.lineTo(-s * 0.88, s * 0.58);
      ctx.closePath();
      var fg = ctx.createLinearGradient(0, -s, 0, s);
      fg.addColorStop(0, '#f3e8ff');
      fg.addColorStop(1, '#8b5cf6');
      ctx.fillStyle = fg;
      ctx.shadowColor = 'rgba(168,85,247,0.9)'; ctx.shadowBlur = s * 1.2;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(245,235,255,0.9)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.40);
      ctx.lineTo(s * 0.32, s * 0.30);
      ctx.lineTo(-s * 0.32, s * 0.30);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.50)'; ctx.lineWidth = 1.1; ctx.stroke();
    } else if (n.type === NOTE.SLIDE) {
      // 胶囊，成串
      var cnt = Math.max(2, Math.min(7, n.amount || 3));
      var span = (n.endDeg == null ? 0 : shortestDelta(n.deg, n.endDeg)) * Math.PI / 180;
      if (!span) span = Math.PI / 7;
      var half = r * Math.sin(span / 2);
      var pill = base * (n.slideType === 3 ? 0.200 : 0.155);
      for (var si = 0; si < cnt; si++) {
        var f = si / (cnt - 1);
        var px = -half + 2 * half * f;
        roundRect(px - pill * 1.15, -pill * 0.5, pill * 2.3, pill, pill * 0.5);
        ctx.fillStyle = si === 0 ? '#fff6d8' : '#fbbf24';
        ctx.shadowColor = 'rgba(251,191,36,0.95)'; ctx.shadowBlur = pill * 1.6;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(1, pill * 0.16);
        ctx.stroke();
      }
    } else if (n.type === NOTE.CATCH) {
      var rr = base * 0.20;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU);
      ctx.strokeStyle = '#e11d48'; ctx.lineWidth = rr * 0.40;
      ctx.shadowColor = 'rgba(225,29,72,0.9)'; ctx.shadowBlur = rr * 1.1;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(0, 0, rr * 0.52, 0, TAU);
      ctx.strokeStyle = 'rgba(255,214,224,0.95)'; ctx.lineWidth = rr * 0.16; ctx.stroke();
    } else if (n.type === NOTE.ROTATE) {
      // 顺时针=红环，逆时针=蓝环
      var arcR = base * 0.17;
      var cw = (n.delta || 0) >= 0;
      var col = cw ? '#ff4d6d' : '#38bdf8';
      var glow = cw ? 'rgba(255,77,109,0.9)' : 'rgba(56,189,248,0.9)';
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
print("drawNoteShape rewritten")
