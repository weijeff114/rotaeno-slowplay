#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 Rotaeno APK 里提取官方歌曲音频，供本地曲库自动配套使用。

用法（在项目根目录，且已 pip install UnityPy，系统里有 ffmpeg）：
    python tools/extract_song_audio.py
    python tools/extract_song_audio.py --force            # 重新提取全部
    python tools/extract_song_audio.py --only after-rain  # 只提取某首歌
    python tools/extract_song_audio.py --bitrate 128k

数据来源：APK 的 assets/aa/... 中每首歌的「Full」（完整版）AudioClip，
路径形如 .../songs/<slug>/songfull-<slug>.wav_<hash>.bundle 或
.../song/<slug>/song-full_<hash>.bundle。用 UnityPy 解出 WAV 样本后，
经 ffmpeg 转成 AAC（.m4a，默认 128kbps），写入
    android/assets/www/audio/<song-id>.m4a
并回写 official_charts.json 的 audio 字段（文件名或 null）。

产物都在 .gitignore 里（官方音频受版权保护，不要提交/分发）。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_APK = os.path.join(HERE, "build", "game_dl", "rotaeno.apk")
DEFAULT_MANIFEST = os.path.join(HERE, "android", "assets", "www", "official_charts.json")
DEFAULT_OUT = os.path.join(HERE, "android", "assets", "www", "audio")
AUDIO_EXTS = (".m4a", ".ogg", ".mp3")

FULL_RE = re.compile(r"/(?:songs?)/([^/]+)/[^/]*song-?fu[l]{0,2}[^/]*\.bundle$", re.I)
AUDIO_BUNDLE_RE = re.compile(r"/(?:songs?)/([^/]+)/[^/]*\.(?:wav|ogg|mp3|m4a)[^/]*\.bundle$", re.I)


def norm_slug(s: str) -> str:
    return re.sub(r"[\s_]+", "-", str(s).strip().lower()).strip("-")


def build_dir_map(apk_path: str) -> dict[str, list[tuple[int, str]]]:
    """slug(norm) -> [(bundle 大小, bundle 路径)]：该歌曲目录下所有音频类 bundle（排除 preview/cover 等）。"""
    z = zipfile.ZipFile(apk_path)
    out: dict[str, list[tuple[int, str]]] = {}
    try:
        for info in z.infolist():
            n = info.filename
            if not n.lower().endswith(".bundle"):
                continue
            m = AUDIO_BUNDLE_RE.search(n)
            if not m:
                continue
            base = n.rsplit("/", 1)[-1].lower()
            if "preview" in base or "cover" in base or "icon" in base or "psd" in base or "storyboard" in base:
                continue
            out.setdefault(norm_slug(m.group(1)), []).append((info.file_size, n))
    finally:
        z.close()
    return out


def find_bundle_for_song(slug_map: dict[str, str], dir_map: dict[str, list[tuple[int, str]]], sid: str) -> str | None:
    key = norm_slug(sid)
    if key in slug_map:
        return slug_map[key]
    # 去掉截图/难度后缀（如 quadruplicity-mg -> quadruplicity）
    parts = key.split("-")
    for cut in range(1, min(4, len(parts))):
        cand = "-".join(parts[:-cut])
        if cand in slug_map:
            return slug_map[cand]
        cands = dir_map.get(cand)
        if cands:
            return sorted(cands, reverse=True)[0][1]
    cands = dir_map.get(key)
    if cands:
        # 偏好名称带 full 的，否则取最大的
        for size, n in sorted(cands, reverse=True):
            if "full" in n.rsplit("/", 1)[-1].lower():
                return n
        return sorted(cands, reverse=True)[0][1]
    return None


def find_ffmpeg(arg: str | None) -> str | None:
    if arg:
        return arg if os.path.exists(arg) else None
    found = shutil.which("ffmpeg")
    if found:
        return found
    for cand in (
        os.path.join(os.environ.get("USERPROFILE", ""), "miniconda3", "ffmpeg.exe"),
        r"C:\ffmpeg\bin\ffmpeg.exe",
    ):
        if os.path.exists(cand):
            return cand
    return None


def build_slug_map(apk_path: str) -> dict[str, str]:
    """slug(norm) -> APK 内歌曲 Full bundle 路径。"""
    z = zipfile.ZipFile(apk_path)
    out: dict[str, str] = {}
    try:
        for n in z.namelist():
            if not n.lower().endswith(".bundle"):
                continue
            m = FULL_RE.search(n)
            if not m:
                continue
            slug = norm_slug(m.group(1))
            # 命名版优先（路径里带 songs/<slug>/songfull-<slug>），其次通用版
            named = "songfull-" in n.lower()
            if slug not in out:
                out[slug] = n
            elif named and "songfull-" not in out[slug].lower():
                out[slug] = n
    finally:
        z.close()
    return out


def extract_wav_bytes(bundle_bytes: bytes, tmpdir: str) -> bytes | None:
    import UnityPy  # 延迟导入，方便没装 UnityPy 时也能 --help

    bpath = os.path.join(tmpdir, "song.bundle")
    with open(bpath, "wb") as f:
        f.write(bundle_bytes)
    env = UnityPy.load(bpath)
    best = None
    for o in env.objects:
        if o.type.name != "AudioClip":
            continue
        clip = o.read()
        samples = getattr(clip, "samples", None)
        if not samples:
            continue
        for _k, v in samples.items():
            if hasattr(v, "__len__") and (best is None or len(v) > len(best)):
                best = bytes(v)
    return best


