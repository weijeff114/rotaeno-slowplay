#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
chart_unpack.py — 把你自己的 Rotaeno 安装包里的谱面还原成可读文本

背景（来源：Rotaeno 中文维基 User:ALFalpha/chartdata）：
  谱面存在 APK 的 assets/bin/Data/data.unity3d 里，用 AssetStudio 导出后
  是名为 "<曲目id> [难度]" 的 MonoBehaviour，字段 EncryptedV2ChartString
  是 AES 加密的 base64，解密后就是：
      # Version 2
      # BPM
      # Speed
      # Note
  也就是本练习器直接能读的文本格式。

本脚本只处理你本机上的文件，不联网、不修改任何游戏文件、不上传任何东西。
请只用于你自己设备上的游戏数据，不要分发还原出来的官方谱面。

用法：
  1) 用 AssetStudio 打开你自己的 data.unity3d，导出 MonoBehaviour（TextAsset 导出成 txt 即可）
  2) python chart_unpack.py --in <导出的文件夹> --out charts [--dll Assembly-CSharp.dll] [--key 32位hex]
  3) 输出目录里每个谱面一个 .txt，直接拖进练习器

如果没有 --key，脚本会在 --dll 里扫可打印字符串，逐个当 AES-128/192/256 的 key 试
（ECB / CBC(IV=0) / CBC(IV=key) / CBC(IV=payload前16字节)），用"明文以 # Version 开头"判定成功。

自检：
  python chart_unpack.py --selftest
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import os
import re
import sys
import tempfile
from typing import Iterable, Iterator

try:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
except Exception:  # pragma: no cover
    print("需要 cryptography：pip install cryptography", file=sys.stderr)
    raise

B64_RE = re.compile(rb"[A-Za-z0-9+/]{64,}={0,2}")
NAME_RE = re.compile(r"(?im)^\s*(?:MonoBehaviour|Asset|Name)\W{0,3}(.+?)\s*$")
FIELD_RE = re.compile(r"(?im)EncryptedV2ChartString\b[^A-Za-z0-9+/]{0,8}([A-Za-z0-9+/=]{64,})")
PRINTABLE_RE = re.compile(rb"[\x20-\x7e]{16,64}")
HEX_RE = re.compile(rb"(?<![0-9a-fA-F])(?:[0-9a-fA-F]{32}|[0-9a-fA-F]{48}|[0-9a-fA-F]{64})(?![0-9a-fA-F])")
MAGIC = b"# Version"


def log(*a: object) -> None:
    print(*a, flush=True)


def _strip_pad(out):
    if not out:
        return None
    pad = out[-1]
    if 1 <= pad <= 16 and out.endswith(bytes([pad]) * pad):
        return out[:-pad]
    return out


