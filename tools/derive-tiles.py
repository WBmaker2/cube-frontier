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


# ---- living fields (2026-12-21): plants, new foods and the three biome creatures, all drawn here ----
import random
rnd = random.Random(2112)
def clamp(v): return max(0, min(255, int(v)))
def blank(): return Image.new('RGBA', (16, 16), (0, 0, 0, 0))
def px(img, x, y, rgb, a=255):
    if 0 <= x < 16 and 0 <= y < 16: img.putpixel((x, y), tuple(clamp(c) for c in rgb) + (a,))
def shade(rgb, k): return tuple(clamp(c * k) for c in rgb)
def berry(img, x, y, rgb=(196, 40, 58)):
    for dx, dy, k in ((0, 0, 1.0), (1, 0, 0.85), (0, 1, 0.8), (1, 1, 0.7)): px(img, x + dx, y + dy, shade(rgb, k))
    px(img, x, y, (240, 150, 160))  # a little shine
leaves = Image.open(T + 'leaves.png').convert('RGBA')

# berry bush: the leaf tile with red berries in it; the bare bush is the same leaves, darker and without berries
bush = leaves.copy()
for (x, y) in ((2, 3), (9, 2), (12, 7), (5, 8), (1, 12), (10, 12), (7, 14)): berry(bush, x, y)
bush.save(T + 'berry_bush.png')
bare = Image.new('RGBA', (16, 16))
for y in range(16):
    for x in range(16):
        r, g, b, a = leaves.getpixel((x, y))
        bare.putpixel((x, y), (clamp(r * 0.75 + 10), clamp(g * 0.7 + 6), clamp(b * 0.7), a))
bare.save(T + 'berry_bush_bare.png')

# lantern mushroom cut out of its dark backdrop, so it can stand as a cross plant
ls = Image.open(T + 'lantern_shroom.png').convert('RGBA')
cut = blank()
for y in range(16):
    for x in range(16):
        r, g, b, a = ls.getpixel((x, y))
        if r > 110 and r > b + 20: cut.putpixel((x, y), (r, g, b, 255))
cut.save(T + 'lantern_shroom_cut.png')

def mushroom(cap, spot, stem, size=1.0):
    img = blank()
    cx = 7.5
    for y in range(9, 16):  # stem
        for x in (7, 8): px(img, x, y, shade(stem, 0.9 if x == 8 else 1.0))
    for y in range(3, 10):  # cap: a wide dome
        half = [3, 5, 6, 7, 7, 7, 6][y - 3] * size
        for x in range(16):
            if abs(x - cx) <= half: px(img, x, y, shade(cap, 1.15 - (y - 3) * 0.06))
    for (x, y) in ((5, 5), (9, 4), (11, 7), (4, 8), (8, 7)): px(img, x, y, spot)
    return img
mushroom((122, 74, 116), (214, 186, 220), (226, 214, 192)).save(T + 'marsh_cap.png')

# grass tuft: thin blades of moss green, a few taller ones, leaning a little
tuft = blank()
moss = (104, 150, 70)
for i, (x0, h, lean) in enumerate(((2, 7, 1), (4, 10, 0), (6, 6, -1), (7, 12, 1), (9, 8, 0), (11, 11, -1), (13, 7, 0), (14, 5, -1))):
    for k in range(h):
        x = x0 + (lean * k) // 5
        px(tuft, x, 15 - k, shade(moss, 0.75 + 0.45 * k / h))
tuft.save(T + 'grass_tuft.png')

# item icons
ic = blank()  # 266 berries: three berries and a leaf
for (x, y) in ((4, 8), (8, 9), (6, 5)): 
    for dx in range(3):
        for dy in range(3):
            if (dx, dy) not in ((0, 0), (2, 0), (0, 2), (2, 2)): px(ic, x + dx, y + dy, shade((200, 42, 60), 1.0 - 0.12 * dy))
    px(ic, x + 1, y, (245, 160, 170))
for k in range(4): px(ic, 9 + k, 4 - k // 2, (80, 140, 60)); px(ic, 9 + k, 5 - k // 2, (60, 112, 46))
ic.save(T + 'item_266.png')
mushroom((122, 74, 116), (214, 186, 220), (226, 214, 192)).save(T + 'item_267.png')
mushroom((150, 92, 52), (206, 150, 92), (196, 164, 120)).save(T + 'item_268.png')  # roasted: browned cap
egg = blank()
for y in range(3, 15):
    for x in range(16):
        w = [2, 3, 4, 4, 5, 5, 5, 5, 5, 4, 4, 3][y - 3]
        if abs(x - 7.5) <= w: px(egg, x, y, shade((206, 228, 242), 1.08 - (x - 4) * 0.02 - (y - 3) * 0.015))
for (x, y) in ((6, 6), (9, 8), (7, 11), (10, 5), (5, 9)): px(egg, x, y, (134, 170, 200))
egg.save(T + 'item_269.png')
roast = blank()
for y in range(16):
    for x in range(16):
        r, g, b, a = egg.getpixel((x, y))
        if a: roast.putpixel((x, y), (clamp(r * 0.95), clamp(g * 0.72), clamp(b * 0.45), 255))
for (x, y) in ((6, 7), (9, 9), (8, 5)): px(roast, x, y, (150, 92, 48))
roast.save(T + 'item_270.png')
sk = blank()  # 271 skewer: a stick with roast meat, a berry and meat again
for k in range(14): px(sk, 1 + k, 14 - k, (120, 84, 46) if k % 2 else (140, 100, 56))
for (cx, cy, rgb) in ((5, 10, (176, 96, 48)), (8, 7, (198, 44, 60)), (11, 4, (176, 96, 48))):
    for dx in range(-1, 2):
        for dy in range(-1, 2): px(sk, cx + dx, cy + dy, shade(rgb, 1.1 - 0.1 * (dx + dy + 2)))
    px(sk, cx - 1, cy - 1, shade(rgb, 1.35))
sk.save(T + 'item_271.png')

# creature body textures (16×16, wrapped on the body boxes)
def pattern(base, marks, fn):
    img = Image.new('RGBA', (16, 16))
    for y in range(16):
        for x in range(16):
            n = rnd.random() * 0.12 - 0.06
            img.putpixel((x, y), tuple(clamp(c * (1 + n)) for c in (marks if fn(x, y) else base)) + (255,))
    return img
pattern((242, 246, 250), (204, 222, 236), lambda x, y: (y % 4 == 3 and (x + y // 4 * 2) % 6 < 4)).save(T + 'mob_6.png')  # soft feather rows
pattern((217, 115, 63), (178, 86, 42), lambda x, y: (x + y) % 4 == 0 or (x - y) % 4 == 0).save(T + 'mob_7.png')       # small diamond scales
pattern((63, 107, 58), (112, 150, 82), lambda x, y: ((x * 7 + y * 13) % 17) < 2).save(T + 'mob_8.png')              # light warts
print('ok')
