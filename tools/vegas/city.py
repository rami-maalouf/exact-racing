# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.15,<2", "opencv-python-headless", "rasterio>=1.4,<2"]
# ///
"""The city around the Las Vegas circuit, from the laser points of 2022 (USGS 3DEP, public domain).

Run uv run tools/vegas/survey.py first, then uv run tools/vegas/city.py. Every building becomes a stack of
prisms: the outline of each terrace, from the roof below it to its own height. Palms and other trees near the
road become points. writes deck/circuits/vegas/city.js in the frame of the game, in decimetres."""

import json
import os
import re
from pathlib import Path

import cv2
import numpy as np
import rasterio
from scipy import ndimage

REPO = Path(__file__).resolve().parents[2]
ROOT = Path(os.environ.get("VEGAS", REPO / "artifacts/vegas"))
FRAME = json.loads((REPO / "tools/vegas/frame.json").read_text())
WEST, NORTH = 663700, 3999900
# what deck/circuits/vegas/landmarks.js builds with its own shape: the middle in the game, how far it reaches, and how
# high above the ground a house may still stand there.
OWN = [(23, -1401, 95, 0), (-868, -406, 34, 26), (-525, -994, 90, 26)]
CELL = 25  # metres from one height of the ground to the next


def heights():
    """the highest laser point of each square metre. a gap takes the highest neighbour."""
    kept = ROOT / "top-1m.npy"
    if kept.exists():
        return np.load(kept)
    cloud = np.load(ROOT / "points-2022.npz")
    x, y, z = cloud["points"].T
    # the survey calls everything higher than 795 metres noise, and with it the roofs of the two highest towers.
    good = (cloud["kind"] != 7) & (z < 840)
    top = np.full((2900, 2500), -np.inf, "f4")
    np.maximum.at(top, (np.minimum(2899, (2900 - y[good]).astype(int)), np.minimum(2499, x[good].astype(int))), z[good])
    for _ in range(4):
        top = np.where(np.isinf(top), cv2.dilate(top, np.ones((3, 3))), top)
    np.save(kept, top)
    return top


def terraces(top, inside, base, found, small):
    """cut one part of a building into its lowest roof and what stands on it."""
    high = top[inside]
    if high.size < small:
        return
    steps = np.histogram(high, np.arange(high.min(), high.max() + 4, 2))
    wide = np.flatnonzero(steps[0] >= max(0.1 * high.size, 0.5 * small))
    low = steps[1][wide[0]] if len(wide) else np.median(high) - 1
    roof = float(np.median(high[(high >= low) & (high < low + 2.5)]))
    found.append((inside, base, roof))
    rest = cv2.morphologyEx((inside & (top > roof + 3.2)).astype("u1"), cv2.MORPH_OPEN, np.ones((5, 5)))
    parts, count = ndimage.label(rest)
    for i, box in enumerate(ndimage.find_objects(parts), 1):
        own = parts[box] == i
        if own.sum() >= small:
            whole = np.zeros_like(inside)
            whole[box] = own
            terraces(top, whole, roof, found, small)


def road():
    """the lap in metres of the survey picture: x to the east, y to the south, and the height."""
    text = (REPO / "deck/survey/vegas.js").read_text()
    rows = np.array([int(v) for v in re.findall(r"-?\d+", text[text.index("= [") :])]).reshape(-1, 5)
    return rows[:, 0] / 1000, rows[:, 1] / 1000, rows[:, 2] / 1000, rows[:, 3] / 100


def floor(ground, at, height, half):
    """the ground as a coarse grid. it stays below the road, whose own edge covers the gap."""
    soft = cv2.GaussianBlur(ground, (0, 0), 6)
    rows, wide = ground.shape[0] // CELL + 1, ground.shape[1] // CELL + 1
    y, x = np.mgrid[:rows, :wide] * CELL
    mesh = soft[np.minimum(y, ground.shape[0] - 1), np.minimum(x, ground.shape[1] - 1)]
    # a cell that the road crosses pulls all four of its corners down.
    for r in range(rows):
        for c in range(wide):
            far = np.hypot(*(at - [c * CELL, r * CELL]).T)
            close = far < half + 1.5 * CELL
            if close.any():
                mesh[r, c] = min(mesh[r, c], height[close].min() - 0.5)
    return np.round((mesh - 600) * 10).astype(int)


def picture(ground, away, solid, x0, z0):
    """the ground at night from above: the colours of the picture of 2024 in the light of street lamps and doors."""
    tiles = []
    for part in ("ne", "se"):
        with rasterio.open(ROOT / f"air-2024-{part}.tif") as src:
            tiles.append((src.read([1, 2, 3]).transpose(1, 2, 0), src.transform))
    land = np.zeros((*ground.shape, 3), "f4")
    for data, spot in tiles:
        to = np.float32([[spot.a, 0, spot.c - WEST], [0, -spot.e, NORTH - spot.f]])
        part = cv2.warpAffine(data, to, ground.shape[::-1], flags=cv2.INTER_AREA)
        land = np.where(part.max(-1, keepdims=True) > 0, part, land)
    land = (land / 255) ** 2.2
    random = np.random.default_rng(7)
    lamps = np.zeros(ground.shape, "f4")
    for r in range(0, ground.shape[0] - 42, 42):
        for c in range(0, ground.shape[1] - 42, 42):
            y, x = r + random.integers(42), c + random.integers(42)
            if not solid[y, x]:
                lamps[y, x] = random.uniform(0.4, 1)
    lamps = 600 * cv2.GaussianBlur(lamps, (0, 0), 7) + 300 * cv2.GaussianBlur(lamps, (0, 0), 16) * 2
    doors = np.exp(-cv2.distanceTransform(1 - solid, cv2.DIST_L2, 5) / 9)
    lap = np.exp(-away / 16)
    light = 0.05 + 0.55 * lamps[..., None] * [1, 0.78, 0.5] + 0.5 * doors[..., None] * [1, 0.72, 0.46] + 0.8 * lap[..., None]
    seen = np.clip(land * light * 0.9, 0, 1) ** (1 / 2.2)
    small = cv2.resize(seen[..., ::-1].astype("f4"), None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA)
    cv2.imwrite(str(REPO / "deck/circuits/vegas-ground.webp"), (small * 255 + 0.5).astype("u1"), [cv2.IMWRITE_WEBP_QUALITY, 45])


