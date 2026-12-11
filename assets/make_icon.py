"""Renders the InsightFlow logo (same geometry as public/brand/mark.svg) to PNG and ICO.
Writes public/icon.png, public/brand/mark-512.png and assets/icon.ico.
Run: python assets/make_icon.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops

ROOT = Path(__file__).resolve().parent.parent
VB_X, VB_Y, VB_W, VB_H = -14, -14, 1102, 660       # the SVG viewBox
K = 2                                                # supersampling


def P(x, y):
    return ((x - VB_X) * K, (y - VB_Y) * K)


def ellipse(d, cx, cy, rx, ry, **kw):
    d.ellipse([P(cx - rx, cy - ry), P(cx + rx, cy + ry)], **kw)


def gradient(w, h):
    a, b = (255, 164, 0), (255, 51, 0)
    g = Image.new("RGB", (w, h))
    px = g.load()
    L = (w * w + h * h)
    for y in range(h):
        for x in range(0, w):
            t = max(0.0, min(1.0, (x * w + y * h) / L))
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return g


def shape_mask(W, H):
    m = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(m)
    # database cylinder
    db = Image.new("L", (W, H), 0)
    dd = ImageDraw.Draw(db)
    dd.rectangle([P(6, 175), P(458, 550)], fill=255)
    ellipse(dd, 232, 175, 226, 85, fill=255)
    ellipse(dd, 232, 550, 226, 85, fill=255)
    for cy in (186, 313, 441):                      # the three gaps between layers (lower half arcs)
        box = [P(-4, cy - 85), P(468, cy + 85)]
        dd.arc(box, 0, 180, fill=0, width=22 * K)
    m = ImageChops.lighter(m, db)
    # chart frame, cut where it meets the database
    fr = Image.new("L", (W, H), 0)
    fd = ImageDraw.Draw(fr)
    fd.rounded_rectangle([P(383 - 21, 27 - 21), P(383 + 669 + 21, 27 + 540 + 21)], radius=(44 + 21) * K, fill=255)
    fd.rounded_rectangle([P(383 + 21, 27 + 21), P(383 + 669 - 21, 27 + 540 - 21)], radius=(44 - 21) * K, fill=0)
    cut = Image.new("L", (W, H), 0)
    cd = ImageDraw.Draw(cut)
    cd.rectangle([P(6 - 40, 175), P(458 + 40, 550)], fill=255)
    ellipse(cd, 232, 175, 266, 125, fill=255)
    ellipse(cd, 232, 550, 266, 125, fill=255)
    fr = ImageChops.subtract(fr, cut)
    m = ImageChops.lighter(m, fr)
    # trend line with round caps and joins
    pts = [(522, 393), (578, 443), (705, 295), (818, 365), (972, 163)]
    d = ImageDraw.Draw(m)
    r = 24
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        steps = int(max(abs(x1 - x0), abs(y1 - y0)) / 3) + 1
        for k in range(steps + 1):
            x, y = x0 + (x1 - x0) * k / steps, y0 + (y1 - y0) * k / steps
            ellipse(d, x, y, r, r, fill=255)
    return m


def render():
    W, H = VB_W * K, VB_H * K
    mask = shape_mask(W, H)
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    img.paste(gradient(W, H), (0, 0), mask)
    return img


def square(img, size, pad=0.06):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    inner = int(size * (1 - 2 * pad))
    w, h = img.size
    s = inner / max(w, h)
    small = img.resize((max(1, int(w * s)), max(1, int(h * s))), Image.LANCZOS)
    canvas.paste(small, ((size - small.width) // 2, (size - small.height) // 2), small)
    return canvas


def main():
    img = render()
    (ROOT / "public" / "brand").mkdir(parents=True, exist_ok=True)
    square(img, 256).save(ROOT / "public" / "icon.png")
    square(img, 512).save(ROOT / "public" / "brand" / "mark-512.png")
    img.resize((1024, int(1024 * img.height / img.width)), Image.LANCZOS).save(ROOT / "public" / "brand" / "logo-wide.png")
    sq = square(img, 256, pad=0.02)
    sq.save(ROOT / "assets" / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("wrote public/icon.png, public/brand/mark-512.png, public/brand/logo-wide.png, assets/icon.ico")


if __name__ == "__main__":
    main()
