#!/usr/bin/env python3
"""把 index.html 里的 <script> 抽出来做语法检查（等价 node --check）。"""
import io
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
p = os.path.join(HERE, "android", "assets", "www", "index.html")
s = io.open(p, encoding="utf-8").read()
m = re.search(r"(?s)<script>(.*?)</script>", s)
if not m:
    print("no <script> found", file=sys.stderr)
    sys.exit(2)
tmp = os.path.join(HERE, "build", "_script_check.js")
os.makedirs(os.path.dirname(tmp), exist_ok=True)
io.open(tmp, "w", encoding="utf-8").write(m.group(1))
r = subprocess.run(["node", "--check", tmp])
print("syntax:", "OK" if r.returncode == 0 else "FAIL")
sys.exit(r.returncode)
