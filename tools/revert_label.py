import io

p = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\index.html"
s = io.open(p, encoding="utf-8").read()

pairs = [
    ('<button class="chip on" data-t="touch">Touch</button>',
     '<button class="chip on" data-t="slide">Slide</button>'),
    ('.chip[data-t="touch"].on { background: var(--touch); }',
     '.chip[data-t="slide"].on { background: var(--touch); }'),
    ("filters: { tap: true, flick: true, touch: true, catch: true, rotate: false },",
     "filters: { tap: true, flick: true, slide: true, catch: true, rotate: false },"),
    ("if (counts[2]) parts.push('touch ' + counts[2]);",
     "if (counts[2]) parts.push('slide ' + counts[2]);"),
]
for a, b in pairs:
    assert a in s, a
    s = s.replace(a, b, 1)
io.open(p, "w", encoding="utf-8", newline="\n").write(s)

q = r"C:\Users\weizh\Documents\deepseek-harness\default-workspace\rotaeno-slowplay\android\assets\www\chart.js"
c = io.open(q, encoding="utf-8").read()
c = c.replace("2: 'touch', 3: 'touch',", "2: 'slide',")
io.open(q, "w", encoding="utf-8", newline="\n").write(c)
print("labels reverted to Slide (colors kept)")