def encode_aac(wav_bytes: bytes, out_path: str, ffmpeg: str, bitrate: str, tmpdir: str) -> bool:
    head = wav_bytes[:4]
    if head == b"RIFF":
        ext = ".wav"
    elif head == b"OggS":
        ext = ".ogg"
    elif head == b"fLaC":
        ext = ".flac"
    else:
        ext = ".bin"
    in_path = os.path.join(tmpdir, "song" + ext)
    tmp_out = os.path.join(tmpdir, "song.m4a")
    with open(in_path, "wb") as f:
        f.write(wav_bytes)
    cmd = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-i", in_path, "-vn", "-c:a", "aac", "-b:a", bitrate,
        "-ar", "44100", "-ac", "2", "-movflags", "+faststart", tmp_out,
    ]
    try:
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    except subprocess.CalledProcessError as e:
        print("  ffmpeg failed:", (e.stderr or b"").decode("utf-8", "replace")[:300])
        return False
    if not os.path.exists(tmp_out) or os.path.getsize(tmp_out) < 1000:
        return False
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    os.replace(tmp_out, out_path)
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description="提取 Rotaeno 官方歌曲音频到本地曲库")
    ap.add_argument("--apk", default=DEFAULT_APK)
    ap.add_argument("--manifest", default=DEFAULT_MANIFEST)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--bitrate", default="128k")
    ap.add_argument("--ffmpeg", default=None)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--only", default=None, help="只提取指定 song id（逗号分隔）")
    args = ap.parse_args()

    if not os.path.exists(args.apk):
        print("APK 不存在:", args.apk)
        return 1
    with open(args.manifest, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    songs = manifest.get("songs") or []
    if not songs:
        print("曲库清单为空:", args.manifest)
        return 1
    ffmpeg = find_ffmpeg(args.ffmpeg)
    if not ffmpeg:
        print("没找到 ffmpeg（可加 --ffmpeg 路径，或装 Python 包 imageio-ffmpeg）")
        return 1

    only = None
    if args.only:
        only = {s.strip().lower() for s in args.only.split(",") if s.strip()}
    os.makedirs(args.out, exist_ok=True)

    slug_map = build_slug_map(args.apk)
    dir_map = build_dir_map(args.apk)
    print(f"APK 中歌曲目录 {len(dir_map)} 个，命名完整版 bundle {len(slug_map)} 个；曲库歌曲: {len(songs)} 首")

    todo = []
    missing = []
    for s in songs:
        sid = str(s.get("id", ""))
        if only is not None and sid.lower() not in only:
            continue
        out_path = os.path.join(args.out, sid + ".m4a")
        if os.path.exists(out_path) and os.path.getsize(out_path) > 10000 and not args.force:
            todo.append((s, None, out_path, True))
            continue
        entry = find_bundle_for_song(slug_map, dir_map, sid)
        if not entry:
            missing.append(sid)
            continue
        todo.append((s, entry, out_path, False))

    total = len(todo)
    done = 0
    skipped = 0
    failed = []
    t0 = time.time()
    z = zipfile.ZipFile(args.apk)
    try:
        with tempfile.TemporaryDirectory(prefix="rotaeno_audio_", ignore_cleanup_errors=True) as tmpdir:
            for i, (s, entry, out_path, already) in enumerate(todo, 1):
                sid = str(s.get("id", ""))
                if already:
                    skipped += 1
                    continue
                try:
                    bundle_bytes = z.read(entry)
                    wav = extract_wav_bytes(bundle_bytes, tmpdir)
                    if not wav:
                        failed.append(sid)
                        print(f"[{i}/{total}] {sid}: 没有 AudioClip 样本", flush=True)
                        continue
                    ok = encode_aac(wav, out_path, ffmpeg, args.bitrate, tmpdir)
                    if ok:
                        done += 1
                        print(f"[{i}/{total}] {sid}: {os.path.getsize(out_path) / 1048576:.2f} MB  ({time.time() - t0:.0f}s)", flush=True)
                    else:
                        failed.append(sid)
                except Exception as e:  # noqa: BLE001
                    failed.append(sid)
                    print(f"[{i}/{total}] {sid}: 提取失败 {type(e).__name__}: {e}", flush=True)
    finally:
        z.close()

    # 回写 audio 字段
    for s in songs:
        sid = str(s.get("id", ""))
        af = None
        for ext in AUDIO_EXTS:
            if os.path.exists(os.path.join(args.out, sid + ext)) and os.path.getsize(os.path.join(args.out, sid + ext)) > 10000:
                af = sid + ext
                break
        s["audio"] = af
    with open(args.manifest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))

    with_audio = sum(1 for s in songs if s.get("audio"))
    print(f"完成: 新提取 {done}，已有跳过 {skipped}，失败 {len(failed)} {failed[:8]}，未匹配 bundle {len(missing)} {missing[:8]}")
    print(f"曲库 {len(songs)} 首中有音频的: {with_audio}")
    return 0 if not failed and not missing else 2


if __name__ == "__main__":
    raise SystemExit(main())
