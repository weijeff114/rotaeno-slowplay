import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

old = """      var arcR = base * 0.17;
      var cw = (n.delta || 0) >= 0;
      var col = cw ? '#ff4d6d' : '#38bdf8';
      var glow = cw ? 'rgba(255,77,109,0.9)' : 'rgba(56,189,248,0.9)';
      ctx.beginPath();"""
new = """      var arcR = base * 0.185;
      var cw = (n.delta || 0) >= 0;
      var col = cw ? '#ff4d6d' : '#38bdf8';
      var glow = cw ? 'rgba(255,77,109,0.9)' : 'rgba(56,189,248,0.9)';
      if (!cw) ctx.scale(-1, 1);   // 逆时针就镜像，箭头指向另一侧
      ctx.beginPath();"""
assert old in s
s = s.replace(old, new, 1)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)
print("rotate arrow mirrored for ccw")
