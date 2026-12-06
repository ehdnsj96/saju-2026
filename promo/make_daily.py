# -*- coding: utf-8 -*-
"""Daily Shorts builder for the '사주 한 장' channel.

Reads promo/topics.json, renders the next unused topic into
promo/out/<YYYYMMDD>_<slug>.mp4 and records progress in promo/state.json.

Visual rules
    · first scene = hook slide: black + red badge, gold highlight, huge type,
      slow zoom-in, faster voice (first 2 seconds decide the scroll).
    · other scenes = body slide: calm dark frame, progress dots, gold rule.
    · ``**word**`` prints in gold, ``__word__`` prints in red.

Usage:
    python3 projects/saju-2026/promo/make_daily.py            # next unused topic
    python3 projects/saju-2026/promo/make_daily.py --index 2  # force topic index
    python3 projects/saju-2026/promo/make_daily.py --dry-run  # print plan only
    python3 projects/saju-2026/promo/make_daily.py --no-state # build test, keep state.json
    python3 projects/saju-2026/promo/make_daily.py --out /tmp/shorts_test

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
BG = "#0b0b0e"
CREAM = "#f6f1e7"
GOLD = "#f0c14b"
RED = "#e23b2e"
MUTED = "#9aa1ac"
DIM = "#6d7683"

FONT_DIR = ROOT.parents[1] / "de-career-kit" / "fonts"
FB = str(FONT_DIR / "Pretendard-Bold.ttf")
FX = str(FONT_DIR / "Pretendard-ExtraBold.ttf")
FM = str(FONT_DIR / "Pretendard-Medium.ttf")
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.otf"

FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "ko-KR-SunHiNeural"
# (rate, pitch) — hook scenes speak faster and higher to hold attention.
VOICE_HOOK = ("+10%", "+3Hz")
VOICE_BODY = ("-2%", "-1Hz")

# 열람 코드·개인정보가 대본에 섞여 나가는 것을 막는 안전장치
FORBIDDEN = re.compile(r"SAJU-[A-Z0-9]{6,}")


def font(path, size):
    return ImageFont.truetype(path, size)


def rich_words(text):
    """'**gold**' / '__red__' 마크업을 단어 단위 (word, color)로 바꾼다."""
    words = []
    for part in re.split(r"(\*\*.+?\*\*|__.+?__)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            col, s = GOLD, part[2:-2]
        elif part.startswith("__") and part.endswith("__") and len(part) > 4:
            col, s = RED, part[2:-2]
        else:
            col, s = None, part
        for w in s.split():
            words.append((w, col))
    return words


def wrap_rich(d, words, f, max_w):
    space = d.textlength(" ", font=f)
    lines, cur, curw = [], [], 0.0
    for w, col in words:
        ww = d.textlength(w, font=f)
        add = ww if not cur else space + ww
        if cur and curw + add > max_w:
            lines.append(cur)
            cur, curw = [(w, col)], ww
        else:
            cur.append((w, col))
            curw += add
    if cur:
        lines.append(cur)
    return lines


def draw_rich(d, x, y, lines, f, base, line_h, underline=True):
    space = d.textlength(" ", font=f)
    for line in lines:
        cx = x
        for w, col in line:
            fill = base if col is None else col
            d.text((cx, y), w, font=f, fill=fill)
            ww = d.textlength(w, font=f)
            if col is not None and underline:
                d.rectangle([cx, y + int(line_h * 0.92), cx + ww, y + int(line_h * 0.92) + 6], fill=col)
            cx += ww + space
        y += line_h
    return y


def fit_rich(d, text, path, sizes, max_w, max_lines):
    words = rich_words(text)
    for size in sizes:
        f = font(path, size)
        lines = wrap_rich(d, words, f, max_w)
        if len(lines) <= max_lines:
            return f, lines, size
    return f, lines, size


def base_canvas():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    # 위에서 내려오는 옅은 금빛
    for r in range(1000, 0, -25):
        a = int(16 * (1 - r / 1000) ** 2)
        d.ellipse([W / 2 - r, -760 - r * 0.25, W / 2 + r, -760 + r * 0.55],
                  fill=(11 + a, 11 + a, 14 + int(a * 0.6)))
    d.rectangle([44, 44, W - 44, H - 44], outline="#26262c", width=3)
    return img, d


def make_hook_slide(top, bottom):
    """첫 2초용 — 빨강 배지 + 금빛 강조 + 큰 글씨, 화면 중앙에 묶어 둔다."""
    img, d = base_canvas()
    # 아래에서 올라오는 붉은 기운
    for r in range(1150, 0, -25):
        a = int(30 * (1 - r / 1150) ** 1.7)
        d.ellipse([W / 2 - r, H - 420 - r * 0.55, W / 2 + r, H - 420 + r * 0.85],
                  fill=(11 + a, 11 + a // 4, 13 + a // 8))

    f, lines, size = fit_rich(d, bottom, FX, (150, 138, 126, 114, 102, 92, 84), W - 232, 4)
    line_h = int(size * 1.24)
    block_h = 94 + 46 + 60 + 70 + line_h * len(lines)
    y = max(250, (H - block_h) // 2 - 40)

    d.rounded_rectangle([100, y, 546, y + 94], radius=16, fill=RED)
    d.text((126, y + 18), "2026 사주 팩트", font=font(FB, 50), fill="#fff6ec")

    d.text((104, y + 140), top, font=font(FM, 60), fill=GOLD)
    main_y = y + 270
    d.rectangle([100, main_y - 6, W - 100, main_y - 1], fill="#3a2a22")
    draw_rich(d, 100, main_y, lines, f, CREAM, line_h)

    # 하단 고정 영역
    d.rectangle([100, H - 372, 108, H - 190], fill=RED)
    d.text((130, H - 372), "위로 없음 · 팩트만", font=font(FB, 44), fill="#ff9c8c")
    d.text((130, H - 300), "사주 한 장", font=font(FB, 58), fill=CREAM)
    d.text((130, H - 226), "2026 병오년 · 만세력 기준", font=font(FM, 38), fill=MUTED)
    d.text((130, H - 168), "ehdnsj96.github.io/saju-2026", font=font(FM, 34), fill=DIM)
    return img


def make_body_slide(top, bottom, idx, total):
    img, d = base_canvas()

    # 진행 점
    for i in range(total):
        x = W - 108 - (total - 1 - i) * 30
        d.ellipse([x, 104, x + 14, 118], fill=GOLD if i <= idx else "#2b2b33")

    f, lines, size = fit_rich(d, bottom, FX, (108, 100, 92, 84), W - 250, 4)
    line_h = int(size * 1.24)
    main_h = line_h * len(lines)
    y0 = max(520, (H - main_h) // 2)

    d.text((104, y0 - 250), "2026 丙午年", font=font(SERIF, 58), fill=GOLD)
    d.text((104, y0 - 148), top, font=font(FM, 60), fill=MUTED)

    d.rectangle([92, y0 + 8, 99, y0 + main_h - 18], fill=GOLD)
    draw_rich(d, 120, y0, lines, f, CREAM, line_h)

    d.line([(104, H - 330), (438, H - 330)], fill=GOLD, width=4)
    d.text((104, H - 296), "사주 한 장", font=font(FB, 54), fill=CREAM)
    d.text((104, H - 226), "2026 병오년 · 만세력 기준", font=font(FM, 38), fill=MUTED)
    d.text((104, H - 166), "ehdnsj96.github.io/saju-2026", font=font(FM, 34), fill=DIM)
    return img


async def tts(text, path, hook=False):
    rate, pitch = VOICE_HOOK if hook else VOICE_BODY
    await edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch).save(str(path))


def duration(path):
    r = subprocess.run([FF, "-i", str(path)], capture_output=True, text=True, errors="replace")
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 4.0


def make_clip(png, mp3, out, hook, seconds):
    """정지 이미지 + 음성 → 영상. 첫 장면은 천천히 당겨 긴장을 만든다."""
    step = 0.0009 if hook else 0.0004
    top = 1.10 if hook else 1.05
    vf = ("scale=1080:1920,"
          "zoompan=z='min(1.0+%s*on,%s)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
          ":d=1:s=1080x1920:fps=30" % (step, top))
    subprocess.run([FF, "-y", "-loop", "1", "-i", str(png), "-i", str(mp3),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30",
                    "-c:a", "aac", "-b:a", "128k",
                    "-t", "%.2f" % seconds, "-shortest",
                    "-vf", vf, str(out)], check=True, capture_output=True)


def load(name, default):
    p = ROOT / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--index", type=int)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-state", action="store_true", help="테스트 빌드: state.json을 건드리지 않음")
    ap.add_argument("--out", default="", help="출력 폴더(기본 promo/out)")
    a = ap.parse_args()

    topics = load("topics.json", {"topics": []})["topics"]
    state = load("state.json", {"used": []})
    if not topics:
        print("topics.json is empty")
        return 2

    if a.index is not None:
        idx = a.index
    else:
        used = set(state.get("used", []))
        remaining = [i for i, t in enumerate(topics) if t["slug"] not in used]
        if not remaining:
            print("NO_TOPICS_LEFT: extend promo/topics.json")
            return 2
        idx = remaining[0]

    topic = topics[idx]
    blob = json.dumps(topic, ensure_ascii=False)
    if FORBIDDEN.search(blob):
        print("REFUSED: 대본에 열람 코드 형식(SAJU-XXXXXX)이 들어 있습니다")
        return 1

    today = dt.date.today().strftime("%Y%m%d")
    print(json.dumps({"index": idx, "slug": topic["slug"], "title": topic["title"],
                      "description": topic["desc"], "date": today}, ensure_ascii=False))
    if a.dry_run:
        return 0

    out = Path(a.out) if a.out else ROOT / "out"
    out.mkdir(parents=True, exist_ok=True)
    clips = []
    total = len(topic["scenes"])
    for i, sc in enumerate(topic["scenes"]):
        hook = (i == 0)
        png = out / f"{today}_{i}.png"
        (make_hook_slide if hook else lambda t, b: make_body_slide(t, b, i, total))(sc["top"], sc["bottom"]).save(png)
        mp3 = out / f"{today}_{i}.mp3"
        asyncio.run(tts(sc["say"], mp3, hook=hook))
        clip = out / f"{today}_{i}.mp4"
        make_clip(png, mp3, clip, hook, duration(mp3) + 0.5)
        clips.append(clip)

    listf = out / f"{today}_list.txt"
    listf.write_text("".join("file '%s'\n" % c.resolve() for c in clips), encoding="utf-8")
    final = out / f"{today}_{topic['slug']}.mp4"
    subprocess.run([FF, "-y", "-f", "concat", "-safe", "0", "-i", str(listf),
                    "-c", "copy", str(final)], check=True, capture_output=True)

    if not a.no_state:
        state.setdefault("used", []).append(topic["slug"])
        state["last"] = {"date": today, "slug": topic["slug"], "file": str(final)}
        (ROOT / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    print("BUILT", final, "%.1fs" % duration(final))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
