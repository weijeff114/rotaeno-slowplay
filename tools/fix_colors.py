import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

reps = [
    # CSS 变量：Rotaeno 类型色
    ("  --tap: #ff5fa2;", "  --tap: #22d3ee;"),
    ("  --flick: #34e5ff;", "  --flick: #a855f7;"),
    ("  --slide: #ffb020;", "  --touch: #fbbf24;"),
    ("  --catch: #b78cff;", "  --catch: #e11d48;"),
    ('.chip[data-t="slide"].on { background: var(--slide); }',
     '.chip[data-t="touch"].on { background: var(--touch); }'),
    ('<button class="chip on" data-t="slide">Slide</button>',
     '<button class="chip on" data-t="touch">Touch</button>'),
    ("filters: { tap: true, flick: true, slide: true, catch: true, rotate: false },",
     "filters: { tap: true, flick: true, touch: true, catch: true, rotate: false },"),
    ("if (counts[2]) parts.push('slide ' + counts[2]);",
     "if (counts[2]) parts.push('touch ' + counts[2]);"),

    # Canvas：TAP 蓝绿
    ("g.addColorStop(0, '#fff');", "g.addColorStop(0, '#f2ffff');"),
    ("g.addColorStop(0.35, '#ff9ecb');", "g.addColorStop(0.35, '#8fe9f7');"),
    ("g.addColorStop(1, '#ff2f86');", "g.addColorStop(1, '#0e9fb8');"),
    ("ctx.shadowColor = 'rgba(255,70,140,0.85)'; ctx.shadowBlur = rad * 1.4;",
     "ctx.shadowColor = 'rgba(34,211,238,0.9)'; ctx.shadowBlur = rad * 1.4;"),

    # Canvas：FLICK 紫
    ("ctx.shadowColor = 'rgba(52,229,255,0.8)'; ctx.shadowBlur = s * 1.1;",
     "ctx.shadowColor = 'rgba(168,85,247,0.85)'; ctx.shadowBlur = s * 1.1;"),
    ("fg.addColorStop(0, '#e6ffff'); fg.addColorStop(1, '#12c8e6');",
     "fg.addColorStop(0, '#f6eeff'); fg.addColorStop(1, '#7c3aed');"),
    ("ctx.strokeStyle = 'rgba(230,255,255,0.85)'; ctx.lineWidth = 1.5; ctx.stroke();",
     "ctx.strokeStyle = 'rgba(246,238,255,0.9)'; ctx.lineWidth = 1.5; ctx.stroke();"),
    ("ctx.strokeStyle = 'rgba(52,229,255,0.45)'; ctx.lineWidth = 3; ctx.stroke();",
     "ctx.strokeStyle = 'rgba(168,85,247,0.5)'; ctx.lineWidth = 3; ctx.stroke();"),

    # Canvas：TOUCH 黄
    ("sg.addColorStop(0, '#ffd27a'); sg.addColorStop(0.5, '#ff9500'); sg.addColorStop(1, '#ff7a00');",
     "sg.addColorStop(0, '#ffeab0'); sg.addColorStop(0.5, '#fbbf24'); sg.addColorStop(1, '#f59e0b');"),
    ("ctx.shadowColor = 'rgba(255,160,32,0.75)'; ctx.shadowBlur = th;",
     "ctx.shadowColor = 'rgba(251,191,36,0.8)'; ctx.shadowBlur = th;"),
    ("ctx.strokeStyle = 'rgba(255,240,200,0.75)'; ctx.lineWidth = 1.2; ctx.stroke();",
     "ctx.strokeStyle = 'rgba(255,246,214,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();"),

    # Canvas：CATCH 红紫
    ("ctx.strokeStyle = '#b78cff'; ctx.lineWidth = rr * 0.42;",
     "ctx.strokeStyle = '#e11d48'; ctx.lineWidth = rr * 0.42;"),
    ("ctx.shadowColor = 'rgba(183,140,255,0.85)'; ctx.shadowBlur = rr;",
     "ctx.shadowColor = 'rgba(225,29,72,0.9)'; ctx.shadowBlur = rr;"),
    ("ctx.strokeStyle = 'rgba(230,215,255,0.9)'; ctx.lineWidth = rr * 0.18; ctx.stroke();",
     "ctx.strokeStyle = 'rgba(255,214,224,0.95)'; ctx.lineWidth = rr * 0.18; ctx.stroke();"),
]
for a, b in reps:
    assert a in s, "MISSING: " + a
    s = s.replace(a, b, 1)

io.open(p, "w", encoding="utf-8", newline="\n").write(s)

# chart.js: Slide -> Touch 命名
q = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\chart.js"
c = io.open(q, encoding="utf-8").read()
c = c.replace("var NOTE_NAME = { 0: 'tap', 1: 'flick', 2: 'slide', 4: 'rotate', 5: 'catch', 6: 'bomb', 11: 'trail', 21: 'bomb' };",
              "var NOTE_NAME = { 0: 'tap', 1: 'flick', 2: 'touch', 3: 'touch', 4: 'rotate', 5: 'catch', 6: 'bomb', 11: 'trail', 21: 'bomb' };")
io.open(q, "w", encoding="utf-8", newline="\n").write(c)
print("ok")
