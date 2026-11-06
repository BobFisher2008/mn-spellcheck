#!/usr/bin/env python3
"""Generate the extension/add-in icons (assets/icons/*.png).

Design: a Cyrillic "Мн" on a dark-blue rounded square with a red wavy
underline (the universal spellcheck mark). Requires Pillow and Segoe UI Bold
(Windows) or any bold TTF passed as argv[1].
"""
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "icons"
FONT = sys.argv[1] if len(sys.argv) > 1 else r"C:\Windows\Fonts\segoeuib.ttf"
SIZES = [16, 32, 48, 64, 80, 128]


def render(size: int) -> Image.Image:
    s = 8  # supersample
    W = size * s
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, W - 1, W - 1], radius=W // 5, fill=(23, 63, 135, 255))
    font = ImageFont.truetype(FONT, int(W * 0.50))
    text = "Мн"
    bbox = d.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((W - tw) / 2 - bbox[0], W * 0.40 - th / 2 - bbox[1]), text, font=font, fill="white")
    # wavy underline
    y0, amp, periods = W * 0.76, W * 0.045, 3
    pts = [(x, y0 + amp * math.sin(2 * math.pi * periods * (x - W * 0.18) / (W * 0.64)))
           for x in range(int(W * 0.18), int(W * 0.82))]
    d.line(pts, fill=(255, 92, 82, 255), width=max(2, int(W * 0.07)), joint="curve")
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        render(size).save(OUT / f"icon{size}.png")
    # Windows icon for the installer (multi-resolution .ico)
    big = render(256)
    big.save(OUT / "app.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("wrote", ", ".join(f"icon{s}.png" for s in SIZES), "and app.ico to", OUT)


if __name__ == "__main__":
    main()
