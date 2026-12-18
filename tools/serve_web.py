#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""在局域网里给 iPhone / iPad / 别的电脑打开练习器（不用装 APK）。

用法（在这台 Windows 上跑）：
    python tools/serve_web.py
    python tools/serve_web.py --dir android/assets/www --port 8000

然后让 iPhone 连同一个 Wi-Fi，用 Safari 打开终端里打印的地址
（形如 http://192.168.1.23:8000/ ），添加谱面/音频时用「文件」App 选文件。

注意：iOS Safari 只在 https 或 localhost 下允许陀螺仪（DeviceOrientation），
所以用这个 http 地址时陀螺仪按钮不会有反应，请用「拖动画面旋转视角」代替；
想要真陀螺仪，用 ios/ 里的 Xcode 工程打包成 App，或者把网页放到 https 上。
"""
from __future__ import annotations

import argparse
import functools
import http.server
import os
import socket
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def lan_ips() -> list[str]:
    ips: set[str] = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ips.add(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except Exception:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:  # 安静一点
        sys.stderr.write("  %s\n" % (fmt % args))


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=os.path.join(HERE, "android", "assets", "www"))
    ap.add_argument("--port", type=int, default=8000)
    ap.add_argument("--bind", default="0.0.0.0")
    a = ap.parse_args(argv)

    root = os.path.abspath(a.dir)
    if not os.path.isfile(os.path.join(root, "index.html")):
        print(f"找不到 {root}/index.html", file=sys.stderr)
        return 2

    handler = functools.partial(Handler, directory=root)
    httpd = http.server.ThreadingHTTPServer((a.bind, a.port), handler)
    print(f"服务目录：{root}")
    print(f"本机：      http://127.0.0.1:{a.port}/")
    for ip in lan_ips():
        print(f"手机打开：  http://{ip}:{a.port}/")
    print("（同一 Wi-Fi，iPhone 用 Safari 打开；Ctrl+C 停止）")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
