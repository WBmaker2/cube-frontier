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
print('done')
