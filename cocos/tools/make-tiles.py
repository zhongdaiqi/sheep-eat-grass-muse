#!/usr/bin/env python3
"""小羊啃草草皮精灵生成（预渲染真实草叶路线，替代低多边形面片）。

源素材: ../../sheep-assets-p0/grass_tile_lush.jpg
  一块等距菱形厚草砖（真实草叶顶面 + 草根/土层侧壁，白底）。
处理: 连通域抠白底（保留草叶不规则 alpha 边缘）→ 草叶像素保明度纹理
  HSV 染色到四色（绿=原色 / 黄 / 蓝 / 红，明度抬升贴近海报色板）→
  侧壁统一染深绿草根色（海报侧壁是绿的）→ 底部 AO 接触阴影渐变 →
  图案色（黄/蓝/红）纵向拉高 16% 做高草版，与绿底矮草区分。
输出: assets/resources/art/tile-c{0..3}.png（512 级透明 PNG）
      assets/resources/art/island.png（整盘岛基座：暗绿草面菱形+侧壁+投影，
      填草皮间隙的沟槽色）
用法: python3 tools/make-tiles.py   （依赖 numpy/scipy/Pillow，仅本地生成用）
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
COCOS = os.path.dirname(HERE)
SRC = os.path.normpath(os.path.join(COCOS, '../../sheep-assets-p0/grass_tile_lush.jpg'))
ART = os.path.join(COCOS, 'assets/resources/art')

im = Image.open(SRC).convert('RGB')
a = np.asarray(im).astype(np.float32) / 255.0
mx, mn = a.max(2), a.min(2)
near_white = (mn > 0.82) & ((mx - mn) < 0.10)
lab, _ = ndimage.label(near_white)
border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
alpha = (~np.isin(lab, list(border))).astype(np.float32)
alpha = np.asarray(Image.fromarray((alpha * 255).astype(np.uint8))
                   .filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
alpha = np.clip((alpha - 0.08) / 0.84, 0, 1)
ys, xs = np.where(alpha > 0.02)
BBOX = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx, mn = rgb.max(2), rgb.min(2)
    d = mx - mn
    h = np.zeros_like(mx)
    for cond, val in [((d > 1e-6) & (mx == r), ((g - b) / np.maximum(d, 1e-6)) % 6),
                      ((d > 1e-6) & (mx == g), (b - r) / np.maximum(d, 1e-6) + 2),
                      ((d > 1e-6) & (mx == b), (r - g) / np.maximum(d, 1e-6) + 4)]:
        h[cond] = val[cond]
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return h / 6.0, s, mx


def hsv_to_rgb(h, s, v):
    i = np.floor(h * 6).astype(int) % 6
    f = h * 6 - np.floor(h * 6)
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    out = np.zeros(h.shape + (3,), np.float32)
    for k, trip in enumerate([(v, t, p), (q, v, p), (p, v, t),
                              (p, q, v), (t, p, v), (v, p, q)]):
        m = i == k
        for ch in range(3):
            out[..., ch][m] = trip[ch][m]
    return out


h, s, v = rgb_to_hsv(a)
grass = (a[..., 1] > a[..., 0] + 0.04) & (a[..., 1] > a[..., 2] + 0.04)

# hue, 饱和缩放, 明度 V' = va + vb*V（抬暗部、保草叶明暗纹理，贴近海报色板）
SPEC = [
    (None, 1.00, 0.04, 0.97),    # 0 草绿（原色）
    (0.135, 0.72, 0.44, 0.68),   # 1 金黄
    (0.580, 0.74, 0.22, 0.88),   # 2 深蓝
    (0.025, 0.75, 0.34, 0.78),   # 3 红草（珊瑚红）
]


def colorize(idx):
    hue, ss, va, vb = SPEC[idx]
    nh, ns, nv = h.copy(), s.copy(), v.copy()
    if hue is not None:
        nh[grass] = (hue + (h[grass] - 0.33) * 0.28) % 1.0
    ns[grass] = np.clip(s[grass] * ss, 0, 1)
    nv[grass] = np.clip(va + vb * v[grass], 0, 1)
    soil = ~grass  # 侧壁：深绿草根色（保留土层/根系纹理）
    nh[soil] = 0.29
    ns[soil] = np.clip(s[soil] * 0.75 + 0.18, 0, 1)
    nv[soil] = np.clip(v[soil] * 0.95 + 0.03, 0, 1)
    rgb = hsv_to_rgb(nh, ns, nv)
    # 底部 AO：下部 20% 渐暗，作接触阴影
    grad = np.ones(rgb.shape[:2], np.float32)
    y0 = int(rgb.shape[0] * 0.80)
    grad[y0:] = np.linspace(1.0, 0.72, rgb.shape[0] - y0)[:, None]
    rgb *= grad[..., None]
    out = np.dstack([rgb, alpha])
    img = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA')
    return img.crop(BBOX)


os.makedirs(ART, exist_ok=True)
for i in range(4):
    sp = colorize(i)
    w = 512
    hh = round(w * sp.height / sp.width * (1.16 if i != 0 else 1.0))
    sp = sp.resize((w, hh), Image.LANCZOS)
    sp = ImageEnhance.Sharpness(sp).enhance(1.35)
    sp = ImageEnhance.Color(sp).enhance(1.06)
    path = os.path.join(ART, f'tile-c{i}.png')
    # 256 色量化: 460KB->~110KB/张, 保微信主包体积, 肉眼无损
    sp.quantize(colors=256, method=Image.FASTOCTREE,
                dither=Image.FLOYDSTEINBERG).save(path, optimize=True)
    print(path, sp.size, os.path.getsize(path))

# ---- 岛基座：暗绿草纹菱形顶 + 厚侧壁 + 底部投影 ----
W, H = 1024, 800
cx, cy, ex, ey, wall = W // 2, 368, 492, 350, 44  # ey/ex=0.71 与棋盘菱形一致
island = Image.new('RGBA', (W, H), (0, 0, 0, 0))
# 投影由 Game.ts 的 shadow 精灵负责, 这里不烘焙, 避免双重阴影
# 侧壁: 绿草皮精灵侧壁条拉伸成草根纹理, 左右面明暗区分 (不用平色)
side_src = Image.open(os.path.join(ART, 'tile-c0.png')).convert('RGBA').crop((60, 372, 452, 458))
for pts, bright in [([(cx - ex, cy), (cx, cy + ey), (cx, cy + ey + wall), (cx - ex, cy + wall)], 0.92),
                    ([(cx + ex, cy), (cx, cy + ey), (cx, cy + ey + wall), (cx + ex, cy + wall)], 0.74)]:
    tex_side = ImageEnhance.Brightness(
        side_src.resize((W, wall + ey), Image.LANCZOS)).enhance(bright)
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    island.paste(tex_side, (0, cy), m.crop((0, cy, W, cy + wall + ey)))
# 顶面草纹：绿草皮精灵压暗平铺裁菱形（沟槽里看到的是暗草，不是平色）
tex = Image.open(os.path.join(ART, 'tile-c0.png')).convert('RGBA')
tex = tex.crop((156, 120, 356, 320))  # 只取顶面草叶中心, 避免整块菱形图案
tex = ImageEnhance.Brightness(tex).enhance(0.50).filter(ImageFilter.GaussianBlur(1))
top = Image.new('RGBA', (W, H), (46, 110, 48, 255))
for ty in range(0, H, 200):
    for tx in range(0, W, 200):
        top.alpha_composite(tex, (tx, ty))
mask = Image.new('L', (W, H), 0)
ImageDraw.Draw(mask).polygon([(cx, cy - ey), (cx + ex, cy), (cx, cy + ey), (cx - ex, cy)], fill=255)
island.paste(top, (0, 0), mask)
path = os.path.join(ART, 'island.png')
island.quantize(colors=256, method=Image.FASTOCTREE,
                dither=Image.FLOYDSTEINBERG).save(path, optimize=True)
print(path, island.size, os.path.getsize(path))