def try_decrypt(key, blob):
    # return decrypted plaintext if it looks like a chart, else None
    if len(blob) % 16 != 0 or not blob:
        return None
    ivs = [b"\x00" * 16]
    if len(blob) > 32:
        ivs.append(blob[:16])
    if len(key) >= 16:
        ivs.append((key * (16 // len(key) + 1))[:16])
    bodies = [blob]
    if len(blob) > 32:
        bodies.append(blob[16:])
    for iv in ivs:
        for src in bodies:
            try:
                dec = Cipher(algorithms.AES(key), modes.CBC(iv)).decryptor()
                out = dec.update(src) + dec.finalize()
            except Exception:
                continue
            body = _strip_pad(out)
            if body and body.lstrip()[:9] == MAGIC:
                return body
    for src in bodies:
        try:
            dec = Cipher(algorithms.AES(key), modes.ECB()).decryptor()
            out = dec.update(src) + dec.finalize()
        except Exception:
            continue
        body = _strip_pad(out)
        if body and body.lstrip()[:9] == MAGIC:
            return body
    return None


def candidate_keys(dll: bytes | None, extra: list[str]) -> Iterator[bytes]:
    seen: set[bytes] = set()

    def emit(k: bytes) -> Iterator[bytes]:
        if 16 <= len(k) <= 32 and len(k) % 8 == 0 and k not in seen:
            seen.add(k)
            yield k

    for s in extra:
        s = s.strip()
        if not s:
            continue
        if re.fullmatch(r"[0-9a-fA-F]{32}|[0-9a-fA-F]{48}|[0-9a-fA-F]{64}", s):
            yield from emit(bytes.fromhex(s))
        yield from emit(s.encode("utf-8", "ignore"))
        yield from emit(hashlib.md5(s.encode()).digest())
        yield from emit(hashlib.sha256(s.encode()).digest())

    for common in ("rotaeno", "Rotaeno", "ROTAENO", "chart", "Chart", "rot@eno", "aeskey"):
        yield from emit(common.encode())
        yield from emit(hashlib.md5(common.encode()).digest())
        yield from emit(hashlib.sha256(common.encode()).digest())

    if dll:
        for m in HEX_RE.finditer(dll):
            try:
                yield from emit(bytes.fromhex(m.group(0).decode()))
            except ValueError:
                pass
        for m in PRINTABLE_RE.finditer(dll):
            raw = m.group(0)
            yield from emit(raw)
            for part in re.split(rb"[^0-9a-fA-F]", raw):
                if len(part) in (32, 48, 64) and re.fullmatch(rb"[0-9a-fA-F]+", part):
                    try:
                        yield from emit(bytes.fromhex(part.decode()))
                    except ValueError:
                        pass


def find_payloads(path: str) -> list[tuple[str, bytes]]:
    """返回 [(资产名, base64 原始字节)]"""
    with open(path, "rb") as f:
        data = f.read()
    found: list[tuple[str, bytes]] = []
    name = os.path.splitext(os.path.basename(path))[0]
    text = data.decode("utf-8", "ignore")
    m = NAME_RE.search(text)
    if m:
        cand = m.group(1).strip().strip('"')
        if cand and len(cand) < 120:
            name = cand

    hits = [m.group(1) for m in FIELD_RE.finditer(text)]
    if not hits:
        hits = [m.group(0).decode() for m in B64_RE.finditer(data)]
    for h in hits:
        raw = h.encode() if isinstance(h, str) else h
        found.append((name, raw))
    return found


def extract(in_dir: str, out_dir: str, dll_path: str | None, keys: list[str]) -> tuple[int, int]:
    dll = open(dll_path, "rb").read() if dll_path else None
    key_iter = list(candidate_keys(dll, keys))
    log(f"候选密钥 {len(key_iter)} 个")

    os.makedirs(out_dir, exist_ok=True)
    ok = 0
    total = 0
    for root, _dirs, files in os.walk(in_dir):
        for fn in files:
            p = os.path.join(root, fn)
            if os.path.getsize(p) > 64 * 1024 * 1024:
                continue
            payloads = find_payloads(p)
            if not payloads:
                continue
            total += len(payloads)
            for name, b64 in payloads:
                try:
                    blob = base64.b64decode(b64 + b"=" * (-len(b64) % 4))
                except Exception:
                    continue
                plain = None
                for k in key_iter:
                    plain = try_decrypt(k, blob)
                    if plain:
                        log(f"  [ok] {name}  key={k.hex()} ({len(k)*8}bit)")
                        break
                if not plain:
                    log(f"  [fail] {name}  ({len(blob)} bytes) 未能解密")
                    continue
                text = plain.decode("utf-8", "ignore").replace("\r\n", "\n")
                safe = re.sub(r'[\\/:*?"<>|]', "_", name).strip() or f"chart_{ok}"
                out = os.path.join(out_dir, safe + ".txt")
                with open(out, "w", encoding="utf-8", newline="\n") as f:
                    f.write(text if text.endswith("\n") else text + "\n")
                ok += 1
    return ok, total


def selftest() -> int:
    """用随机密钥加密一段示例谱面，模拟 AssetStudio 导出目录，再走一遍解密流程。"""
    sample = """# Version 2

# BPM
0,150

# Speed
0,1,1

# Note
0,1200,0
1,3175,60
2,3200,135,2,225,4,1,50,50
5,4600,0
6,6983,1
21,7300,105
11,8000,150,0,50,50
"""
    key = hashlib.sha256(b"selftest-key").digest()  # 32B -> AES-256
    iv = b"\x00" * 16
    c = Cipher(algorithms.AES(key), modes.CBC(iv))
    enc = c.encryptor()
    pad = 16 - len(sample.encode()) % 16
    cipher = (enc.update(sample.encode() + bytes([pad]) * pad) + enc.finalize())
    b64 = base64.b64encode(cipher).decode()

    with tempfile.TemporaryDirectory() as td:
        src = os.path.join(td, "src")
        out = os.path.join(td, "out")
        os.makedirs(src)
        dump = (
            "MonoBehaviour: selftest_song [IV]\n"
            '  EncryptedV2ChartString: "%s"\n' % b64
        )
        with open(os.path.join(src, "selftest_song [IV].txt"), "w", encoding="utf-8") as f:
            f.write(dump)
        # 把 key 塞进一个假 dll（模拟从 Assembly-CSharp.dll 里扫到）
        dll = os.path.join(td, "fake.dll")
        with open(dll, "wb") as f:
            f.write(b"\x00\x01junk" + key.hex().encode() + b"\x00" + key + b"\x00")

        ok, total = extract(src, out, dll, [])
        files = os.listdir(out)
        log(f"selftest: decrypted {ok}/{total} -> {files}")
        if ok != 1:
            print("FAIL: nothing decrypted", file=sys.stderr)
            return 1
        got = open(os.path.join(out, files[0]), encoding="utf-8").read()
        if got.strip() != sample.strip():
            print("FAIL: content mismatch", file=sys.stderr)
            return 1
    print("selftest OK")
    return 0


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(description="把你自己 APK 里的 Rotaeno 谱面还原成文本")
    ap.add_argument("--in", dest="in_dir", help="AssetStudio 导出的文件夹")
    ap.add_argument("--out", dest="out_dir", default="charts", help="输出目录（默认 charts）")
    ap.add_argument("--dll", dest="dll", help="Assembly-CSharp.dll（可选，用于自动找 key）")
    ap.add_argument("--key", dest="keys", action="append", default=[], help="直接给 key（hex 或字符串，可多次）")
    ap.add_argument("--selftest", action="store_true", help="跑内置自检")
    a = ap.parse_args(argv)

    if a.selftest:
        return selftest()
    if not a.in_dir:
        ap.print_help()
        return 2
    ok, total = extract(a.in_dir, a.out_dir, a.dll, a.keys)
    log(f"完成：{ok}/{total} 个谱面写入 {a.out_dir}")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
