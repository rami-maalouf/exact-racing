# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "rasterio>=1.4,<2"]
# ///
"""Measure what lies beside the road of Austin and print the sides for deck/survey/austin-course.js.

Run uv run tools/austin/road.py first. The walls come from the laser points of 2017, the asphalt,
the gravel and the grass behind the painted strip from the picture of August 2024. The course keeps
these numbers, corrected by eye where a tent or a parked truck stood in the way."""

import os
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import from_bounds
from scipy.ndimage import binary_dilation, map_coordinates, median_filter, uniform_filter, uniform_filter1d

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "silverstone"))
from strip import normals, unroll

CACHE = Path(os.environ.get("AUSTIN", HERE.parents[2] / "artifacts/austin"))
BOX = (630450, 3333750)  # the corner that the laser points count from
LAP, STRIP, FAR = 5513, 2.0, 56


def stands(line):
    """laser points between half a metre and four metres above the ground, in cells of one by half a metre."""
    with np.load(CACHE / "points-2017.npz") as file:
        points, kind = file["points"], file["kind"]
    near = np.zeros((240, 170), bool)
    near[tuple(((line - BOX) // 10).astype(int).T)] = True
    near = binary_dilation(near, np.ones((3, 3)), iterations=7)
    points = points[near[tuple((points[:, :2] // 10).astype(int).T)] & (kind != 7)]
    place, ground = points[:, :2] + BOX, np.full(len(points), np.nan)
    for part in ("x62y334", "x63y334"):
        with rasterio.open(CACHE / f"ground-{part}.tif") as file:
            at, heights = file.transform, file.read(1)
        row, column = (place[:, 1] - at.f) / at.e - 0.5, (place[:, 0] - at.c) / at.a - 0.5
        ok = (row >= 0) & (column >= 0) & (row < heights.shape[0] - 1) & (column < heights.shape[1] - 1)
        ground[ok] = map_coordinates(heights, [row[ok], column[ok]], order=1)
    above = points[:, 2] - ground
    kept, s, d = unroll(line, place, FAR + 4)
    ok = (above[kept] > 0.5) & (above[kept] < 4)
    cells = np.zeros((len(line), 4 * (FAR + 4)))
    np.add.at(cells, (np.rint(s[ok]).astype(int) % len(line), ((d[ok] + FAR + 4) * 2).astype(int) % cells.shape[1]), 1)
    return cells


def look(line):
    """colours beside the road in the picture of 2024, 1 m along and 0.25 m across."""
    d, right = np.arange(-FAR - 4, FAR + 4, 0.25) + 0.125, normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    out = np.zeros((*x.shape, 4))
    for part in ("sw", "se"):
        with rasterio.open(CACHE / f"air-2024-{part}.tif") as file:
            box = max(file.bounds.left, x.min() - 9), y.min() - 9, min(file.bounds.right, x.max() + 9), y.max() + 9
            window = from_bounds(*box, file.transform).round_offsets().round_lengths()
            bands, at = file.read(window=window), file.window_transform(window)
        place = [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5]
        found = np.stack([map_coordinates(b.astype(float), place, order=1) for b in bands], 2)
        out = np.where(found.any(2, keepdims=True), found, out)
    return out


def simple(values, off):
    """the fewest corners of a line that stays within off of all values."""
    keep, parts = {0, len(values) - 1}, [(0, len(values) - 1)]
    while parts:
        a, b = parts.pop()
        if b - a < 2:
            continue
        gap = abs(values[a : b + 1] - np.interp(np.arange(a, b + 1), [a, b], [values[a], values[b]]))
        if gap.max() > off:
            m = a + int(gap.argmax())
            keep.add(m)
            parts += [(a, m), (m, b)]
    return sorted(keep)


if __name__ == "__main__":
    road = np.load(CACHE / "road.npz")
    line, half = road["line"], road["half"]
    n, s = len(line), np.arange(LAP + 1)
    lap = lambda values: np.interp(s * n / LAP, np.arange(n + 1), np.append(values, values[0]))
    cells, colour = stands(line), look(line)
    crowd = uniform_filter(cells, (5, 2), mode=("wrap", "nearest")) * 10
    r, g, b, i = np.moveaxis(uniform_filter(colour, (5, 3, 1), mode=("wrap", "nearest", "nearest")) + 1, 2, 0)
    # paint has a strong colour. asphalt and concrete are grey, gravel is a warm light grey, grass is yellow or green.
    paint = (g / r < 0.8) | (g / r > 1.15)
    paved, stones = paint | (b / r > 0.9), ~paint & (b / r > 0.8) & (b / r <= 0.9)
    middle = colour.shape[1] // 2
    for sign, name in ((-1, "left"), (1, "right")):
        wall, apron, loose = np.zeros(n), np.zeros(n), np.zeros(n)
        for k in range(n):
            first = half[k] + STRIP
            hard = (crowd[k, cells.shape[1] // 2 :] if sign > 0 else crowd[k, cells.shape[1] // 2 - 1 :: -1]) >= 4
            there = np.flatnonzero(hard) / 2
            there = there[there > first + 0.3]
            wall[k] = there[0] if len(there) else FAR
            side = slice(middle, None) if sign > 0 else slice(middle - 1, None, -1)
            open_ = ~paved[k, side][int(first * 4) :]
            edge = np.flatnonzero(uniform_filter1d(open_.astype(float), 6, origin=-3) > 0.9)
            apron[k] = edge[0] / 4 if len(edge) else FAR
            band = stones[k, side][int((first + apron[k]) * 4) : int(max(wall[k], first + apron[k] + 1) * 4)]
            loose[k] = band.mean() if len(band) else 0
        wall = median_filter(wall, 15, mode="wrap")
        apron, loose = median_filter(np.minimum(apron, FAR), 11, mode="wrap"), median_filter(loose, 15, mode="wrap") > 0.5
        np.savez(CACHE / f"verge-{name}.npz", wall=wall, apron=apron, loose=loose)
        w = lap(wall)
        print(name, "walls", [(int(k), round(float(w[k]), 1)) for k in simple(w, 1.5)])
        a, l = lap(apron), lap(loose) > 0.5
        print(name, "aprons", [(int(k), round(float(a[k]), 1), int(l[k])) for k in simple(np.minimum(a, 40), 1.5)])
