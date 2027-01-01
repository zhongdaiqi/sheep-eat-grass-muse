#!/usr/bin/env python3
"""小羊啃草 Cocos 合成验收图（预渲染草皮精灵版）：用与游戏同一批精灵素材
（assets/resources/art/tile-c*.png / island.png），按 Game.ts 相同布局参数
（等距投影、ortho 公式、棋盘上移、精灵尺寸/锚点/抬升/镜像/色调抖动、
羊队列/等候圈/UI 位置）拼图。非真机截图，不做额外美化。
用法: python3 tools/make-proof.py
输出: ../../shots-sheep-cocos/proof-level1.jpg + side-by-side.jpg（左海报右新版）
"""
import math, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
COCOS = os.path.dirname(HERE)
ART = os.path.join(COCOS, 'assets/resources/art')
SHOTS = os.path.normpath(os.path.join(COCOS, '../../shots-sheep-cocos'))
POSTER = os.path.normpath(os.path.join(COCOS, '../../sheep-concept-grok-farm.jpg'))
W, H = 750, 1334
TILE = 1.02
# 与 Game.ts 共用参数
TILE_SPRITE_W = TILE * math.sqrt(2) * 0.94
TILE_SQUASH = 0.94
TILE_ANCHOR = 0.417
PATTERN_RAISE = 0.16
ROWS = ['03333302', '33311320', '33111300', '31111300',
        '31111300', '33333300', '20000000', '20000000']
PALETTE = [(87, 167, 90), (227, 179, 74), (74, 138, 194), (217, 95, 78)]

aspect = W / H
diamond_w = (7 + 7) * TILE * math.sqrt(0.5) + TILE * math.sqrt(2)
ortho_h = diamond_w / (2 * aspect * 0.94)
px = H / (2 * ortho_h)              # px / 世界单位
board_cy = H / 2 - ortho_h * 0.135 * px  # boardOffset 上移

bg = Image.open(os.path.join(ART, 'bg.jpg')).convert('RGB')
scale = max(W / bg.width, H / bg.height)
bg = bg.resize((int(bg.width * scale + 0.5), int(bg.height * scale + 0.5)), Image.LANCZOS)
canvas = bg.crop(((bg.width - W) // 2, (bg.height - H) // 2,
                  (bg.width - W) // 2 + W, (bg.height - H) // 2 + H)).convert('RGBA')
draw = ImageDraw.Draw(canvas, 'RGBA')

# 投影（Game.ts shadow: 椭圆 diamondW*1.05 x diamondW*0.62, 中心下移 diamondW*0.36）
sh_cy = board_cy + diamond_w * 0.32 * px
shadow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
ImageDraw.Draw(shadow).ellipse(
    [W / 2 - diamond_w * 1.05 * px / 2, sh_cy - diamond_w * 0.62 * px / 2,
     W / 2 + diamond_w * 1.05 * px / 2, sh_cy + diamond_w * 0.62 * px / 2],
    fill=(30, 60, 30, 90))
canvas.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))

# 岛基座精灵
island = Image.open(os.path.join(ART, 'island.png')).convert('RGBA')
island_w = diamond_w * 0.97 * (1024 / 984)
island_h = island_w * (800 / 1024)
iw, ih = island_w * px, island_h * px
icy = board_cy + (0.03 + (0.5 - 368 / 800) * island_h) * px
canvas.alpha_composite(island.resize((int(iw), int(ih)), Image.LANCZOS),
                       (int(W / 2 - iw / 2), int(icy - ih / 2)))

# 草皮精灵：按 r+c 从后往前（与代码向相机靠拢的遮挡顺序一致）
sprites = [Image.open(os.path.join(ART, f'tile-c{i}.png')).convert('RGBA') for i in range(4)]
tiles = sorted([(r + c, r, c, int(ch)) for r, row in enumerate(ROWS)
                for c, ch in enumerate(row)])
for _, r, c, col in tiles:
    sp = sprites[col]
    if (r * 3 + c) % 2:
        sp = sp.transpose(Image.FLIP_LEFT_RIGHT)
    asp = 466 / 512 if col == 0 else 540 / 512
    sh = TILE_SPRITE_W * asp * TILE_SQUASH
    sw_px, sh_px = TILE_SPRITE_W * px, sh * px
    sp2 = sp.resize((int(sw_px), int(sh_px)), Image.LANCZOS)
    tint = (242 + (((r * 31 + c * 17) % 7) / 6) * 13) / 255
    if tint < 0.999:
        rgb = ImageEnhance.Brightness(sp2.convert('RGB')).enhance(tint)
        sp2 = rgb.convert('RGBA')
        sp2.putalpha(sp.resize((int(sw_px), int(sh_px)), Image.LANCZOS).split()[3])
    cx = W / 2 + (c - r) * TILE * math.sqrt(0.5) * px
    cy = board_cy + ((c + r) - 7) * TILE * 0.5 * px
    lift = (PATTERN_RAISE if col != 0 else 0) - (0.5 - TILE_ANCHOR) * sh
    center_y = cy - lift * px
    canvas.alpha_composite(sp2, (int(cx - sw_px / 2), int(center_y - sh_px / 2)))


