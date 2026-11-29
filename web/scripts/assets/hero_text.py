"""Re-letter the hero title images for Frank.

The hero draws its title from four transparent images per time-of-day theme
(public/assets/hero/<theme>/text/<line>.avif). This keeps each original's size,
position, letter height, opacity and vertical colour gradient, and swaps only
the words. Run from web/: python3 scripts/assets/hero_text.py <original-assets-dir>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONT = Path(__file__).with_name("EBGaramond-Regular.otf")
THEMES = ["morning", "midday", "afternoon", "night"]
# line: (word in the original, new word, horizontal alignment)
LINES = {
    1: ("The", "The", "left"),
    2: ("Lunar", "Frank", "left"),
    3: ("Keyboard", "Protocol", "right"),
    4: ("Safe AI keyboard for NEAR", "Proof for sealed messages on QoreChain", "center"),
}


def ink_box(alpha: np.ndarray, threshold: int = 20):
    ys, xs = np.where(alpha > threshold)
    return xs.min(), ys.min(), xs.max(), ys.max()


def render(word: str, size: int, canvas: tuple[int, int], baseline: int, x: int, align: str) -> np.ndarray:
    font = ImageFont.truetype(str(FONT), size)
    img = Image.new("L", canvas, 0)
    anchor = {"left": "ls", "right": "rs", "center": "ms"}[align]
    ImageDraw.Draw(img).text((x, baseline), word, font=font, fill=255, anchor=anchor)
    return np.array(img)


def fit_size(word: str, target_height: int) -> int:
    lo, hi = 10, 1200
    while lo < hi:
        mid = (lo + hi + 1) // 2
        font = ImageFont.truetype(str(FONT), mid)
        l, t, r, b = font.getbbox(word, anchor="ls")
        if b - t <= target_height:
            lo = mid
        else:
            hi = mid - 1
    return lo


def main(src: Path, dst: Path) -> None:
    for theme in THEMES:
        for line, (old, new, align) in LINES.items():
            orig = np.array(Image.open(src / theme / "text" / f"{line}.avif").convert("RGBA")).astype(np.float64)
            h, w = orig.shape[:2]
            alpha = orig[..., 3]
            x0, y0, x1, y1 = ink_box(alpha)
            size = fit_size(old, y1 - y0)
            font = ImageFont.truetype(str(FONT), size)
            _, top, _, _ = font.getbbox(old, anchor="ls")
            baseline = y0 - top
            x = {"left": x0, "right": x1, "center": (x0 + x1) // 2}[align]
            mask = render(new, size, (w, h), baseline, x, align) / 255.0

            # Per-row colour of the original's solid pixels, filled outward for rows the new word reaches.
            solid = alpha > 150
            rows = np.full((h, 3), np.nan)
            for y in range(h):
                if solid[y].any():
                    rows[y] = orig[y][solid[y]][:, :3].mean(axis=0)
            known = np.where(~np.isnan(rows[:, 0]))[0]
            for c in range(3):
                rows[:, c] = np.interp(np.arange(h), known, rows[known, c])
            peak = np.percentile(alpha[alpha > 20], 95) / 255.0

            out = np.zeros((h, w, 4))
            out[..., :3] = rows[:, None, :]
            out[..., 3] = mask * peak * 255
            target = dst / theme / "text" / f"{line}.avif"
            Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBA").save(target, quality=90)
            print(f"{theme} {line}: {old!r} -> {new!r} size {size}")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path("public/assets/hero"))
