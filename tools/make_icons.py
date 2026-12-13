"""
Draws the site logo (a red brick cube, as in the new design) and saves the icons:

  static/icons/favicon.svg           browser tab icon + logo on the page (no background)
  static/icons/favicon.ico           older browsers (/favicon.ico), 16 + 32 px inside
  static/icons/apple-touch-icon.png  phone home-screen icon, 180 px
  static/icons/icon-192.png, icon-512.png   app icons (manifest.webmanifest)
  static/icons/maskable-512.png             Android app icon: full square, the cube shrunk into
                                            the middle so any mask shape (circle, squircle) keeps it whole

Bricky's own head (static/icons/bricky.svg) is drawn by hand and not made here.

Run:  .venv\\Scripts\\python tools\\make_icons.py
Plain Python (no extra packages): the shapes are simple, so it draws them itself.
To change the logo, edit SHAPES below and run it again.
"""

import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "static" / "icons"

DARK = "#111113"      # background of the app icons
TOP = "#ff4b52"       # the three faces of the cube, lit from above
LEFT = "#e5262d"
RIGHT = "#a3141b"
JOINT = "#ffffff"     # brick joints

# Drawn in a 64 x 64 box, in this order (later shapes cover earlier ones).
# The cube: top (32,6) - corners at x 8 / 56 - bottom (32,58); joints split it into bricks.
SHAPES = [
    ("rect", {"r": 14}, DARK),                                        # background (app icons only)
    ("poly", [(32, 6), (56, 19), (32, 32), (8, 19)], TOP),
    ("poly", [(8, 19), (32, 32), (32, 58), (8, 45)], LEFT),
    ("poly", [(32, 32), (56, 19), (56, 45), (32, 58)], RIGHT),
    ("line", [(20, 12.5), (44, 25.5)], JOINT),                        # top: two bricks
    ("line", [(8, 32), (32, 45)], JOINT),                             # left face: two courses
    ("line", [(20, 25.5), (20, 38.5)], JOINT),
    ("line", [(14, 35.25), (14, 48.25)], JOINT),
    ("line", [(26, 41.75), (26, 54.75)], JOINT),
    ("line", [(32, 45), (56, 32)], JOINT),                            # right face: two courses
    ("line", [(44, 25.5), (44, 38.5)], JOINT),
    ("line", [(38, 41.75), (38, 54.75)], JOINT),
    ("line", [(50, 35.25), (50, 48.25)], JOINT),
]
LINE_WIDTH = 1.9


def rgb(hex_colour):
    return tuple(int(hex_colour[i:i + 2], 16) for i in (1, 3, 5))


def svg(background=True, full_bleed=False):
    parts = []
    for kind, geo, colour in SHAPES:
        if kind == "rect":
            if background:
                r = 0 if full_bleed else geo["r"]
                parts.append(f'<rect width="64" height="64" rx="{r}" fill="{colour}"/>')
        elif kind == "poly":
            pts = " ".join(f"{x:g},{y:g}" for x, y in geo)
            parts.append(f'<polygon points="{pts}" fill="{colour}"/>')
        else:
            (x1, y1), (x2, y2) = geo
            parts.append(f'<line x1="{x1:g}" y1="{y1:g}" x2="{x2:g}" y2="{y2:g}" stroke="{colour}" '
                         f'stroke-width="{LINE_WIDTH}" stroke-linecap="round"/>')
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + "".join(parts) + "</svg>\n"


def line_poly(geo):
    """A line of LINE_WIDTH as a thin quad (for the pixel renderer)."""
    (x1, y1), (x2, y2) = geo
    length = math.hypot(x2 - x1, y2 - y1) or 1
    nx, ny = -(y2 - y1) / length * LINE_WIDTH / 2, (x2 - x1) / length * LINE_WIDTH / 2
    return [(x1 + nx, y1 + ny), (x2 + nx, y2 + ny), (x2 - nx, y2 - ny), (x1 - nx, y1 - ny)]


def in_poly(pts, x, y):
    """Inside a convex polygon: on the same side of every edge."""
    sign = 0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)
        if cross:
            if sign and (cross > 0) != (sign > 0):
                return False
            sign = cross
    return True


def inside_rect(geo, x, y, full_bleed):
    if not (0 <= x <= 64 and 0 <= y <= 64):
        return False
    r = 0 if full_bleed else geo["r"]
    cx = min(max(x, r), 64 - r)
    cy = min(max(y, r), 64 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def render(size, full_bleed=False, samples=4, zoom=1.0, background=True):
    """RGBA pixel rows with smoothed edges (several samples per pixel).
    zoom < 1 shrinks the cube (not the background) around the middle."""
    shapes = []
    for kind, geo, colour in SHAPES:
        if kind == "rect" and not background:
            continue
        shapes.append((kind, line_poly(geo) if kind == "line" else geo, rgb(colour)))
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
                            hit = inside_rect(geo, x, y, full_bleed)
                        else:
                            hit = in_poly(geo, 32 + (x - 32) / zoom, 32 + (y - 32) / zoom)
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
    # the logo on the page and in the browser tab: just the cube
    (OUT / "favicon.svg").write_text(svg(background=False), encoding="utf-8")
    small = [(s, png(s, render(s, samples=8, background=False))) for s in (16, 32)]
    (OUT / "favicon.ico").write_bytes(ico(small))
    # app icons: the cube on a dark square (iOS rounds the corners itself)
    (OUT / "apple-touch-icon.png").write_bytes(png(180, render(180, full_bleed=True, samples=4, zoom=0.78)))
    for size in (192, 512):
        (OUT / f"icon-{size}.png").write_bytes(png(size, render(size, samples=3, zoom=0.8)))
    (OUT / "maskable-512.png").write_bytes(png(512, render(512, full_bleed=True, samples=3, zoom=0.6)))
    for name in ("favicon.svg", "favicon.ico", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "maskable-512.png"):
        print(f"{name}: {(OUT / name).stat().st_size} bytes")


if __name__ == "__main__":
    main()
