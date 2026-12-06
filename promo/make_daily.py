# -*- coding: utf-8 -*-
"""Daily Shorts builder for the '사주 한 장' channel — 3D/4D animated edition.

Reads promo/topics.json, renders the next unused topic into
promo/out/<YYYYMMDD>_<slug>.mp4 and records progress in promo/state.json.

Visual rules (2026-12 rework)
    · background = a reusable 6s 9:16 3D motion plate from promo/assets/
      (bg_destiny / bg_wealth / bg_love), chosen by the topic category,
      palindromed into a seamless 12s loop, slow Ken-Burns zoom, dark scrim.
    · scenes are cross-faded (video xfade + audio acrossfade), not hard cut.
    · YouTube Shorts mobile SAFE ZONE is hard-enforced:
          text allowed only in  x 64..880 , y 300..1180
          never in          y 1240..1920 (YT title/handle/share/nav)
                            y    0..240  (back / search)
                            x  900..1080 (like / comment / share rail)
      the old bottom footer ("사주 한 장 / 2026 병오년 · 만세력 기준 / URL")
      is gone entirely.
    · one font family only (Pretendard) — no serif hanzi like 丙午年,
      Korean reads "2026 병오년".
    · ``**word**`` prints in gold, ``__word__`` prints in red.

Usage:
    python3 projects/saju-2026/promo/make_daily.py            # next unused topic
    python3 projects/saju-2026/promo/make_daily.py --index 2  # force topic index
    python3 projects/saju-2026/promo/make_daily.py --dry-run  # print plan only
    python3 projects/saju-2026/promo/make_daily.py --no-state # build test, keep state.json
    python3 projects/saju-2026/promo/make_daily.py --out /tmp/shorts_test
    python3 projects/saju-2026/promo/make_daily.py --no-state --out promo/out/preview_3d.mp4

`--out` ending in .mp4 is treated as the final file (intermediates stay next to it).

Exit codes: 0 ok, 2 no topics left (extend topics.json), 1 build failure.
"""
import argparse
import asyncio
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import edge_tts
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent          # projects/saju-2026/promo
ASSETS = ROOT / "assets"
W, H = 1080, 1920

CREAM = "#f7f2e8"
GOLD = "#f2c65a"
RED = "#e23b2e"
MUTED = "#dfe4ea"
DIM = "#98a1b0"

# ── Shorts safe zone (hard limits) ────────────────────────────────────────────
SAFE = (64, 300, 880, 1180)      # x0, y0, x1, y1 — text must stay inside
DRAW = (88, 318, 856, 1160)      # inner working area (leaves room for soft shadow)

FONT_DIR = ROOT.parents[1] / "de-career-kit" / "fonts"
FB = str(FONT_DIR / "Pretendard-Bold.ttf")
FX = str(FONT_DIR / "Pretendard-ExtraBold.ttf")
FM = str(FONT_DIR / "Pretendard-Medium.ttf")
FR = str(FONT_DIR / "Pretendard-Regular.ttf")

FF = imageio_ffmpeg.get_ffmpeg_exe()
VOICE = "ko-KR-SunHiNeural"
# (rate, pitch) — hook scenes speak faster and higher to hold attention.
VOICE_HOOK = ("+10%", "+3Hz")
VOICE_BODY = ("-2%", "-1Hz")

XFADE = 0.25         # scene cross-fade seconds (짧게 — 자막 겹침 최소화)

# 열람 코드·개인정보가 대본에 섞여 나가는 것을 막는 안전장치
FORBIDDEN = re.compile(r"SAJU-[A-Z0-9]{6,}")

# ── 3D background plates ─────────────────────────────────────────────────────
BG_MONEY = "bg_wealth.mp4"
BG_LOVE = "bg_love.mp4"
BG_FATE = "bg_destiny.mp4"

# topic slug → category → plate
CATEGORY = {
    "2026-chongun": "general",
    "money-leak": "money",
    "job-regret": "work",
    "couple-clash": "love",
    "free-fortune": "general",
    "daebak-vs": "general",
    "money-none": "money",
    "work-stuck": "work",
    "love-tire": "love",
    "july-warning": "work",
    "ex-return": "love",
    "salary-timing": "money",
    "move-house": "general",
    "saju-myth": "general",
    "money-two-months": "money",
}
PLATE = {
    "money": BG_MONEY,
    "love": BG_LOVE,
    "work": BG_FATE,
    "general": BG_FATE,
}
TAG = {
    "money": "재물운",
    "love": "연애운",
    "work": "직장운",
    "general": "총운",
}


