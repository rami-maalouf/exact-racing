# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow", "OpenEXR"]
# ///
"""Pack the bays of tools/city/bays.py for deck/circuits/blocks.js: uv run tools/city/sheet.py <folder>

Two tall strips with one bay below the other, so that the graphics card gets them as layers. bays.webp holds the colours
under an open sky. In shapes.webp the first half says how far each point stands out of the wall, from 1.6 m behind it to
1.6 m before it, and the second half says what the point is: paint, second paint, fixed, lamp or glass."""

import sys
from pathlib import Path

import numpy as np
import OpenEXR
from PIL import Image

COLS, ROWS, W, GAP, SIDE = 5, 4, 3.2, 11.2, 256
OUT = Path(__file__).resolve().parents[2] / "deck/circuits"


def strip(name, side):
    channels = OpenEXR.File(str(Path(sys.argv[1]) / f"{name}.exr")).channels()
    picture = channels["RGBA" if "RGBA" in channels else "RGB"].pixels[..., :3].astype(np.float32)
    scale, cells = picture.shape[1] / (COLS * GAP), []
    planes = [np.ascontiguousarray(picture[..., n]) for n in range(3)]
    for k in range(COLS * ROWS):
        left, top = ((n * GAP + (GAP - W) / 2) * scale for n in (k % COLS, k // COLS))
        box = left, top, left + W * scale, top + W * scale
        cells.append([Image.fromarray(plane).resize((side, side), Image.BOX, box) for plane in planes])
    return np.concatenate([np.dstack(cell) for cell in cells])


def write(name, picture, quality):
    Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / name, quality=quality, method=6)
    print(name, picture.shape, (OUT / name).stat().st_size // 1024, "KB")


colour = np.clip(strip("sky", SIDE), 0, 1)
write("bays.webp", np.where(colour <= 0.0031308, colour * 12.92, 1.055 * np.maximum(colour, 1e-6) ** (1 / 2.4) - 0.055), 80)
write("shapes.webp", np.concatenate([strip("depth", SIDE)[..., 0], strip("mark", SIDE)[..., 0]]), 85)
