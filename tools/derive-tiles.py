# Makes the round-3 building-block tiles from existing tiles: python3 tools/derive-tiles.py .
import sys
from PIL import Image
root = sys.argv[1]
T = root + '/assets/raw/tiles/'
wool = Image.open(T + 'wool.png').convert('RGBA')
def tint(img, rgb, keep=0.35):
    out = Image.new('RGBA', img.size)
    for y in range(16):
        for x in range(16):
            r, g, b, a = img.getpixel((x, y))
            l = (0.299 * r + 0.587 * g + 0.114 * b) / 255
            s = 0.55 + 0.6 * l  # keep the wool's light/dark pattern
            out.putpixel((x, y), tuple(min(255, int(c * s)) for c in rgb) + (a,))
    return out
for name, rgb in {'wool_red': (178, 74, 66), 'wool_yellow': (214, 178, 84), 'wool_blue': (78, 110, 168), 'wool_green': (96, 146, 84)}.items():
    tint(wool, rgb).save(T + name + '.png')
# brick: rows of offset bricks with mortar, using the cobble tile's grain for noise
cob = Image.open(T + 'cobble.png').convert('RGBA')
brick = Image.new('RGBA', (16, 16))
for y in range(16):
    for x in range(16):
        r, g, b, a = cob.getpixel((x, y))
        n = ((r + g + b) / 3 - 128) / 255 * 0.5
        row = y // 4
        mortar = y % 4 == 3 or (x + (4 if row % 2 else 0)) % 8 == 7
        base = (196, 190, 178) if mortar else (156, 82, 64)
        brick.putpixel((x, y), tuple(max(0, min(255, int(c * (1 + n)))) for c in base) + (255,))
brick.save(T + 'brick.png')
# sign: a plank board with a darker frame and two "text" lines
plank = Image.open(T + 'birch_plank.png').convert('RGBA')
sign = plank.copy()
for y in range(16):
    for x in range(16):
        r, g, b, a = plank.getpixel((x, y))
        if x in (0, 15) or y in (0, 15): k = 0.55
        elif y in (5, 9) and 3 <= x <= 12: k = 0.45
        elif y == 12 and 3 <= x <= 9: k = 0.45
        else: k = 1.0
        sign.putpixel((x, y), (int(r * k), int(g * k), int(b * k), 255))
sign.save(T + 'sign.png')
print('ok')