def category_of(topic):
    """재물 / 직장 / 연애 / 총운 — explicit field wins, else slug, else keywords."""
    if topic.get("category") in PLATE:
        return topic["category"]
    slug = topic.get("slug", "")
    if slug in CATEGORY:
        return CATEGORY[slug]
    key = (slug + " " + topic.get("title", "")).lower()
    if any(k in key for k in ("money", "salary", "돈", "연봉", "재물")):
        return "money"
    if any(k in key for k in ("love", "couple", "연애", "연인")):
        return "love"
    if any(k in key for k in ("job", "work", "직장", "이직", "회사")):
        return "work"
    return "general"


# ── text helpers ─────────────────────────────────────────────────────────────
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


def stroke_for(size):
    """3D 배경 위 가독성용 얇은 검정 테두리."""
    return max(2, int(size * 0.045))


def draw_rich(d, x, y, lines, f, base, line_h, underline=True, size=100):
    space = d.textlength(" ", font=f)
    sw = stroke_for(size)
    st = (0, 0, 0, 170)
    for line in lines:
        cx = x
        for w, col in line:
            fill = base if col is None else col
            d.text((cx, y), w, font=f, fill=fill, stroke_width=sw, stroke_fill=st)
            ww = d.textlength(w, font=f)
            if col is not None and underline:
                d.rectangle([cx, y + int(line_h * 0.86), cx + ww, y + int(line_h * 0.86) + 6],
                            fill=col)
            cx += ww + space
        y += line_h
    return y


def fit_rich(d, text, path, sizes, max_w, max_lines):
    words = rich_words(text)
    f = font(path, sizes[-1])
    lines = []
    size = sizes[-1]
    for s in sizes:
        f = font(path, s)
        lines = wrap_rich(d, words, f, max_w)
        size = s
        if len(lines) <= max_lines:
            break
    return f, lines, size


def soft_shadow(layer, blur=12, strength=200):
    """alpha 기반 그림자 — 3D 배경 위에서도 글자가 살아 있게."""
    a = layer.getchannel("A").point(lambda v: int(v * strength / 255))
    sh = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    sh.putalpha(a)
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    out = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    out.alpha_composite(sh)
    out.alpha_composite(layer)
    return out


# ── scene layers (transparent, over the 3D plate) ────────────────────────────
def mask_to_safe(layer, feather=22):
    """알파를 세이프존 밖에서 0으로 — 그림자 번짐까지 물리적으로 차단."""
    x0, y0, x1, y1 = SAFE
    a = np.array(layer.getchannel("A")).astype(np.float32)
    yy = np.arange(H, dtype=np.float32)[:, None]
    xx = np.arange(W, dtype=np.float32)[None, :]
    gx = np.clip(np.minimum(xx - x0, x1 - xx) / feather, 0, 1)
    gy = np.clip(np.minimum(yy - y0, y1 - yy) / feather, 0, 1)
    a *= gx * gy
    layer.putalpha(Image.fromarray(a.astype(np.uint8), "L"))
    return layer


def _layer():
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def make_hook_layer(top, bottom, tag):
    """첫 2초 — 빨강 배지 + 금빛 강조 + 큰 글씨, 세이프존 안에서만."""
    x0, y0, x1, y1 = DRAW
    img, d = _layer()
    max_w = x1 - x0

    # 배지 + 채널 라벨 (세이프존 상단)
    by = y0 + 4
    bw = 452
    d.rounded_rectangle([x0, by, x0 + bw, by + 84], radius=14, fill=RED)
    d.text((x0 + 26, by + 17), "2026 사주 팩트", font=font(FB, 46), fill="#fff7ee")
    d.text((x0 + bw + 22, by + 30), "사주 한 장", font=font(FM, 40), fill=MUTED)

    # 카테고리 eyebrow
    ey = by + 118
    sw = (0, 0, 0, 160)
    d.text((x0, ey), tag, font=font(FB, 52), fill=GOLD, stroke_width=3, stroke_fill=sw)
    d.text((x0 + d.textlength(tag, font=font(FB, 52)) + 18, ey + 6),
           "2026 병오년", font=font(FM, 40), fill=MUTED, stroke_width=2, stroke_fill=sw)

    # 'top' 한 줄
    ty = ey + 96
    f_top = font(FM, 54)
    lines_top = wrap_rich(d, rich_words(top), f_top, max_w)
    for ln in lines_top[:2]:
        cx = x0
        for w, col in ln:
            d.text((cx, ty), w, font=f_top, fill=CREAM if col is None else col,
                   stroke_width=3, stroke_fill=(0, 0, 0, 160))
            cx += d.textlength(w, font=f_top) + d.textlength(" ", font=f_top)
        ty += 66
    ty += 10

    # 금빛 룰 + 본문
    d.rectangle([x0, ty, x1, ty + 5], fill=GOLD)
    my = ty + 28
    f, lines, size = fit_rich(d, bottom, FX, (124, 114, 104, 96, 88, 80), max_w, 4)
    line_h = int(size * 1.24)
    draw_rich(d, x0, my, lines, f, CREAM, line_h, size=size)

    return mask_to_safe(soft_shadow(img, 12, 205))


