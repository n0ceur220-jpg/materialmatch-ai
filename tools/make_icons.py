"""
Draws the site logo (Bricky's head on a yellow square) and saves the icons:

  static/icons/favicon.svg           browser tab icon + logo on the page
  static/icons/favicon.ico           older browsers (/favicon.ico), 16 + 32 px inside
  static/icons/apple-touch-icon.png  phone home-screen icon, 180 px
  static/icons/icon-192.png, icon-512.png   app icons (manifest.webmanifest)
  static/icons/maskable-512.png             Android app icon: full square, the cat shrunk into
                                            the middle so any mask shape (circle, squircle) keeps it whole

Run:  .venv\\Scripts\\python tools\\make_icons.py
Plain Python (no extra packages): the shapes are simple, so it draws them itself.
To change the logo, edit SHAPES below and run it again.
"""

import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "static" / "icons"

YELLOW = "#f5c518"
DARK = "#141416"

# Drawn in a 64 x 64 box, in this order (later shapes cover earlier ones).
SHAPES = [
    ("rect", {"r": 14}, YELLOW),                                     # background
    ("tri", [(13, 31), (15.5, 10), (29, 21)], DARK),                 # left ear
    ("tri", [(51, 31), (48.5, 10), (35, 21)], DARK),                 # right ear
    ("ellipse", (32, 36.5, 20.5, 16.5), DARK),                       # head
    ("ellipse", (24.5, 35.5, 3.2, 4.3), YELLOW),                     # eyes
    ("ellipse", (39.5, 35.5, 3.2, 4.3), YELLOW),
    ("ellipse", (24.5, 35.8, 1.1, 3.3), DARK),                       # pupils
    ("ellipse", (39.5, 35.8, 1.1, 3.3), DARK),
    ("tri", [(29.6, 43), (34.4, 43), (32, 45.8)], YELLOW),           # nose
]


def rgb(hex_colour):
    return tuple(int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))


def svg(full_bleed=False):
    parts = []
    for kind, geo, colour in SHAPES:
        if kind == "rect":
            r = 0 if full_bleed else geo["r"]
            parts.append(f'<rect width="64" height="64" rx="{r}" fill="{colour}"/>')
        elif kind == "tri":
            pts = " ".join(f"{x:g},{y:g}" for x, y in geo)
            parts.append(f'<polygon points="{pts}" fill="{colour}"/>')
        else:
            cx, cy, rx, ry = geo
            parts.append(f'<ellipse cx="{cx:g}" cy="{cy:g}" rx="{rx:g}" ry="{ry:g}" fill="{colour}"/>')
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + "".join(parts) + "</svg>\n"


def inside(kind, geo, x, y, full_bleed):
    if kind == "rect":
        if not (0 <= x <= 64 and 0 <= y <= 64):
            return False
        r = 0 if full_bleed else geo["r"]
        cx = min(max(x, r), 64 - r)
        cy = min(max(y, r), 64 - r)
        return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    if kind == "ellipse":
        cx, cy, rx, ry = geo
        return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1
    (x1, y1), (x2, y2), (x3, y3) = geo
    d1 = (x - x2) * (y1 - y2) - (x1 - x2) * (y - y2)
    d2 = (x - x3) * (y2 - y3) - (x2 - x3) * (y - y3)
    d3 = (x - x1) * (y3 - y1) - (x3 - x1) * (y - y1)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def render(size, full_bleed=False, samples=4, zoom=1.0):
    """RGBA pixel rows, smoothed edges (several samples per pixel).
    zoom < 1 shrinks the cat (not the background) around the middle."""
    shapes = [(k, g, rgb(c)) for k, g, c in SHAPES]
    scale = 64 / size
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0
            for sy in range(samples):
                for sx in range(samples):
                    x = (px + (sx + 0.5) / samples) * scale
                    y = (py + (sy + 0.5) / samples) * scale
                    colour = None
                    for kind, geo, c in shapes:
                        if kind == "rect":
                            hit = inside(kind, geo, x, y, full_bleed)
                        else:
                            hit = inside(kind, geo, 32 + (x - 32) / zoom, 32 + (y - 32) / zoom, full_bleed)
                        if hit:
                            colour = c
                    if colour:
                        r += colour[0]
                        g += colour[1]
                        b += colour[2]
                        a += 1
            n = samples * samples
            if a:
                row += bytes((round(r / a), round(g / a), round(b / a), round(255 * a / n)))
            else:
                row += bytes(4)
        rows.append(bytes(row))
    return rows


def png(size, rows):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + row for row in rows)
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))


def ico(images):
    """An .ico file holding PNG images (supported by every current browser)."""
    head = struct.pack("<HHH", 0, 1, len(images))
    offset = 6 + 16 * len(images)
    entries, data = b"", b""
    for size, image in images:
        entries += struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(image), offset + len(data))
        data += image
    return head + entries + data


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "favicon.svg").write_text(svg(), encoding="utf-8")
    small = [(s, png(s, render(s, samples=8))) for s in (16, 32)]
    (OUT / "favicon.ico").write_bytes(ico(small))
    # iOS rounds the corners itself, so the home-screen icon is a full square
    (OUT / "apple-touch-icon.png").write_bytes(png(180, render(180, full_bleed=True, samples=4)))
    for size in (192, 512):
        (OUT / f"icon-{size}.png").write_bytes(png(size, render(size, samples=3)))
    (OUT / "maskable-512.png").write_bytes(png(512, render(512, full_bleed=True, samples=3, zoom=0.72)))
    for name in ("favicon.svg", "favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "maskable-512.png"):
        print(f"{name}: {(OUT / name).stat().st_size} bytes")


if __name__ == "__main__":
    main()
