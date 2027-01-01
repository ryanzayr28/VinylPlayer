"""The disco room's tone curve (the same one the app's shader uses): `disco_post.py linear.png out.png`."""
import sys, numpy as np
from PIL import Image

def shoulder(x):
    return np.where(x < .6, x, .6 + .4 * (1 - np.exp(-np.maximum(x - .6, 0) / .4)))

if __name__ == '__main__':
    a = (np.asarray(Image.open(sys.argv[1]).convert('RGB'), np.float32) / 255) ** 2.2
    Image.fromarray((np.clip(shoulder(a), 0, 1) ** (1 / 2.2) * 255 + .5).astype(np.uint8)).save(sys.argv[2])
