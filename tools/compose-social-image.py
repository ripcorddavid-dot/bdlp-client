import json
import math
import os
import sys
from typing import List, Tuple

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps, ImageStat


def clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def load_font(size: int, bold: bool = False):
    candidates = [
        r"C:\Windows\Fonts\bahnschrift.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
    ]
    for candidate in candidates:
        if candidate and os.path.exists(candidate):
            return ImageFont.truetype(candidate, size=size)
    return ImageFont.load_default()


def text_width(draw: ImageDraw.ImageDraw, text: str, font) -> int:
    box = draw.textbbox((0, 0), text, font=font)
    return box[2] - box[0]


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font, max_width: int, max_lines: int) -> List[str]:
    words = " ".join(str(text or "").split()).split(" ")
    lines: List[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if text_width(draw, candidate, font) <= max_width:
            current = candidate
            continue
        if current:
            lines.append(current)
        current = word
        if len(lines) >= max_lines:
            break
    if current and len(lines) < max_lines:
        lines.append(current)
    if len(lines) > max_lines:
        lines = lines[:max_lines]
    if words and len(lines) == max_lines:
        original = " ".join(words)
        joined = " ".join(lines)
        if len(joined) < len(original):
            lines[-1] = lines[-1].rstrip(" .,;:-") + "..."
    return lines


def crop_to_aspect(image: Image.Image, target_w: int, target_h: int) -> Image.Image:
    image = ImageOps.exif_transpose(image).convert("RGB")
    src_w, src_h = image.size
    target_ratio = target_w / target_h
    src_ratio = src_w / src_h
    if src_ratio > target_ratio:
        new_w = int(src_h * target_ratio)
        left = (src_w - new_w) // 2
        image = image.crop((left, 0, left + new_w, src_h))
    elif src_ratio < target_ratio:
        new_h = int(src_w / target_ratio)
        top = (src_h - new_h) // 2
        image = image.crop((0, top, src_w, top + new_h))
    return image.resize((target_w, target_h), Image.Resampling.LANCZOS)


def target_size(channel: str) -> Tuple[int, int]:
    if channel == "blog":
        return (1600, 900)
    if channel == "newsletter":
        return (1400, 788)
    if channel == "x":
        return (1600, 900)
    if channel == "linkedin":
        return (1200, 1200)
    if channel == "threads":
        return (1080, 1350)
    return (1200, 1200)


def technical_qc(image: Image.Image):
    gray = ImageOps.grayscale(image.resize((320, 320), Image.Resampling.BILINEAR))
    stat = ImageStat.Stat(gray)
    brightness = stat.mean[0]
    contrast = stat.stddev[0]
    edges = gray.filter(ImageFilter.FIND_EDGES)
    edge_stat = ImageStat.Stat(edges)
    edge_density = edge_stat.mean[0]
    sharp = ImageEnhance.Sharpness(gray).enhance(2.0)
    blur_proxy = ImageStat.Stat(ImageChops.difference(gray, sharp)).mean[0]
    issues = []
    if min(image.size) < 700:
        issues.append("low resolution")
    if brightness < 32:
        issues.append("too dark")
    if brightness > 224:
        issues.append("too bright")
    if contrast < 22:
        issues.append("low contrast")
    if edge_density < 3.2:
        issues.append("too soft or blank")
    if edge_density > 42:
        issues.append("too busy")
    score = 100 - len(issues) * 18
    return {
        "passed": len(issues) == 0,
        "score": max(0, score),
        "issues": issues,
        "brightness": round(brightness, 2),
        "contrast": round(contrast, 2),
        "edge_density": round(edge_density, 2),
        "blur_proxy": round(blur_proxy, 2),
    }


def load_logo(path: str):
    clean_path = str(path or "").strip()
    if not clean_path or not os.path.exists(clean_path):
        return None
    try:
        logo = Image.open(clean_path)
        logo = ImageOps.exif_transpose(logo).convert("RGBA")
        if logo.width < 8 or logo.height < 8:
            return None
        return logo
    except Exception:
        return None


def fit_logo(logo: Image.Image, max_w: int, max_h: int) -> Image.Image:
    scale = min(max_w / logo.width, max_h / logo.height, 1.0)
    next_w = max(1, int(logo.width * scale))
    next_h = max(1, int(logo.height * scale))
    return logo.resize((next_w, next_h), Image.Resampling.LANCZOS)


def draw_logo_badge(image: Image.Image, payload: dict, panel_box=None) -> Image.Image:
    logo = load_logo(str(payload.get("logo_path") or ""))
    if logo is None:
        return image
    if image.mode != "RGBA":
        image = image.convert("RGBA")

    draw = ImageDraw.Draw(image, "RGBA")
    w, h = image.size
    margin = int(min(w, h) * 0.045)
    logo = fit_logo(logo, int(w * 0.16), int(h * 0.085))
    pad_x = max(16, int(logo.width * 0.28))
    pad_y = max(12, int(logo.height * 0.24))
    badge_w = logo.width + pad_x * 2
    badge_h = logo.height + pad_y * 2

    x = w - margin - badge_w
    y = margin
    if panel_box:
        px1, py1, px2, py2 = panel_box
        overlaps_panel = not (x + badge_w < px1 or x > px2 or y + badge_h < py1 or y > py2)
        if overlaps_panel:
            y = h - margin - badge_h

    radius = max(14, badge_h // 3)
    shadow = max(6, int(min(w, h) * 0.01))
    draw.rounded_rectangle(
        (x + shadow, y + shadow, x + badge_w + shadow, y + badge_h + shadow),
        radius=radius,
        fill=(0, 0, 0, 58),
    )
    draw.rounded_rectangle(
        (x, y, x + badge_w, y + badge_h),
        radius=radius,
        fill=(255, 255, 255, 226),
        outline=(255, 255, 255, 190),
        width=2,
    )
    image.alpha_composite(logo, (x + pad_x, y + pad_y))
    return image


def draw_overlay(image: Image.Image, payload: dict) -> Image.Image:
    channel = str(payload.get("channel") or "").lower()
    brand = str(payload.get("brand") or "").strip()
    title = str(payload.get("title") or "").strip()
    subtitle = str(payload.get("subtitle") or "").strip()
    if not title and not brand:
        return image

    draw = ImageDraw.Draw(image, "RGBA")
    w, h = image.size
    margin = int(min(w, h) * 0.06)
    panel_w = int(w * (0.58 if channel in ("blog", "newsletter", "x") else 0.76))
    panel_w = min(panel_w, w - margin * 2)
    title_size = clamp(int(w * (0.044 if channel in ("blog", "newsletter", "x") else 0.056)), 38, 76)
    sub_size = clamp(int(title_size * 0.38), 18, 30)
    brand_size = clamp(int(title_size * 0.30), 16, 24)
    title_font = load_font(title_size, bold=True)
    sub_font = load_font(sub_size, bold=False)
    brand_font = load_font(brand_size, bold=True)
    max_title_lines = 3 if channel in ("blog", "newsletter") else 2
    title_lines = wrap_text(draw, title, title_font, panel_w - margin, max_title_lines)
    sub_lines = wrap_text(draw, subtitle, sub_font, panel_w - margin, 2) if subtitle else []
    line_gap = int(title_size * 0.18)
    brand_h = brand_size + 10 if brand else 0
    title_h = len(title_lines) * title_size + max(0, len(title_lines) - 1) * line_gap
    sub_h = len(sub_lines) * int(sub_size * 1.25)
    panel_h = margin + brand_h + title_h + (int(sub_size * 0.65) if sub_lines else 0) + sub_h + margin
    x = margin
    y = h - panel_h - margin
    if channel in ("blog", "newsletter", "x"):
        y = margin

    shadow = 18
    draw.rounded_rectangle(
        (x + shadow, y + shadow, x + panel_w + shadow, y + panel_h + shadow),
        radius=24,
        fill=(0, 0, 0, 68),
    )
    draw.rounded_rectangle((x, y, x + panel_w, y + panel_h), radius=24, fill=(246, 250, 247, 232))
    draw.rounded_rectangle((x, y, x + panel_w, y + panel_h), radius=24, outline=(22, 154, 85, 160), width=3)

    cursor = y + int(margin * 0.55)
    if brand:
        draw.text((x + int(margin * 0.5), cursor), brand.upper(), font=brand_font, fill=(23, 154, 85, 255))
        cursor += brand_h
    for line in title_lines:
        draw.text((x + int(margin * 0.5), cursor), line, font=title_font, fill=(17, 32, 38, 255))
        cursor += title_size + line_gap
    if sub_lines:
        cursor += int(sub_size * 0.3)
        for line in sub_lines:
            draw.text((x + int(margin * 0.5), cursor), line, font=sub_font, fill=(42, 66, 75, 255))
            cursor += int(sub_size * 1.25)
    return draw_logo_badge(image, payload, (x, y, x + panel_w, y + panel_h))


def main():
    payload = json.loads(sys.stdin.read() or "{}")
    source = payload["source_path"]
    output = payload["output_path"]
    channel = str(payload.get("channel") or "")
    image = Image.open(source)
    raw_qc = technical_qc(image)
    target_w, target_h = target_size(channel)
    base = crop_to_aspect(image, target_w, target_h)
    base = ImageEnhance.Color(base).enhance(0.94)
    base = ImageEnhance.Contrast(base).enhance(1.04)
    if payload.get("overlay", True):
        base = draw_overlay(base, payload)
    else:
        base = draw_logo_badge(base, payload)
    base.save(output, format="PNG", optimize=True)
    final_qc = technical_qc(base)
    print(json.dumps({"ok": True, "raw_qc": raw_qc, "final_qc": final_qc, "width": target_w, "height": target_h}))


if __name__ == "__main__":
    main()