def make_body_layer(top, bottom, idx, total, tag):
    x0, y0, x1, y1 = DRAW
    img, d = _layer()
    max_w = x1 - x0

    # 진행 점 (세이프존 안, 우측 상단)
    for i in range(total):
        cx = x1 - (total - 1 - i) * 30 - 15
        cy = y0 + 8
        if i <= idx:
            d.ellipse([cx, cy, cx + 15, cy + 15], fill=GOLD, outline=(0, 0, 0, 150), width=2)
        else:
            d.ellipse([cx, cy, cx + 15, cy + 15], fill="#767c88", outline=(0, 0, 0, 150), width=2)

    # eyebrow (채널 + 연도, 한글 전용 — 명조 튐 없음)
    d.text((x0, y0 + 2), "사주 한 장 · 2026 병오년", font=font(FM, 42), fill=GOLD,
           stroke_width=2, stroke_fill=(0, 0, 0, 160))

    # 'top' 라벨
    ty = y0 + 106
    f_top = font(FB, 54)
    for ln in wrap_rich(d, rich_words(top), f_top, max_w)[:2]:
        cx = x0
        for w, col in ln:
            d.text((cx, ty), w, font=f_top, fill="#eef2f8" if col is None else col,
                   stroke_width=3, stroke_fill=(0, 0, 0, 150))
            cx += d.textlength(w, font=f_top) + d.textlength(" ", font=f_top)
        ty += 68

    my = ty + 22
    f, lines, size = fit_rich(d, bottom, FX, (112, 104, 96, 88, 80), max_w - 40, 4)
    line_h = int(size * 1.26)
    main_h = line_h * len(lines)
    d.rectangle([x0 - 18, my + 12, x0 - 6, my + main_h - 26], fill=GOLD)
    draw_rich(d, x0 + 34, my, lines, f, CREAM, line_h, size=size)

    # 마지막 장면: 세이프존 안쪽 작은 응원 배지 (하단 푸터 대체 아님, y<1180)
    if idx == total - 1:
        by = my + main_h + 26
        if by + 70 < y1:
            d.rounded_rectangle([x0, by, x0 + 486, by + 76], radius=38,
                                outline=GOLD, width=3)
            d.text((x0 + 34, by + 16), "저장해 두면 올해가 편해집니다",
                   font=font(FM, 36), fill=GOLD, stroke_width=2, stroke_fill=(0, 0, 0, 150))

    return mask_to_safe(soft_shadow(img, 12, 205))


def safe_violation(layer):
    """세이프존 밖 알파 픽셀 수 — 0이어야 한다."""
    a = np.array(layer.getchannel("A"))
    x0, y0, x1, y1 = SAFE
    mask = a > 8
    mask[y0:y1 + 1, x0:x1 + 1] = False
    return int(mask.sum()), layer.getbbox()


# ── 3D plate → scrim + loop cache ────────────────────────────────────────────
def make_scrim(path):
    """은은한 다크 비네팅 — 위/아래/오른쪽 UI 영역을 더 어둡게."""
    yy = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, W, dtype=np.float32)[None, :]

    dx = (xx - 0.46) / 0.62
    dy = (yy - 0.40) / 0.66
    r = np.sqrt(dx * dx + dy * dy)
    vig = 0.34 * np.clip((r - 0.42) / 0.80, 0, 1) ** 1.25
    top = 0.26 * np.clip((0.16 - yy) / 0.16, 0, 1) ** 1.2
    bottom = 0.34 * np.clip((yy - 0.60) / 0.40, 0, 1) ** 1.15
    right = 0.16 * np.clip((xx - 0.80) / 0.20, 0, 1) ** 1.2
    # 자막 밴드(y 0.16~0.62)만 살짝 더 — 3D 아트는 남기고 글자만 띄운다
    band = 0.11 * np.exp(-((yy - 0.38) / 0.21) ** 2)
    alpha = np.clip(0.30 + vig + top + bottom + right + band, 0, 0.9)

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[..., 0] = 5
    rgba[..., 1] = 6
    rgba[..., 2] = 10
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    Image.fromarray(rgba, "RGBA").save(path)


