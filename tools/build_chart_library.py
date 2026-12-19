#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把本地已还原的官方谱面 (.research/charts/*.txt) 整理成网页端可用的本地曲库。

用法（在项目根目录）：
    python tools/build_chart_library.py
    python tools/build_chart_library.py --src .research/charts
    python tools/build_chart_library.py --songdb "D:/RotaBot-main/RotaBot-main/rotaeno/database/song_data.db"

产物（默认都写进 android/assets/www/，并在 .gitignore 里忽略，不要提交/分发）：
    charts/<slug>__<diff>.txt      规范化命名的谱面文件
    official_charts.json           曲库清单：曲名 / 曲师 / 各难度（文件名、等级、音符数、BPM、时长）

可选 --songdb 指向 RotaBot 的 song_data.db（songs / song_levels 表），用于补充曲名、曲师与难度等级。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SRC = os.path.join(HERE, ".research", "charts")
DEFAULT_OUT = os.path.join(HERE, "android", "assets", "www", "charts")
DEFAULT_MANIFEST = os.path.join(HERE, "android", "assets", "www", "official_charts.json")
DEFAULT_SONGDB = r"D:\RotaBot-main\RotaBot-main\rotaeno\database\song_data.db"

NAME_RE = re.compile(r"^(.*?)\s*\[([^\[\]]+)\]\.txt$", re.IGNORECASE)
DIFF_ORDER = {"I": 0, "II": 1, "III": 2, "IV": 3, "SP": 8, "2 Player": 9}


def pretty_title(slug: str) -> str:
    s = slug.strip().rstrip("_").strip()
    if s == "IEOpella":
        return "IEOpella"
    words = [w for w in re.split(r"[-_\s]+", s) if w]
    out = []
    for w in words:
        if w.isupper() or any(ch.isdigit() for ch in w):
            out.append(w)
        elif w.islower():
            out.append(w[:1].upper() + w[1:])
        else:
            out.append(w)
    return " ".join(out)


def load_songdb(path: str | None) -> tuple[dict, dict]:
    songs: dict[str, tuple[str, str]] = {}
    levels: dict[str, dict] = {}
    if not path or not os.path.exists(path):
        return songs, levels
    try:
        conn = sqlite3.connect(path)
        for sid, title, artist in conn.execute("select id, title, artist from songs"):
            songs[str(sid)] = (str(title), str(artist))
        for sid, data in conn.execute("select id, levels_data from song_levels"):
            try:
                levels[str(sid)] = json.loads(data)
            except Exception:
                pass
        conn.close()
    except Exception as e:  # noqa: BLE001
        print("song db skip:", e, file=sys.stderr)
    return songs, levels


def read_chart_stats(text: str) -> dict:
    """粗略统计：音符行数 / 最后音符时间 / 首个 BPM。"""
    notes = 0
    max_time = 0.0
    bpm = None
    section = ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith("#"):
            head = line.lstrip("#").strip()
            section = head.split()[0].lower() if head else ""
            continue
        if not re.match(r"^-?\d", line):
            continue
        parts = [p.strip() for p in line.split(",")]
        try:
            nums = [float(p) for p in parts]
        except ValueError:
            continue
        if section == "bpm":
            # 行格式：time_ms,bpm
            if bpm is None and len(nums) >= 2:
                bpm = nums[1]
        elif section == "note" and len(nums) >= 2:
            # 与官方 txt 一致：有类型时 time 在第二列；缺省类型(时间,角度)时 time 在第一列
            is_typed = len(nums) >= 3 and parts[0].lstrip("-").isdigit()
            ntype = int(nums[0]) if is_typed else 0
            t = nums[1] if is_typed else nums[0]
            if ntype != 11:  # Trail（引导线点）不算可打击音符
                notes += 1
            max_time = max(max_time, t)
    return {"n": notes, "dur": int(round(max_time)), "bpm": bpm}


