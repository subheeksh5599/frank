"""Relabel the approver portraits and the rules-section app icon for Frank.

Approvers: the window title ("Keyboard"/"Wallet"), the caption under the first bust
and the yellow button keep their shapes and colours; only the words change.
App icon: the two lines of curved text around the crescent are inpainted away and
redrawn on the same arcs. Run from web/:
    python3 scripts/assets/relabel.py <original-assets-dir> <PPNeueMontreal-400.otf>
"""
import math
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

NAVY = (0, 4, 130)
YELLOW = (253, 222, 3)


def text_center(draw, box, text, font, fill):
    x0, y0, x1, y1 = box
    draw.text(((x0 + x1) / 2, (y0 + y1) / 2), text, font=font, fill=fill, anchor="mm")


def title_bar(img, bar, text, font):
    """Repaint the title text area of a navy window bar, then write `text` left-aligned like the original."""
    x0, y0, x1, y1 = bar
    d = ImageDraw.Draw(img)
    d.rectangle((x0 + 2, y0 + 2, x1, y1 - 2), fill=NAVY + (255,))
    d.text((x0 + 10, (y0 + y1) / 2 + 1), text, font=font, fill=(255, 255, 255, 255), anchor="lm")


def inpaint(img, box, pad=6):
    rgba = np.array(img)
    rgb = cv2.cvtColor(rgba[..., :3], cv2.COLOR_RGB2BGR)
    x0, y0, x1, y1 = box
    region = rgb[y0 - pad : y1 + pad, x0 - pad : x1 + pad]
    dark = (region.sum(axis=2) < 330).astype(np.uint8) * 255
    mask = np.zeros(rgb.shape[:2], np.uint8)
    mask[y0 - pad : y1 + pad, x0 - pad : x1 + pad] = cv2.dilate(dark, np.ones((5, 5), np.uint8))
    healed = cv2.inpaint(rgb, mask, 9, cv2.INPAINT_TELEA)
    rgba[..., :3] = cv2.cvtColor(healed, cv2.COLOR_BGR2RGB)
    return Image.fromarray(rgba)


def approvers(src: Path, dst: Path, font_path: str):
    bar_font = ImageFont.truetype(font_path, 21)
    caption = ImageFont.truetype(font_path, 44)
    button = ImageFont.truetype(font_path, 44)

    holder = Image.open(src / "holder-vibe.avif").convert("RGBA")
    title_bar(holder, (248, 378, 438, 408), "Epoch key", bar_font)
    holder = inpaint(holder, (243, 830, 463, 872))
    ImageDraw.Draw(holder).text((243, 851), "until expiry", font=caption, fill=(26, 26, 26, 255), anchor="lm")
    holder.save(dst / "holder-vibe.avif", quality=90)

    guardian = Image.open(src / "guardian-vibe.avif").convert("RGBA")
    title_bar(guardian, (262, 460, 482, 490), "Long-term key", bar_font)
    d = ImageDraw.Draw(guardian)
    d.rounded_rectangle((250, 805, 530, 870), radius=30, fill=YELLOW + (255,))
    text_center(d, (221, 797, 560, 877), "Bind", button, (20, 20, 20, 255))
    guardian.save(dst / "guardian-vibe.avif", quality=90)


def arc_text(img, text, font, center, radius, start_deg, tracking):
    """Draws `text` on a circle with letter tops toward the centre, reading counter-clockwise
    from `start_deg` (degrees, 0 = east, y down), like the original lettering."""
    cx, cy = center
    angle = start_deg
    for ch in text:
        w = font.getlength(ch)
        angle -= math.degrees((w / 2) / radius)
        tile = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
        ImageDraw.Draw(tile).text((32, 32), ch, font=font, fill=(255, 255, 255, 235), anchor="mm")
        tile = tile.rotate(90 - angle, resample=Image.BICUBIC)
        x = cx + radius * math.cos(math.radians(angle))
        y = cy + radius * math.sin(math.radians(angle))
        img.alpha_composite(tile, (int(round(x - 32)), int(round(y - 32))))
        angle -= math.degrees((w / 2 + tracking) / radius)


def app_icon(src: Path, dst: Path, font_path: str):
    icon = Image.open(src / "app.avif").convert("RGBA")
    rgba = np.array(icon)
    rgb = cv2.cvtColor(rgba[..., :3], cv2.COLOR_RGB2BGR)
    # The lettering runs on a ring around the icon centre, left of and below the crescent.
    h, w = rgb.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    r = np.hypot(xx - 400, yy - 400)
    ang = (np.degrees(np.arctan2(yy - 400, xx - 400)) + 360) % 360
    ring = (r > 126) & (r < 160) & (ang > 80) & (ang < 207)
    bright = (rgba[..., :3].min(axis=2) > 115) & (rgba[..., 3] > 200)
    mask = ((ring & bright) * 255).astype(np.uint8)
    mask = cv2.dilate(mask, np.ones((5, 5), np.uint8))
    healed = cv2.inpaint(rgb, mask, 7, cv2.INPAINT_TELEA)
    rgba[..., :3] = cv2.cvtColor(healed, cv2.COLOR_BGR2RGB)
    icon = Image.fromarray(rgba)
    font = ImageFont.truetype(font_path, 16)
    arc_text(icon, "FRANK", font, (400, 400), 143, 199, 9)
    arc_text(icon, "SEALED RECEIPTS", font, (400, 400), 143, 159, 5)
    icon.save(dst / "app.avif", quality=90)


if __name__ == "__main__":
    src = Path(sys.argv[1])
    font = sys.argv[2]
    approvers(src / "approvers", Path("public/assets/approvers"), font)
    app_icon(src / "rules", Path("public/assets/rules"), font)
    print("relabelled approvers and app icon")
