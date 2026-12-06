# -*- coding: utf-8 -*-
"""Daily Shorts builder for the '사주 한 장' channel.

Reads promo/topics.json, renders the next unused topic into
promo/out/<YYYYMMDD>_<slug>.mp4 and records progress in promo/state.json.

Usage:
    python3 projects/saju-2026/promo/make_daily.py            # next unused topic
    python3 projects/saju-2026/promo/make_daily.py --index 2  # force topic index
    python3 projects/saju-2026/promo/make_daily.py --dry-run  # print plan only

Exit codes: 0 ok, 2 no topics left (extend topics.json), 1 build failure.
"""
import argparse
import asyncio
import datetime as dt
import json
import re
import subprocess
from pathlib import Path

import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent          # projects/saju-2026/promo
W, H = 1080, 1920
GOLD, CREAM, MUTED, BG = "#d8b168", "#f2ede4", "#a9b1bd", "#0e1116"

FONT_DIR = ROOT.parents[1] / "de-career-kit" / "fonts"
FB = str(FONT_DIR / "Pretendard-Bold.ttf")
FX = str(FONT_DIR / "Pretendard-ExtraBold.ttf")
FM = str(FONT_DIR / "Pretendard-Medium.ttf")
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf"

FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICE, RATE, PITCH = "ko-KR-SunHiNeural", "-4%", "-2Hz"


def font(path, size):
    return ImageFont.truetype(path, size)


def wrap(d, text, f, max_w):
    lines, cur = [], ""
    for word in text.split(" "):
        t = (cur + " " + word).strip()
        if d.textlength(t, font=f) <= max_w:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def make_slide(top, bottom):
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    for r in range(900, 0, -20):
        a = int(22 * (1 - r / 900) ** 2)
        d.ellipse([W / 2 - r, -620 - r * 0.3, W / 2 + r, -620 + r * 0.7],
                  fill=(14 + a, 17 + a, 22 + int(a * 0.7)))
    d.rectangle([40, 40, W - 40, H - 40], outline="#232833", width=3)
    d.line([(W - 150, 620), (W - 150, 1180)], fill="#1e232c", width=3)

    y = 560
    d.text((110, y), "2026 丙午年", font=font(SERIF, 62), fill=GOLD)
    y += 118
    d.text((110, y), top, font=font(FM, 66), fill=MUTED)
    y += 100
    f = font(FX, 96)
    for line in wrap(d, bottom, f, W - 260):
        d.text((108, y), line, font=f, fill=CREAM)
        y += 122

    d.line([(110, H - 330), (430, H - 330)], fill=GOLD, width=4)
    d.text((110, H - 296), "사주 한 장", font=font(FB, 54), fill=CREAM)
    d.text((110, H - 226), "2026 병오년 신년 사주 리포트", font=font(FM, 38), fill=MUTED)
    d.text((110, H - 160), "ehdnsj96.github.io/saju-2026", font=font(FM, 34), fill="#6d7683")
    return img


async def tts(text, path):
    await edge_tts.Communicate(text, VOICE, rate=RATE, pitch=PITCH).save(str(path))


def duration(path):
    r = subprocess.run([FF, "-i", str(path)], capture_output=True, text=True, errors="replace")
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 4.0


def load(name, default):
    p = ROOT / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--index", type=int)
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    topics = load("topics.json", {"topics": []})["topics"]
    state = load("state.json", {"used": []})
    if not topics:
        print("topics.json is empty"); return 2

    if a.index is not None:
        idx = a.index
    else:
        used = set(state.get("used", []))
        remaining = [i for i, t in enumerate(topics) if t["slug"] not in used]
        if not remaining:
            print("NO_TOPICS_LEFT: extend promo/topics.json"); return 2
        idx = remaining[0]

    topic = topics[idx]
    today = dt.date.today().strftime("%Y%m%d")
    print(json.dumps({"index": idx, "slug": topic["slug"], "title": topic["title"],
                      "description": topic["desc"], "date": today}, ensure_ascii=False))
    if a.dry_run:
        return 0

    out = ROOT / "out"
    out.mkdir(exist_ok=True)
    clips = []
    for i, sc in enumerate(topic["scenes"]):
        png = out / f"{today}_{i}.png"
        make_slide(sc["top"], sc["bottom"]).save(png)
        mp3 = out / f"{today}_{i}.mp3"
        asyncio.run(tts(sc["say"], mp3))
        clip = out / f"{today}_{i}.mp4"
        subprocess.run([FF, "-y", "-loop", "1", "-i", str(png), "-i", str(mp3),
                        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30",
                        "-c:a", "aac", "-b:a", "128k",
                        "-t", f"{duration(mp3) + 0.6:.2f}", "-shortest",
                        "-vf", "scale=1080:1920", str(clip)],
                       check=True, capture_output=True)
        clips.append(clip)

    listf = out / f"{today}_list.txt"
    listf.write_text("".join(f"file '{c.resolve()}'\n" for c in clips), encoding="utf-8")
    final = out / f"{today}_{topic['slug']}.mp4"
    subprocess.run([FF, "-y", "-f", "concat", "-safe", "0", "-i", str(listf),
                    "-c", "copy", str(final)], check=True, capture_output=True)

    state.setdefault("used", []).append(topic["slug"])
    state["last"] = {"date": today, "slug": topic["slug"], "file": str(final)}
    (ROOT / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    print("BUILT", final, f"{duration(final):.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
