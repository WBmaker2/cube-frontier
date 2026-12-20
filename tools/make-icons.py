# App icons (client/public/icon-*.png) drawn from the crystal altar tiles (the game's own block, not a grass cube): python3 tools/make-icons.py .
import sys
from PIL import Image, ImageDraw
root = sys.argv[1]
T = root + '/assets/raw/tiles/'
top = Image.open(T + 'altar_top.png').convert('RGBA').resize((128, 128), Image.NEAREST)
side = Image.open(T + 'altar_side.png').convert('RGBA').resize((128, 128), Image.NEAREST)
def shade(img, k):
    px = img.copy(); d = px.load()
    for y in range(px.height):
        for x in range(px.width):
            r, g, b, a = d[x, y]; d[x, y] = (int(r * k), int(g * k), int(b * k), a)
    return px
S = 512
out = Image.new('RGBA', (S, S), (22, 32, 34, 255))
# rounded square background
mask = Image.new('L', (S, S), 0); ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), 96, fill=255)
bg = Image.new('RGBA', (S, S), (36, 75, 73, 255)); out = Image.new('RGBA', (S, S), (0, 0, 0, 0)); out.paste(bg, (0, 0), mask)
cx, cy, w = S // 2, S // 2 + 20, 150  # cube centre and half width
h = w // 2
def face(img, quad):
    # map the tile onto a parallelogram given by (top-left, top-right, bottom-right, bottom-left)
    tl, tr, br, bl = quad
    xs = [p[0] for p in quad]; ys = [p[1] for p in quad]
    x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)
    W, H = x1 - x0, y1 - y0
    # inverse map: output (u,v) -> source pixel via bilinear solve on a parallelogram
    ax, ay = tr[0] - tl[0], tr[1] - tl[1]; bx, by = bl[0] - tl[0], bl[1] - tl[1]
    det = ax * by - ay * bx
    src = img.load(); dst = out.load()
    for y in range(y0, y1):
        for x in range(x0, x1):
            px, py = x - tl[0], y - tl[1]
            u = (px * by - py * bx) / det; v = (ax * py - ay * px) / det
            if 0 <= u < 1 and 0 <= v < 1:
                dst[x, y] = src[int(u * 128), int(v * 128)]
face(top, [(cx, cy - 2 * h), (cx + w, cy - h), (cx, cy), (cx - w, cy - h)])
face(shade(side, 0.82), [(cx - w, cy - h), (cx, cy), (cx, cy + 2 * h), (cx - w, cy + h)])
face(shade(side, 0.66), [(cx, cy), (cx + w, cy - h), (cx + w, cy + h), (cx, cy + 2 * h)])
pub = root + '/client/public/'
out.save(pub + 'icon-512.png')
out.resize((192, 192), Image.LANCZOS).save(pub + 'icon-192.png')
print('ok')
