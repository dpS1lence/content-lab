"""Crop the labs logo: transparent background (eyes stay white), full logo + mascot mark + favicon.
Usage: uv run --with pillow python scripts/crop-logo.py <logo.png> public/brand"""
import sys
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
print("corner px", im.getpixel((0,0)), im.getpixel((im.width-1, im.height-1)))
# Make the outer background transparent: flood-fill from the edges only, so the white eyes stay white.
W, H = im.size
mask = Image.new("L", (W, H), 0)
rgb = im.convert("RGB")
seen = bytearray(W * H)
stack = [(x, y) for x in range(W) for y in (0, H - 1)] + [(x, y) for y in range(H) for x in (0, W - 1)]
px = rgb.load(); mp = mask.load()
def bg(p): return p[0] > 235 and p[1] > 235 and p[2] > 235
while stack:
    x, y = stack.pop()
    i = y * W + x
    if seen[i]: continue
    seen[i] = 1
    if not bg(px[x, y]): continue
    mp[x, y] = 255
    if x > 0: stack.append((x - 1, y))
    if x < W - 1: stack.append((x + 1, y))
    if y > 0: stack.append((x, y - 1))
    if y < H - 1: stack.append((x, y + 1))
# Letter counters (inside "a" and "b") are white too: clear every near-white pixel right of the mascot.
dark_cols = [x for x in range(W) if sum(1 for y in range(H) if max(px[x, y]) < 60 and abs(px[x, y][2] - px[x, y][0]) < 15) > H * 0.6]
lx = dark_cols[0] if dark_cols else int(W * 0.33)
print("l starts at", lx)
text_x = lx - 4
for y in range(H):
    for x in range(text_x, W):
        if bg(px[x, y]): mp[x, y] = 255
# Soft edge: near-white antialias pixels next to the background get partial alpha.
alpha = im.getchannel("A"); a = alpha.load()
for y in range(H):
    for x in range(W):
        if mp[x, y]: a[x, y] = 0
        else:
            r, g, b = px[x, y]
            m = min(r, g, b)
            if m > 200 and any(0 <= x+dx < W and 0 <= y+dy < H and mp[x+dx, y+dy] for dx, dy in ((1,0),(-1,0),(0,1),(0,-1))):
                a[x, y] = int(255 * (255 - m) / 55)
im.putalpha(alpha)
bbox = im.getchannel("A").getbbox()
print("content bbox", bbox)
full = im.crop(bbox)
pad = int(full.height * 0.06)
canvas = Image.new("RGBA", (full.width + 2 * pad, full.height + 2 * pad), (0, 0, 0, 0))
canvas.paste(full, (pad, pad))
canvas.save(f"{out}/logo-full.png")
# Mascot only: everything left of the "l" (first dark vertical bar).
mascot = im.crop((bbox[0], bbox[1], lx - 4, bbox[3]))
mascot = mascot.crop(mascot.getchannel("A").getbbox())
side = int(max(mascot.size) * 1.1)
sq = Image.new("RGBA", (side, side), (0, 0, 0, 0))
sq.paste(mascot, ((side - mascot.width) // 2, (side - mascot.height) // 2))
sq.resize((512, 512), Image.LANCZOS).save(f"{out}/logo-mark.png")
sq.resize((64, 64), Image.LANCZOS).save(f"{out}/favicon.png")
# Dark theme: the same logo with light lettering (the mascot keeps its colors).
dark = canvas.copy(); dp = dark.load()
text_from = lx - 4 - bbox[0] + pad
for y in range(dark.height):
    for x in range(max(0, text_from), dark.width):
        r, g, b, al = dp[x, y]
        if al and max(r, g, b) < 120 and abs(b - r) < 25:
            dp[x, y] = (230, 232, 238, al)
dark.save(f"{out}/logo-full-dark.png")
# Previews on dark + light to check the edges.
for name in ("logo-full", "logo-full-dark", "logo-mark"):
    img = Image.open(f"{out}/{name}.png")
    prev = Image.new("RGBA", (img.width * 2 + 30, img.height + 20), (255, 255, 255, 255))
    ImageDraw.Draw(prev).rectangle([img.width + 20, 0, prev.width, prev.height], fill=(15, 23, 42, 255))
    prev.alpha_composite(img, (10, 10)); prev.alpha_composite(img, (img.width + 20, 10))
    prev.convert("RGB").save(f"{out}/preview-{name}.jpg")