def ensure_loop(plate, cache):
    """6s plate → 앞/뒤를 붙인 12s 팔린드롬 루프 (이음새 없는 반복)."""
    src = ASSETS / plate
    if not src.exists():
        raise SystemExit("MISSING_PLATE: %s (run the videos command first)" % src)
    loop = cache / (src.stem + "_loop.mp4")
    if loop.exists() and loop.stat().st_mtime > src.stat().st_mtime:
        return loop
    cache.mkdir(parents=True, exist_ok=True)
    rev = cache / (src.stem + "_rev.mp4")
    subprocess.run([FF, "-y", "-i", str(src), "-vf", "reverse", "-an",
                    "-c:v", "libx264", "-crf", "16", "-preset", "veryfast",
                    "-pix_fmt", "yuv420p", str(rev)], check=True, capture_output=True)
    lst = cache / (src.stem + "_list.txt")
    lst.write_text("file '%s'\nfile '%s'\n" % (src.resolve(), rev.resolve()), encoding="utf-8")
    subprocess.run([FF, "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                    "-an", "-c:v", "libx264", "-crf", "16", "-preset", "veryfast",
                    "-pix_fmt", "yuv420p", str(loop)], check=True, capture_output=True)
    return loop


# ── render ───────────────────────────────────────────────────────────────────
async def tts(text, path, hook=False):
    rate, pitch = VOICE_HOOK if hook else VOICE_BODY
    await edge_tts.Communicate(text, VOICE, rate=rate, pitch=pitch).save(str(path))


def duration(path):
    r = subprocess.run([FF, "-i", str(path)], capture_output=True, text=True, errors="replace")
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 4.0


def make_clip(loop, scrim, layer_png, mp3, out, seconds, z0=1.0, zrate=0.0024):
    """3D 배경(루프 + 느린 줌) + 스크림 + 투명 자막 레이어 + 음성.

    z0/zrate are in global-timeline units so the zoom keeps moving straight
    through the scene cross-fades (no scale pop at the cut).
    """
    vf = (
        "[0:v]fps=30,scale=1080:1920:force_original_aspect_ratio=increase,"
        "crop=1080:1920,"
        "zoompan=z='min(%f+%f*on/30,1.24)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
        ":d=1:s=1080x1920:fps=30,"
        "eq=brightness=-0.05:saturation=1.06,setsar=1[bg];"
        "[bg][1:v]overlay=0:0:format=auto[sc];"
        # 자막은 0.18초 페이드 인/아웃 — 장면 크로스페이드에서 두 자막이 겹쳐 보이지 않게
        "[2:v]format=rgba,fade=t=in:st=0.24:d=0.14:alpha=1,"
        "fade=t=out:st=%.2f:d=0.12:alpha=1[txt];"
        "[sc][txt]overlay=0:0:format=auto,format=yuv420p[v];"
        "[3:a]aresample=48000,aformat=channel_layouts=stereo,apad[a]"
    ) % (z0, zrate, max(0.0, seconds - 0.36))
    cmd = [FF, "-y", "-stream_loop", "-1", "-i", str(loop),
           "-loop", "1", "-i", str(scrim),
           "-loop", "1", "-i", str(layer_png),
           "-i", str(mp3),
           "-filter_complex", vf, "-map", "[v]", "-map", "[a]",
           "-t", "%.2f" % seconds,
           "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
           "-r", "30", "-video_track_timescale", "30000", "-g", "60",
           "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
           "-movflags", "+faststart", str(out)]
    subprocess.run(cmd, check=True, capture_output=True)


