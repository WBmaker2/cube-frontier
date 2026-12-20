# Cuts the OhMyGame texture sheets (assets/sheets/sheet1-3.jpg) into 16x16 tiles in assets/raw/tiles.
# Usage: python3 tools/slice-sheets.py assets/sheets assets/raw/tiles  (then npm run build-atlas; glass.png gets its frame redrawn by hand)
import sys, os
from PIL import Image
S1 = ['dirt','moss_top','moss_side','greystone','red_sandstone_top','red_sandstone','sand','frost_top','frost_side','clay','birch_log_top','birch_log','birch_plank','maple_log_top','maple_log','maple_plank']
S2 = ['leaves','copper_vein','iron_vein','sapphire_vein','glowstone','anvil_top','anvil_side','smelter_top','smelter_side','chest_top','chest_side','glass','lantern_shroom','ladder','door','boiling_mud']
S3 = ['water','deepstone','soul_chest','altar_top','altar_side','cobble','wool',None,None]
KEY = {'leaves','glass','ladder'}
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for fname, names, n in (('sheet1.jpg', S1, 4), ('sheet2.jpg', S2, 4), ('sheet3.jpg', S3, 3)):
    if len(sys.argv) > 3 and sys.argv[3] == '--new-only': break
    im = Image.open(os.path.join(src, fname)).convert('RGBA')
    w, h = im.size; cw, ch = w / n, h / n
    for i, name in enumerate(names):
        if not name: continue
        r, c = divmod(i, n)
        # trim 4% of each cell edge to avoid bleeding from neighbours
        m = 0.04
        box = (int((c + m) * cw), int((r + m) * ch), int((c + 1 - m) * cw), int((r + 1 - m) * ch))
        cell = im.crop(box)
        if name in KEY:
            px = cell.load()
            for y in range(cell.height):
                for x in range(cell.width):
                    R, G, B, A = px[x, y]
                    if R - G > 50 and B - G > 50: px[x, y] = (0, 0, 0, 0)
        small = cell.resize((16, 16), Image.BOX)
        if name in KEY:
            px = small.load()
            for y in range(16):
                for x in range(16):
                    R, G, B, A = px[x, y]
                    px[x, y] = (R, G, B, 255) if A >= 128 else (0, 0, 0, 0)
        small.save(os.path.join(out, name + '.png'))

# Sheets 4-6 (2026-12-20): item icons on magenta, and creature body textures.
def key_magenta(cell):
    px = cell.load()
    for y in range(cell.height):
        for x in range(cell.width):
            R, G, B, A = px[x, y]
            if R - G > 50 and B - G > 50: px[x, y] = (0, 0, 0, 0)
    return cell

def icon(cell):
    # Key out the background, crop to the drawing, fit it into 14x14 centred on a 16x16 tile, hard alpha.
    cell = key_magenta(cell)
    bb = cell.getbbox()
    if not bb: return None
    art = cell.crop(bb)
    side = max(art.width, art.height)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0)); sq.paste(art, ((side - art.width) // 2, (side - art.height) // 2))
    small = sq.resize((14, 14), Image.BOX)
    tile = Image.new('RGBA', (16, 16), (0, 0, 0, 0)); tile.paste(small, (1, 1))
    px = tile.load()
    for y in range(16):
        for x in range(16):
            R, G, B, A = px[x, y]
            px[x, y] = (R, G, B, 255) if A >= 128 else (0, 0, 0, 0)
    return tile

def cells(path, n):
    if not os.path.exists(path): return []
    im = Image.open(path).convert('RGBA')
    w, h = im.size; cw, ch = w / n, h / n; m = 0.04
    return [im.crop((int((c + m) * cw), int((r + m) * ch), int((c + 1 - m) * cw), int((r + 1 - m) * ch))) for r in range(n) for c in range(n)]

def find(name):
    for ext in ('.jpg', '.jpeg', '.png', '.webp'):
        p = os.path.join(src, name + ext)
        if os.path.exists(p): return p
    return ''

S4 = [f'item_{base + t}' for base in (300, 310, 320, 340) for t in range(1, 6)]  # rows: hammer, axe, shovel, dagger; columns: tiers
S5 = [f'item_{256 + i}' for i in range(10)]
S6 = [f'mob_{k}' for k in range(1, 6)]
for name, c in zip(S4, cells(find('sheet4'), 5)):
    t = icon(c)
    if t: t.save(os.path.join(out, name + '.png'))
for name, c in zip(S5, cells(find('sheet5'), 4)):
    t = icon(c)
    if t: t.save(os.path.join(out, name + '.png'))
for name, c in zip(S6, cells(find('sheet6'), 3)):
    c.resize((16, 16), Image.BOX).convert('RGBA').save(os.path.join(out, name + '.png'))
print('done')
