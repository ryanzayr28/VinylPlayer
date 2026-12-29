"""Camera finish for the render: lens bloom around the filament, vignette, fine grain."""
import sys, numpy as np
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); a = np.asarray(im, np.float32) / 255; h, w, _ = a.shape
hot = Image.fromarray((np.clip((a - .82) / .18, 0, 1) * a * 255).astype(np.uint8))
for radius, k in ((w / 220, .28), (w / 60, .24), (w / 18, .18)):
    b = np.asarray(hot.filter(ImageFilter.GaussianBlur(radius)), np.float32) / 255
    a = 1 - (1 - a) * (1 - np.clip(b * k * np.array([1, .78, .42]), 0, 1))
# push the renderer's pinkish highlights back to amber
a[..., 1] += .055 * np.clip(a[..., 0] - a[..., 1], 0, 1)
a[..., 2] *= .88
y, x = np.mgrid[0:h, 0:w]
d = np.hypot((x / w - .56) / .72, (y / h - .5) / .7)
a *= (1 - .42 * np.clip(d - .35, 0, 1) ** 1.4)[..., None]
a += np.random.default_rng(1).normal(0, .008, (h, w, 1))
Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(dst, quality=93, subsampling=0)
