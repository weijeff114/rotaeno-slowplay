import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

start = s.index("    } else if (n.type === NOTE.SLIDE) {")
end = s.index("    } else if (n.type === NOTE.CATCH) {")

new = """    } else if (n.type === NOTE.SLIDE) {
      // Slide 是"成串的小音符"，按住即可，不是长条
      var cnt = Math.max(2, Math.min(7, n.amount || 3));
      var span = (n.endDeg == null ? 0 : shortestDelta(n.deg, n.endDeg)) * Math.PI / 180;
      if (!span) span = Math.PI / 7;
      var half = r * Math.sin(span / 2);
      var dotR = geom.rHit * 0.085 * scale * (n.slideType === 3 ? 1.35 : 1);
      for (var si = 0; si < cnt; si++) {
        var f = cnt === 1 ? 0.5 : si / (cnt - 1);
        var px = -half + 2 * half * f;
        ctx.beginPath(); ctx.arc(px, 0, dotR, 0, Math.PI * 2);
        ctx.fillStyle = si === 0 ? '#fff8dc' : '#fbbf24';
        ctx.shadowColor = 'rgba(251,191,36,0.9)'; ctx.shadowBlur = dotR * 1.5;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = Math.max(1, dotR * 0.18);
        ctx.stroke();
      }
"""
s = s[:start] + new + s[end:]

io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("slide branch replaced")
