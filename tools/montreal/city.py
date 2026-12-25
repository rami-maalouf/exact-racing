# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.2,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""The city behind the island of Montreal: plain blocks for each building that somebody on the lap can see.

Run LAND=<folder> uv run tools/montreal/city.py after tools/montreal/survey.py. The plans and the heights are measured:
they come from the open surface models of 2023 and 2024, four metres a sample. The colour of a house is a choice by its size.
deck/circuits/montreal/horizon.js draws the blocks.
"""

import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.warp import reproject
from scipy import ndimage as nd
from scipy.spatial import ConvexHull

sys.path.insert(0, str(Path(__file__).parents[1]))
import survey

DATA = survey.CACHE / "montreal"
WEST, NORTH, STEP = 297400, 5047600, 4  # the corner and the step of survey/city-*.npy
LEVELS = (13, 20, 28, 38, 50, 64, 80, 98, 118, 140, 165)  # a tower is cut into blocks at these heights
# the bridges have a builder of their own: the middle of each one and how far from it nothing is a house.
BRIDGES = [((300700, 5042800), (301167, 5042529), (302052, 5042304), (303252, 5042445)), ((301632, 5038659), (303402, 5039514), (304272, 5039949)),
           ((302937, 5039265), (303327, 5039154), (303642, 5039199)), ((301377, 5040489), (302247, 5040933), (302532, 5040879)),
           ((301700, 5036710), (302300, 5036700), (303720, 5036590), (304360, 5036500), (305300, 5036330))]
FRAME = survey.FRAMES["montreal"]


def game(e, n):
    return (np.asarray(e) * FRAME["scale"] - FRAME["east"] * FRAME["scale"], FRAME["north"] * FRAME["scale"] - np.asarray(n) * FRAME["scale"])


def smallest(points):
    """the smallest rectangle around some places: its middle, its two sides and the way of the first one."""
    hull = points[ConvexHull(points).vertices] if len(points) > 3 else points
    best = None
    for a, b in zip(hull, np.roll(hull, -1, 0)):
        way = np.arctan2(*(b - a)[::-1])
        turn = np.array([[np.cos(way), np.sin(way)], [-np.sin(way), np.cos(way)]])
        p = hull @ turn.T
        low, high = p.min(0), p.max(0)
        if best is None or np.prod(high - low + STEP) < best[0]:
            best = np.prod(high - low + STEP), turn.T @ ((low + high) / 2), high - low + STEP, way
    return best


def parts(cells):
    """a block for a group of samples, or more of them where one rectangle would cover streets."""
    if len(cells) < 6 or np.linalg.matrix_rank(cells - cells[0]) < 2:
        return []
    area, middle, sides, way = smallest(cells)
    if len(cells) * STEP * STEP > 0.7 * area or max(sides) < 24:
        return [(middle, sides, way)]
    long = np.array([np.cos(way), np.sin(way)]) if sides[0] > sides[1] else np.array([-np.sin(way), np.cos(way)])
    first = (cells - middle) @ long < 0
    return parts(cells[first]) + parts(cells[~first])


def main():
    ground, surface = (np.load(DATA / f"survey/city-{kind}.npy") for kind in ("dtm", "dsm"))
    form = rasterio.transform.from_origin(WEST, NORTH, STEP, STEP)
    red, infrared = np.zeros((2, *ground.shape), np.float32)
    with rasterio.open(DATA / "satellite.tif") as space:
        for band, out in ((1, red), (4, infrared)):
            reproject(rasterio.band(space, band), out, dst_transform=form, dst_crs="EPSG:2950", resampling=Resampling.bilinear)
    high = np.nan_to_num(np.clip(surface - ground, 0, 250))
    alive, water = infrared - red > 0.3 * (infrared + red), nd.binary_opening(infrared < 700, iterations=3)
    house = (high > LEVELS[0]) & ~water & ~(alive & (high < 26))
    n, e = np.mgrid[: ground.shape[0], : ground.shape[1]].astype(np.float32)
    n, e = NORTH - (n + 0.5) * STEP, WEST + (e + 0.5) * STEP
    for line in BRIDGES:
        for a, b in zip(np.array(line, float), np.array(line, float)[1:]):
            t = np.clip(((e - a[0]) * (b - a)[0] + (n - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), -0.05, 1.05)
            house &= np.hypot(e - a[0] - t * (b - a)[0], n - a[1] - t * (b - a)[1]) > 32
    # what stands on the two islands of the lap has its own file.
    line = survey.centre("montreal")
    house &= ~((e > line[:, 0].min() - 950) & (e < line[:, 0].max() + 420) & (n > line[:, 1].min() - 60) & (n < line[:, 1].max() + 900))

    blocks = []
    for k, level in enumerate(LEVELS):
        above = LEVELS[k + 1] if k + 1 < len(LEVELS) else 400
        label, count = nd.label(house & (high > level))
        for number, box in enumerate(nd.find_objects(label), 1):
            here = label[box] == number
            if here.sum() < 6:
                continue
            j, i = np.nonzero(here)
            tall = high[box][here]
            top = np.percentile(tall[tall <= above], 85) if (tall <= above).any() else above
            if (tall > above).mean() > 0.8:
                continue  # the next level draws nearly the same block, only higher
            cells = np.stack([WEST + (i + box[1].start + 0.5) * STEP, NORTH - (j + box[0].start + 0.5) * STEP], 1)
            foot = np.nanmedian(ground[box][here])
            blocks += [(*middle, *sides, way, foot, foot + top) for middle, sides, way in parts(cells)]
    blocks = np.array(blocks)
    print(len(blocks), "blocks")

    # who sees them: from places along the lap over the land, the trees and the other houses.
    rows = np.array([float(v) for v in (survey.ROOT / "deck/survey/montreal.js").read_text().split("[")[1].split("]")[0].strip().strip(",").split(",")]).reshape(-1, 5)
    seen = np.zeros(len(blocks))
    lay = np.nan_to_num(np.maximum(surface, ground), nan=0)
    for k in range(0, len(line), 25):
        eye, level = line[k], rows[min(k, len(rows) - 1), 2] / 1000 + 3.2
        way = blocks[:, :2] - eye
        away = np.hypot(*way.T)
        share = np.linspace(0, 1, 420)[None] ** 1.6
        r = 14 + share * np.maximum(away - 14 - blocks[:, 2:4].max(1) * 0.8 - 8, 0)[:, None]
        spot = eye + (way / away[:, None])[:, None] * r[..., None]
        j, i = ((NORTH - spot[..., 1]) / STEP).astype(int).clip(0, lay.shape[0] - 1), ((spot[..., 0] - WEST) / STEP).astype(int).clip(0, lay.shape[1] - 1)
        horizon = ((lay[j, i] - r**2 / 1.47e7 - level) / r).max(1)
        seen = np.maximum(seen, (blocks[:, 6] - away**2 / 1.47e7 - level) / away - horizon)
    blocks = blocks[seen > LEAST]
    print(len(blocks), "of them in sight")

    x, z = game(blocks[:, 0], blocks[:, 1])
    # the way of a block turns the other way in the game, because its z runs to the south.
    size, tall = blocks[:, 2] * blocks[:, 3], blocks[:, 6] - blocks[:, 5]
    luck = (np.abs(np.round(blocks[:, 0]) * 31 + np.round(blocks[:, 1]) * 17) % 97 / 97)
    tone = np.where(tall > 85, 5 + luck * 5, np.where(tall > 30, 2 + luck * 6, np.where(size > 2500, luck * 3, luck * 6))).astype(int)
    table = np.stack([x, z, blocks[:, 2] * 10, blocks[:, 3] * 10, -np.degrees(blocks[:, 4]) * 100 % 18000, blocks[:, 5] * 10, blocks[:, 6] * 10, tone], 1).round().astype("<i2")
    table = table[np.lexsort((table[:, 1], table[:, 0]))]
    out = survey.ROOT / "deck/survey/montreal-city.bin"
    out.write_bytes(table.tobytes())
    print(out.name, table.shape, out.stat().st_size, "bytes")


LEAST = 0.0008  # about a pixel of a tall screen

if __name__ == "__main__":
    main()
