# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow", "OpenEXR"]
# ///
# cuts the bays out of the pictures of facades.py and packs them for the game:
#   COAST_DATA=<folder> uv run tools/coast/fronts.py
# two tall strips with one bay under the other, so the browser hands them to the
# graphics card as layers without touching a pixel. fronts.webp holds the colours
# under an open sky. relief.webp holds in red and green how much sun each point
# gets, from the side and from the front, where half is a flat wall, and in blue
# what the game may paint: 1 the wall, .66 the shutters, .33 nothing, 0 is glass.
import os, pathlib
import numpy as np, OpenEXR
from PIL import Image

data = pathlib.Path(os.environ["COAST_DATA"])
out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"
W, H, GAP, SIDE, BAYS = 2.8, 3.1, 9.6, 128, 60

def bays(name):
    channels = OpenEXR.File(str(data / f"facade-{name}.exr")).channels()
    picture = channels["RGBA" if "RGBA" in channels else "RGB"].pixels.astype(np.float32)[..., :3]
    scale = picture.shape[1] / (8 * GAP)
    strip = []
    for k in range(BAYS):
        left, top = (k % 8 * GAP + (GAP - W) / 2) * scale, (k // 8 * GAP + (GAP - H) / 2) * scale
        cell = picture[round(top):round(top + H * scale), round(left):round(left + W * scale)]
        strip.append(np.stack([np.asarray(Image.fromarray(cell[..., c]).resize((SIDE, SIDE), Image.BOX)) for c in range(3)], -1))
    return np.concatenate(strip)

def write(name, picture, quality):
    path = out / name
    Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=quality, method=6, use_sharp_yuv=True)
    print(name, picture.shape, path.stat().st_size)

display = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - 0.055)
sky, side, front, mark = (bays(name) for name in ("sky", "left", "front", "mark"))
# the middle of the plain wall tells what a flat wall gets.
flat = lambda strip: np.median(strip[32 * SIDE:33 * SIDE, :, 1])
write("fronts.webp", display(sky), 80)
write("relief.webp", np.stack([side[..., 1] / flat(side) / 2, front[..., 1] / flat(front) / 2, mark[..., 1]], -1), 82)