def assemble(clips, durs, out):
    """장면 간 크로스페이드(video xfade + audio acrossfade). 실패 시 페이드 컷."""
    try:
        args = [FF, "-y"]
        for c in clips:
            args += ["-i", str(c)]
        fc, vprev, aprev = [], "0:v", "0:a"
        total = durs[0]
        for i in range(1, len(clips)):
            off = max(0.0, total - XFADE)
            fc.append("[%s][%d:v]xfade=transition=fade:duration=%.2f:offset=%.3f[v%d]"
                      % (vprev, i, XFADE, off, i))
            fc.append("[%s][%d:a]acrossfade=d=%.2f:c1=tri:c2=tri[a%d]"
                      % (aprev, i, XFADE, i))
            vprev, aprev = "v%d" % i, "a%d" % i
            total = off + durs[i]
        fc.append("[%s]format=yuv420p[vout]" % vprev)
        args += ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[%s]" % aprev,
                 "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p",
                 "-r", "30", "-c:a", "aac", "-b:a", "160k",
                 "-movflags", "+faststart", str(out)]
        subprocess.run(args, check=True, capture_output=True)
        return "xfade"
    except subprocess.CalledProcessError:
        # 폴백: 장면별 페이드 인/아웃 후 concat
        faded = []
        for i, c in enumerate(clips):
            f = c.with_name(c.stem + "_fade.mp4")
            subprocess.run([FF, "-y", "-i", str(c),
                            "-vf", "fade=t=in:st=0:d=0.25,fade=t=out:st=%.2f:d=0.25"
                                   % max(0, durs[i] - 0.25),
                            "-af", "afade=t=in:st=0:d=0.2,afade=t=out:st=%.2f:d=0.2"
                                   % max(0, durs[i] - 0.2),
                            "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p",
                            "-r", "30", "-c:a", "aac", "-b:a", "160k",
                            str(f)], check=True, capture_output=True)
            faded.append(f)
        lst = out.with_name(out.stem + "_list.txt")
        lst.write_text("".join("file '%s'\n" % f.resolve() for f in faded), encoding="utf-8")
        subprocess.run([FF, "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                        "-c", "copy", "-movflags", "+faststart", str(out)],
                       check=True, capture_output=True)
        return "fadecut"


def load(name, default):
    p = ROOT / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--index", type=int)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-state", action="store_true", help="테스트 빌드: state.json을 건드리지 않음")
    ap.add_argument("--out", default="", help="출력 폴더 또는 최종 .mp4 경로(기본 promo/out)")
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

    cat = category_of(topic)
    plate = PLATE[cat]
    today = dt.date.today().strftime("%Y%m%d")
    print(json.dumps({"index": idx, "slug": topic["slug"], "title": topic["title"],
                      "description": topic["desc"], "category": cat, "plate": plate,
                      "safe_zone": {"x": [SAFE[0], SAFE[2]], "y": [SAFE[1], SAFE[3]],
                                    "excluded": "y>=1240, y<=240, x>=900"},
                      "date": today}, ensure_ascii=False))
    if a.dry_run:
        return 0

    if a.out.lower().endswith(".mp4"):
        final = Path(a.out)
        out = final.parent
    else:
        out = Path(a.out) if a.out else ROOT / "out"
        final = out / f"{today}_{topic['slug']}.mp4"
    out.mkdir(parents=True, exist_ok=True)

    cache = ROOT / "out" / ".cache"
    cache.mkdir(parents=True, exist_ok=True)
    scrim = cache / "scrim.png"
    make_scrim(scrim)          # 값이 바뀔 수 있으니 매 실행마다 재생성(수십 ms)
    loop = ensure_loop(plate, cache)

    total = len(topic["scenes"])

    # 1) 대본 음성 먼저 — 전체 타임라인(장면 시작 시각)을 알아야 줌이 끊기지 않는다
    mp3s, secs = [], []
    for i, sc in enumerate(topic["scenes"]):
        mp3 = out / f"{today}_{i}.mp3"
        asyncio.run(tts(sc["say"], mp3, hook=(i == 0)))
        mp3s.append(mp3)
        secs.append(duration(mp3) + 0.5)

    starts, t = [], 0.0
    for i, d in enumerate(secs):
        starts.append(t)
        t += d - XFADE
    ZRATE = 0.0024            # 30fps · 초당 0.24% — 40초에 약 10% 천천히 밀어넣기

    clips, durs, violations = [], [], []
    for i, sc in enumerate(topic["scenes"]):
        hook = (i == 0)
        layer = (make_hook_layer(sc["top"], sc["bottom"], TAG[cat]) if hook
                 else make_body_layer(sc["top"], sc["bottom"], i, total, TAG[cat]))
        n, bbox = safe_violation(layer)
        violations.append({"scene": i, "outside_px": n, "bbox": bbox})
        png = out / f"{today}_layer{i}.png"
        layer.save(png)

        clip = out / f"{today}_{i}.mp4"
        make_clip(loop, scrim, png, mp3s[i], clip, secs[i],
                  z0=1.0 + ZRATE * starts[i], zrate=ZRATE)
        clips.append(clip)
        durs.append(duration(clip))

    mode = assemble(clips, durs, final)
    bad = sum(v["outside_px"] for v in violations)
    print(json.dumps({"assemble": mode, "scenes": len(clips),
                      "safe_zone_violations_px": bad,
                      "scene_check": violations}, ensure_ascii=False))

    if not a.no_state and a.out == "":
        state.setdefault("used", []).append(topic["slug"])
        state["last"] = {"date": today, "slug": topic["slug"], "file": str(final),
                         "category": cat, "plate": plate}
        (ROOT / "state.json").write_text(json.dumps(state, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
    print("BUILT", final, "%.1fs" % duration(final))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