def safe_name(s: str) -> str:
    s = s.strip().rstrip("_").strip()
    s = re.sub(r"[\\/:*?\"<>|]+", "_", s)
    s = re.sub(r"\s+", "_", s)
    return s or "chart"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=DEFAULT_SRC)
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--manifest", default=DEFAULT_MANIFEST)
    ap.add_argument("--songdb", default=DEFAULT_SONGDB)
    args = ap.parse_args()

    if not os.path.isdir(args.src):
        print("source dir not found:", args.src)
        return 1
    os.makedirs(args.out, exist_ok=True)
    for old in os.listdir(args.out):
        if old.endswith(".txt") or old.endswith(".json"):
            os.remove(os.path.join(args.out, old))

    db_songs, db_levels = load_songdb(args.songdb)
    songs: dict[str, dict] = {}
    seen: dict[tuple[str, str], str] = {}
    files = sorted(f for f in os.listdir(args.src) if f.lower().endswith(".txt"))
    skipped = 0
    for fn in files:
        m = NAME_RE.match(fn)
        if not m:
            skipped += 1
            continue
        slug = m.group(1).strip()
        diff = m.group(2).strip()
        norm_slug = slug.rstrip("_").strip()
        if (norm_slug, diff) in seen:
            skipped += 1
            continue
        seen[(norm_slug, diff)] = fn
        with open(os.path.join(args.src, fn), "r", encoding="utf-8-sig", errors="replace") as f:
            text = f.read()
        stats = read_chart_stats(text)
        out_name = f"{safe_name(norm_slug)}__{safe_name(diff)}.txt"
        with open(os.path.join(args.out, out_name), "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        song = songs.setdefault(norm_slug, {"id": norm_slug, "title": None, "artist": None, "charts": []})
        song["charts"].append({
            "d": diff,
            "f": out_name,
            "n": stats["n"],
            "bpm": stats["bpm"],
            "dur": stats["dur"],
        })

    # 合并 song_data.db 元数据（按 slug 小写匹配）
    db_lower = {k.lower(): k for k in db_songs}
    for slug, song in songs.items():
        key = db_songs.get(slug) and slug or db_lower.get(slug.lower())
        title = artist = None
        lv_map = {}
        if key:
            title, artist = db_songs[key]
            lv_map = db_levels.get(key, {}) or {}
        song["title"] = title or pretty_title(slug)
        song["artist"] = artist or ""
        for chart in song["charts"]:
            info = lv_map.get(chart["d"])
            lv = None
            if isinstance(info, dict):
                lv = info.get("level")
                if lv is None:
                    lv = info.get("num")
            chart["lv"] = lv
        song["charts"].sort(key=lambda c: (DIFF_ORDER.get(c["d"], 5), c["d"]))
        for k in ("id", "title", "artist", "charts"):
            pass

    audio_dir = os.path.join(os.path.dirname(args.manifest), "audio")

    def audio_for(sid: str):
        for ext in (".m4a", ".ogg", ".mp3"):
            p = os.path.join(audio_dir, sid + ext)
            if os.path.exists(p) and os.path.getsize(p) > 10000:
                return sid + ext
        return None

    out_songs = []
    for slug in sorted(songs, key=lambda s: (songs[s]["title"] or s).lower()):
        s = songs[slug]
        out_songs.append({
            "id": s["id"],
            "title": s["title"],
            "artist": s["artist"],
            "audio": audio_for(s["id"]),
            "charts": s["charts"],
        })
    manifest = {
        "generated": __import__("datetime").datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "songs": out_songs,
    }
    with open(args.manifest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(",", ":"))
    total_charts = sum(len(s["charts"]) for s in out_songs)
    matched = sum(1 for s in out_songs if s["id"] in db_songs or s["id"].lower() in db_lower)
    print(f"songs: {len(out_songs)}  charts: {total_charts}  (source files: {len(files)}, skipped: {skipped})")
    print(f"db matched songs: {matched} / {len(out_songs)}  (db: {args.songdb if db_songs else 'none'})")
    print("manifest:", args.manifest)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
