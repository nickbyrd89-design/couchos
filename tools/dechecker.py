#!/usr/bin/env python3
"""Remove a baked-in transparency checkerboard from warm-toned artwork.

Usage: dechecker.py in.jpg out.webp [--crop]
Fits the checker grid (separable row/column phase), reconstructs the background
colour per pixel, then solves C = a*F + (1-a)*B for alpha and colour, using the
darkest channel (warm art has little blue) as the alpha signal.
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

src, dst = sys.argv[1], sys.argv[2]
crop = "--crop" in sys.argv

im = Image.open(src).convert("RGB")
C = np.asarray(im).astype(np.float32)
H, W, _ = C.shape
lum = C.mean(2)
sat = C.max(2) - C.min(2)

LIGHT, DARK = 255.0, 214.0
bg_like = (sat < 10) & (lum > 200)          # pixels that are definitely checker
bright = lum > (LIGHT + DARK) / 2

# Fit separable phase: checker(y,x) = rowbit[y] XOR colbit[x]
colbit = np.zeros(W, bool)
rowbit = np.zeros(H, bool)
for _ in range(4):
    m = bg_like
    # column bit = majority of (bright XOR rowbit) over bg pixels in that column
    v = (bright ^ rowbit[:, None]) & m
    colbit = v.sum(0) > (m.sum(0) / 2)
    v = (bright ^ colbit[None, :]) & m
    rowbit = v.sum(1) > (m.sum(1) / 2)
# columns/rows with no background at all: carry the nearest known value
def fill(bits, counts):
    known = np.where(counts > 0)[0]
    if len(known) == 0:
        return bits
    idx = np.searchsorted(known, np.arange(len(bits))).clip(0, len(known) - 1)
    return bits[known[idx]]
colbit = fill(colbit, bg_like.sum(0))
rowbit = fill(rowbit, bg_like.sum(1))

B = np.where(rowbit[:, None] ^ colbit[None, :], LIGHT, DARK)[..., None]

# Alpha from the darkest channel; dark ink (~8) is fully opaque.
INK = 8.0
cmin = C.min(2, keepdims=True)
a = np.clip((B - cmin) / (B - INK), 0, 1)
# Kill grid seams: neutral, light pixels are background no matter what.
a[(bg_like)[..., None]] = 0
# Slight contrast curve so faint haze doesn't leave a veil
a = np.clip((a - 0.04) / 0.96, 0, 1)

F = np.where(a > 0.003, (C - (1 - a) * B) / np.maximum(a, 1e-3), 0)
F = np.clip(F, 0, 255)

out = np.concatenate([F, a * 255], 2).astype(np.uint8)
img = Image.fromarray(out, "RGBA")
# soften JPEG speckle in the alpha
r, g, b, al = img.split()
al = al.filter(ImageFilter.MedianFilter(3))
img = Image.merge("RGBA", (r, g, b, al))

if crop:
    bbox = al.point(lambda v: 255 if v > 12 else 0).getbbox()
    if bbox:
        pad = 8
        bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(W, bbox[2] + pad), min(H, bbox[3] + pad))
        img = img.crop(bbox)

img.save(dst, "WEBP", quality=90, method=6)
print(dst, img.size)