def font(size):
    for idx in (2, 0, 1, 3):
        try:
            return ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', size, index=idx)
        except Exception:
            pass
    return ImageFont.load_default()


def text(cx, cy, s, size, fill=(255, 255, 255), outline=(74, 48, 24), ow=3):
    draw.text((cx, cy), s, font=font(size), fill=fill, anchor='mm',
              stroke_width=ow, stroke_fill=outline + (220,))


def sprite(name, cx, cy, w, h=None):
    im = Image.open(os.path.join(ART, name)).convert('RGBA')
    im = im.resize((int(w), int(h or w * im.height / im.width)), Image.LANCZOS)
    canvas.alpha_composite(im, (int(cx - im.width / 2), int(cy - im.height / 2)))
    return im


leader_h = ortho_h * 2 * 0.16 * px
queue_y = H / 2 + 0.615 * (H / 2)
spacing = ortho_h * 2 * aspect / 4.6 * px
pen_y = H / 2 + 0.37 * (H / 2)
for i in range(4):  # 等候圈
    x = W / 2 + (i - 1.5) * spacing * 0.92
    ry = pen_y + 0.30 * leader_h
    ring = Image.open(os.path.join(ART, 'shadow.png')).convert('RGBA')
    ring = ring.resize((int(leader_h * 0.85), int(leader_h * 0.34)), Image.LANCZOS)
    tint = Image.new('RGBA', ring.size, (255, 250, 225, 150))
    tint.putalpha(ring.split()[3].point(lambda a: a * 150 // 255))
    canvas.alpha_composite(tint, (int(x - ring.width / 2), int(ry - ring.height / 2)))
totals = [sum(row.count(str(i)) for row in ROWS) for i in range(4)]
heads = [min(6, t) if t - min(6, t) != 1 else 4 for t in totals]
for lane in range(4):  # 下一只（75% 大小，靠后上方）
    x = W / 2 + (lane - 1.5) * spacing
    sprite('sheep-fluffy.png', x + spacing * 0.16, queue_y - leader_h * 0.34,
           leader_h * 0.72 * 0.95, leader_h * 0.72)
badges = []
for lane in range(4):  # 队首羊 + 围巾 + 接触阴影
    x = W / 2 + (lane - 1.5) * spacing
    col = PALETTE[lane]
    sh = Image.open(os.path.join(ART, 'shadow.png')).convert('RGBA')
    sh = sh.resize((int(leader_h * 0.95), int(leader_h * 0.34)), Image.LANCZOS)
    tint = Image.new('RGBA', sh.size, col + (120,))
    tint.putalpha(sh.split()[3].point(lambda a: a * 120 // 255))
    canvas.alpha_composite(tint, (int(x - sh.width / 2), int(queue_y + leader_h * 0.48 - sh.height / 2)))
    sprite('sheep-fluffy.png', x, queue_y, leader_h * 0.95, leader_h)
    sprite(f'scarf-c{lane}.png', x, queue_y + leader_h * 0.30, leader_h * 0.78, leader_h * 0.39)
    badges.append((x, queue_y + 64, col, heads[lane]))
sprite('ui-panel.png', W / 2, 78, 430, 156)  # HUD
text(W / 2, 78, f'第1关 爱心草皮 · 还剩{sum(totals)}口', 42)
text(W / 2, 185, '小羊只吃同颜色的草皮，点队首小羊派它去吃！', 30, fill=(255, 252, 230))
sprite('ui-leaf.png', 695, 70, 76, 76)
for x, icon, label in [(113, 'ui-leaf.png', '提示'), (637, 'ui-carrot.png', '重开')]:
    sprite(icon, x, H - 112, 150, 150)
    text(x, H - 112 + 87, label, 34)
for x, by, col, bites in badges:
    draw.rounded_rectangle([x - 52, by - 24, x + 52, by + 24], 24, fill=col + (255,))
    text(x, by, f'{bites}口', 34, outline=col, ow=2)

os.makedirs(SHOTS, exist_ok=True)
proof = canvas.convert('RGB')
proof.save(os.path.join(SHOTS, 'proof-level1.jpg'), quality=90)
poster = Image.open(POSTER).convert('RGB').resize((W, H), Image.LANCZOS)
side = Image.new('RGB', (W * 2 + 8, H), (255, 255, 255))
side.paste(poster, (0, 0))
side.paste(proof, (W + 8, 0))
side.save(os.path.join(SHOTS, 'side-by-side.jpg'), quality=90)
print('proof + side-by-side written to', SHOTS, 'orthoH=%.2f px/unit=%.1f' % (ortho_h, px))
