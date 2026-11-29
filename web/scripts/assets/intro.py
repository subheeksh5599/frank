"""Re-sculpts the intro artwork: the crescent on its pedestal becomes Frank's seal on the same
pedestal, in the same stone texture and dither, and the little window's title reads "Frank".

    python3 scripts/assets/intro.py <original assets dir> <web/public>
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

src, public = Path(sys.argv[1]), Path(sys.argv[2])
SS = 8
STEM_TOP = 246  # first row of the pedestal's stem in the 376x464 artwork
STEM_CX = 138  # its centre line (columns 125..151)


def seal_mask(w, h, cx, cy, r, scallops=14, depth=0.075):
    big = Image.new("L", (w * SS, h * SS), 0)
    d = ImageDraw.Draw(big)
    pts = []
    for i in range(720):
        t = 2 * math.pi * i / 720
        rr = r * (1 - depth / 2 + depth / 2 * math.cos(scallops * t))
        pts.append(((cx + rr * math.cos(t)) * SS, (cy + rr * math.sin(t)) * SS))
    d.polygon(pts, fill=255)
    for rr, fill in ((0.74 * r, 0), (0.62 * r, 255)):
        d.ellipse([(cx - rr) * SS, (cy - rr) * SS, (cx + rr) * SS, (cy + rr) * SS], fill=fill)
    return np.asarray(big.resize((w, h), Image.LANCZOS)).astype(float) / 255


def resculpt(path_in, path_out, rng):
    from PIL import ImageFilter

    im = Image.open(path_in).convert("RGBA")
    rgba = np.asarray(im).astype(float)
    a, alpha = rgba[..., :3], rgba[..., 3]
    h, w, _ = a.shape
    bg_cols = a[:, :16]  # the left strip is pure backdrop in every variant
    bg_row = np.median(bg_cols, axis=1)
    obj = np.abs(a - bg_row[:, None, :]).sum(2) > 40
    yy, xx = np.mgrid[0:h, 0:w]
    crescent = obj & (yy < STEM_TOP)
    # grow the mask a little so anti-aliased edges go too
    grown = np.asarray(Image.fromarray((crescent * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
    grown &= yy < STEM_TOP
    # faint edge pixels of the crescent's tip just below the cut, beside the stem
    loose = np.abs(a - bg_row[:, None, :]).sum(2) > 12
    grown |= loose & (yy >= STEM_TOP) & (yy < STEM_TOP + 8) & ((xx < 121) | (xx > 155))
    out = np.where(grown[..., None], bg_cols[yy, xx % 16], a)

    # stone: the crescent's own grain with its large-scale shading taken out, laid down in
    # random 12 px blocks, then lit again for the new shape
    patch = a[64:152, 66:116]
    low = np.asarray(Image.fromarray(patch.astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float)
    grain = patch - low
    base = patch.reshape(-1, 3).mean(0)
    B = 12
    tex = np.zeros_like(a)
    ph, pw, _ = grain.shape
    for by in range(0, h, B):
        for bx in range(0, w, B):
            oy, ox = rng.integers(0, ph - B), rng.integers(0, pw - B)
            blk = grain[oy : oy + B, ox : ox + B]
            tex[by : by + B, bx : bx + B] = blk[: min(B, h - by), : min(B, w - bx)]
    cx, r = STEM_CX, 96
    cy = STEM_TOP + 6 - r
    m = seal_mask(w, h, cx, cy, r)
    d = np.hypot(xx - cx, yy - cy) / r
    shade = 1.04 - 0.16 * np.clip(((xx - cx) + (yy - cy)) / (2 * r), -1, 1) - 0.12 * np.clip(d - 0.82, 0, 1) / 0.18
    stone = np.clip(base * shade[..., None] + tex, 0, 255)
    out = out * (1 - m[..., None]) + stone * m[..., None]
    a_out = np.where(m > 0, np.maximum(alpha, m * 255), alpha)
    Image.fromarray(np.dstack([out, a_out]).astype(np.uint8)).save(path_out, quality=92)
    print(path_out.name, "seal at", (cx, cy), "r", r)


for name in ["logo"] + [f"logo-dithered-{t}" for t in ("morning", "midday", "afternoon", "night")]:
    resculpt(src / f"intro/{name}.avif", public / f"assets/intro/{name}.avif", np.random.default_rng(7))

# the window title
ui = Image.open(src / "intro/dither-ui.avif").convert("RGBA")
u = np.asarray(ui).copy()
u[13:41, 15:88] = u[10, 15:88]  # the title bar is a horizontal gradient, constant down each column
ui = Image.fromarray(u)
font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 25)
ImageDraw.Draw(ui).text((19, 33), "Frank", font=font, fill=(255, 255, 255, 255), anchor="ls")
ui.save(public / "assets/intro/dither-ui.avif", quality=95)
print("dither-ui retitled")
