# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "scipy", "rasterio"]
# ///
"""the water around the island of montreal: two grids of water levels for deck/circuits/montreal/river.js.
run: LAND=/Volumes/Exact/cache/circuits uv run tools/montreal/river.py   after survey.py, which writes the masks."""

import os
import struct
import sys
from pathlib import Path

import numpy as np
import rasterio
from scipy import ndimage as nd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from survey import FRAMES

CACHE = Path(os.environ.get("LAND", "/Volumes/Exact/cache/circuits")) / "montreal"
OUT = Path(__file__).resolve().parents[2] / "deck/survey/montreal-river.bin"
frame = FRAMES["montreal"]


def grid(name, cell):
    """the level of the water at the corners of square cells, in centimetres. a corner without water beside it is empty."""
    with rasterio.open(CACHE / f"{name}.tif") as file:
        place = file.transform
    data = np.load(CACHE / f"{name}-water.npz")
    wet, level = data["wet"], data["level"]
    step, coarse = place.a, place.a * wet.shape[0] / level.shape[0]
    side = round(cell / step)
    n = [k // side for k in wet.shape]
    full = wet[: n[0] * side, : n[1] * side].reshape(n[0], side, n[1], side).any((1, 3))
    # one level for a corner: the median of the water around it, smooth from one cell to the next.
    few = max(1, round(cell / coarse))
    use = wet[:: max(1, round(coarse / step)), :: max(1, round(coarse / step))][: level.shape[0], : level.shape[1]]
    total = nd.uniform_filter(np.where(use, level, 0).astype(np.float64), 2 * few + 1)
    share = nd.uniform_filter(use.astype(np.float64), 2 * few + 1)
    row, column = nd.distance_transform_edt(share < 0.01, return_distances=False, return_indices=True)
    even = (total / np.maximum(share, 1e-6))[row, column]
    rows, columns = (np.minimum(np.arange(k + 1) * round(cell / coarse), m - 1) for k, m in zip(n, level.shape))
    corner = even[np.ix_(rows, columns)]
    near = np.zeros((n[0] + 1, n[1] + 1), bool)
    for a in (0, 1):
        for b in (0, 1):
            near[a : n[0] + a, b : n[1] + b] |= full
    x = place.c * frame["scale"] - frame["east"] * frame["scale"]
    z = frame["north"] * frame["scale"] - place.f * frame["scale"]
    heights = np.where(near, np.clip(np.round(corner * 100), -32000, 32000), -32768).astype("<i2")
    print(name, "cells", int(full.sum()), "corners", heights.shape, "from", round(x), round(z), "levels", corner[near].min().round(2), corner[near].max().round(2))
    head = struct.pack("<4f2I", x, z, cell * frame["scale"], 0, heights.shape[1], heights.shape[0])
    return head + heights.tobytes()


near, wide = grid("ground", 36), grid("wide-ground", 144)
OUT.write_bytes(near + b"\0" * (-len(near) % 4) + wide)
print(OUT.name, OUT.stat().st_size)