def main():
    top = heights()
    with rasterio.open(ROOT / "ground-2022.tif") as src:
        ground = src.read(1)
    ground = np.where(ground < 500, np.median(ground[ground > 500]), ground)
    top = np.where(np.isfinite(top), top, ground)
    x0, z0 = (WEST - FRAME["east"]) * FRAME["scale"], (FRAME["north"] - NORTH) * FRAME["scale"]
    x, z, height, half = road()
    # how far each square metre lies from the paint of the road.
    paint = np.ones(top.shape, "u1")
    at = np.stack([(x - x0) / FRAME["scale"], (z - z0) / FRAME["scale"]], 1)
    for i, wide in enumerate(half):
        cv2.line(paint, *(tuple(map(int, at[k % len(at)])) for k in (i, i + 1)), 0, int(2 * wide) + 1)
    away = cv2.distanceTransform(paint, cv2.DIST_L2, 5)

    solid = ((top - ground > 5) & (away > 3)).astype("u1")
    # a palm or a mast is thin, a roof is not.
    solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    solid = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, np.ones((3, 3)))
    # leaves let the laser through, so their heights jump from metre to metre.
    rough = cv2.blur(np.abs(top - cv2.medianBlur(top, 5)), (11, 11))
    parts, count = ndimage.label(solid)
    found = []
    for i, box in enumerate(ndimage.find_objects(parts), 1):
        grown = tuple(slice(max(0, s.start - 2), s.stop + 2) for s in box)
        own = parts[grown] == i
        near = away[grown][own].min()
        small = 60 if near < 90 else 150 if near < 400 else 350
        if own.sum() < small or near > 1100 or (
            rough[grown][own].mean() > 1.1 and np.median((top - ground)[grown][own]) < 20
        ):
            continue
        stack = []
        terraces(top[grown], own, float(np.percentile(ground[grown][own], 5)) - 2, stack, small)
        for inside, base, roof in stack:
            for line in cv2.findContours(inside.astype("u1"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0]:
                line = cv2.approxPolyDP(line, 1.6 if near < 200 else 3, True)[:, 0]
                if len(line) < 3 or cv2.contourArea(line) < small * 0.7:
                    continue
                line = (line + [grown[1].start + 0.5, grown[0].start + 0.5]) * FRAME["scale"] + [x0, z0]
                if any(np.hypot(*(line.mean(0) - [ox, oz])) < reach and roof - stack[0][1] > most for ox, oz, reach, most in OWN):
                    continue
                found.append((near, base, roof, line))
    print(len(found), "prisms", sum(len(f[3]) for f in found), "corners")

    picture(ground, away, solid, x0, z0)
    mesh = floor(ground, at, height, half)

    # thin things from 4 to 24 metres high beside the road: most of them are palms.
    thin = cv2.morphologyEx(top, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    tip = (top == cv2.dilate(top, np.ones((7, 7)))) & (thin > 3.5) & (top - ground > 4.5) & (top - ground < 24) & (away > 4) & (away < 70) & (solid == 0)
    trees = [(c * FRAME["scale"] + x0, r * FRAME["scale"] + z0, ground[r, c], top[r, c] - ground[r, c]) for r, c in np.argwhere(tip)]
    print(len(trees), "trees")
    np.save(ROOT / "trees.npy", trees)

    tenth = lambda v: int(round(10 * v))
    rows = [[tenth(base), tenth(roof), *(tenth(v) for v in line.ravel())] for near, base, roof, line in sorted(found, key=lambda f: f[0])]
    out = REPO / "deck/circuits/vegas/city.js"
    out.write_text("// made by tools/vegas/city.py from the laser survey of 2022 (USGS 3DEP, public domain). in decimetres.\n"
        "// each building part: the height of its foot, the height of its roof, then x and z of its corners.\n"
        "export const blocks = " + json.dumps(rows, separators=(",", ":")).replace("],[", "],\n[") + ";\n"
        "// a tree or a palm: x, z, the ground and its own height.\nexport const trees = "
        + json.dumps([[tenth(v) for v in t] for t in trees], separators=(",", ":")) + ";\n"
        "// the ground each 25 metres, in rows from north to south: where the first row starts, how many metres apart, how\n"
        "// many in a row, and the heights in decimetres above 600 metres.\nexport const ground = "
        + json.dumps(dict(x=round(x0, 2), z=round(z0, 2), step=round(CELL * FRAME["scale"], 4), wide=mesh.shape[1], heights=mesh.ravel().tolist()), separators=(",", ":")) + ";\n")
    print(out.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
