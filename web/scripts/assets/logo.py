"""Frank's mark: a franking seal (a scalloped disc with a ring cut out), drawn in the style of
the original header badges. Each badge keeps its source's size, placement, colour gradient and
soft drop glow; only the shape changes. Also writes the favicons and the pixel 404 icon.

    python3 scripts/assets/logo.py <original assets dir> <web/public>
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

src, public = Path(sys.argv[1]), Path(sys.argv[2])
SS = 8  # supersampling


def seal_points(cx, cy, r, scallops=14, depth=0.075, n=720):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        rr = r * (1 - depth / 2 + depth / 2 * math.cos(scallops * t))
        pts.append((cx + rr * math.cos(t), cy + rr * math.sin(t)))
    return pts


def seal_mask(size, cx, cy, r):
    """Antialiased mask: scalloped disc, minus a ring at 0.62r..0.74r."""
    big = Image.new("L", (size[0] * SS, size[1] * SS), 0)
    d = ImageDraw.Draw(big)
    d.polygon([(x * SS, y * SS) for x, y in seal_points(cx, cy, r)], fill=255)
    for rr, fill in ((0.74 * r, 0), (0.62 * r, 255)):
        d.ellipse([(cx - rr) * SS, (cy - rr) * SS, (cx + rr) * SS, (cy + rr) * SS], fill=fill)
    return big.resize(size, Image.LANCZOS)


def badge(orig: Image.Image) -> Image.Image:
    a = np.asarray(orig.convert("RGBA")).astype(float)
    core = a[..., 3] > 200
    ys, xs = np.nonzero(core)
    # colour: fit rgb = c0 + c1*x + c2*y over the original's solid pixels
    A = np.c_[np.ones(len(xs)), xs, ys]
    coef = np.linalg.lstsq(A, a[ys, xs, :3], rcond=None)[0]
    h, w = core.shape
    gy, gx = np.mgrid[0:h, 0:w]
    rgb = np.clip(coef[0] + coef[1] * gx[..., None] + coef[2] * gy[..., None], 0, 255)
    # place the seal over the crescent's bounding box
    cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    r = min(xs.max() - xs.min(), ys.max() - ys.min()) / 2
    m = np.asarray(seal_mask((w, h), cx, cy, r)).astype(float) / 255
    # glow: the original halo is a soft shadow below the shape; match its reach and strength
    halo_src = (a[..., 3] > 0) & ~core
    glow_peak = np.percentile(a[..., 3][halo_src], 95) / 255 if halo_src.any() else 0.25
    shadow = Image.fromarray((m * 255).astype(np.uint8)).transform((w, h), Image.AFFINE, (1, 0, 0, 0, 1, -6)).filter(ImageFilter.GaussianBlur(5))
    g = np.asarray(shadow).astype(float) / 255
    g = g / max(g.max(), 1e-6) * glow_peak
    alpha = np.maximum(m, g * (1 - m))
    out = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


for theme in ("morning", "midday", "afternoon", "night"):
    o = Image.open(src / f"header/{theme}-logo.avif")
    badge(o).save(public / f"assets/header/{theme}-logo.avif", quality=90)
    print("header", theme, o.size)

# 404: pixel art, white, same footprint as the original
o = np.asarray(Image.open(src / "404/icon.avif").convert("RGBA"))
ys, xs = np.nonzero(o[..., 3] > 200)
box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
cells = 22
px = seal_mask((cells, cells), cells / 2, cells / 2, cells / 2 - 0.5).point(lambda v: 255 if v > 110 else 0)
side = min(box[2] - box[0], box[3] - box[1])
px = px.resize((side, side), Image.NEAREST)
icon = Image.new("RGBA", (o.shape[1], o.shape[0]), (0, 0, 0, 0))
icon.paste(Image.new("RGBA", px.size, (255, 255, 255, 255)), (box[0], box[1]), px)
icon.save(public / "assets/404/icon.avif", quality=95)
print("404", icon.size)

# favicons: black on light, white on dark (the SVG switches by colour scheme)
pts = seal_points(500, 500, 430)
outer = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
ring = lambda rr: f"M{500 - rr:.1f} 500a{rr:.1f} {rr:.1f} 0 1 0 {2 * rr:.1f} 0a{rr:.1f} {rr:.1f} 0 1 0 {-2 * rr:.1f} 0Z"
svg = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">'
    "<style>#m{fill:#000}@media (prefers-color-scheme: dark){#m{fill:#fff}}</style>"
    f'<path id="m" fill-rule="evenodd" d="{outer} {ring(0.74 * 430)} {ring(0.62 * 430)}"/></svg>'
)
(public / "favicon.svg").write_text(svg)


def flat(size, fg, bg):
    m = seal_mask((size, size), size / 2, size / 2, size * 0.43)
    im = Image.new("RGBA", (size, size), bg)
    im.paste(Image.new("RGBA", (size, size), fg), (0, 0), m)
    return im


flat(96, (0, 0, 0, 255), (0, 0, 0, 0)).save(public / "favicon-96x96.png")
flat(180, (255, 255, 255, 255), (0, 0, 0, 255)).save(public / "apple-touch-icon.png")
for s in (192, 512):
    # maskable: keep the mark inside the safe zone
    m = seal_mask((s, s), s / 2, s / 2, s * 0.32)
    im = Image.new("RGBA", (s, s), (0, 0, 0, 255))
    im.paste(Image.new("RGBA", (s, s), (255, 255, 255, 255)), (0, 0), m)
    im.save(public / f"web-app-manifest-{s}x{s}.png")
flat(48, (0, 0, 0, 255), (0, 0, 0, 0)).save(public / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
print("favicons written")
