# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.14,<2"]
# ///
"""Read the turquoise paint beside the road of Miami from the picture of November 2025.

Run uv run tools/miami/survey.py first. It writes deck/survey/miami-paint.js: for each side of the lap the stretches
with paint, as rows of metres after the line, the inner and the outer edge from the middle of the road."""

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_closing, grey_closing, label, map_coordinates, median_filter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from survey import FRAMES

DATA = Path(os.environ.get("MIAMI", ROOT / "artifacts/miami"))
LEFT, TOP, STEP = 575047.8, 2872600.2, 0.3  # the corner of the picture
OUT = np.arange(0, 60.01, 0.25)
SPLIT = (5140, 5300)  # the way into the pits runs between two painted fields

# here barriers and letters lie on the paint in the picture. it goes on below them to the wall.
WHOLE = {-1: [(396, 520)], 1: [(388, 456), (1470, 1690), (3482, 3512), (4906, 4950)]}


def unrolled(road, side):
    frame = FRAMES["miami"]
    x = road[:, 0, None] + side * OUT * np.cos(road[:, 2])[:, None]
    z = road[:, 1, None] + side * OUT * np.sin(road[:, 2])[:, None]
    column = (x / frame["scale"] + frame["east"] - LEFT) / STEP - 0.5
    row = (TOP - frame["north"] + z / frame["scale"]) / STEP - 0.5
    picture = np.asarray(Image.open(DATA / "air-2025.tif"))[..., :3]
    return np.stack([map_coordinates(picture[..., k].astype(float), [row, column], order=1) for k in range(3)], -1)


def fields(road, side):
    r, g, b = np.moveaxis(unrolled(road, side), -1, 0)
    painted = median_filter(((b - r > 38) & (g - r > 28)).astype("u1"), (5, 3)) > 0
    found = np.full((len(road), 2, 2), np.nan)
    for i, (half, wall) in enumerate(zip(road[:, 3], road[:, 4 if side < 0 else 5])):
        inside = (OUT > half + 0.15) & (OUT < min(wall, 60) + 0.4)
        # white letters and marks lie in the paint.
        gap = 7 if SPLIT[0] < i < SPLIT[1] else 23
        names, count = label(binary_closing(np.pad(painted[i, inside], 12), np.ones(gap))[12:-12])
        rows = [OUT[inside][names == k][[0, -1]] for k in range(1, count + 1) if (names == k).sum() >= 4]
        for k, (inner, outer) in enumerate(rows[:2]):
            found[i, k] = inner, outer
        if any(a < i < b for a, b in WHOLE[side]):
            found[i] = [[rows[0][0] if rows and rows[0][0] < half + 4 else half, min(wall, 60)], [np.nan, np.nan]]
    # the shadow of a foot bridge and parked barriers cut into the outer edge beside the way into the pits.
    part = found[SPLIT[0] : SPLIT[1], :, 1]
    part[:] = np.where(np.isnan(part), part, grey_closing(np.nan_to_num(part), (45, 1)))
    return found


def stretches(found, tolerance=0.35):
    """each painted stretch as few rows, straight between them."""
    names, count = label(binary_closing(~np.isnan(found[:, 0]), np.ones(9)))
    for k in range(1, count + 1):
        at = np.flatnonzero((names == k) & ~np.isnan(found[:, 0]))
        if len(at) < 8:
            continue
        edges = np.stack([median_filter(found[at, c], 15, mode="nearest") for c in (0, 1)], 1)
        keep, stack = {0, len(at) - 1}, [(0, len(at) - 1)]
        while stack:
            a, b = stack.pop()
            if b - a < 2:
                continue
            t = (at[a : b + 1, None] - at[a]) / (at[b] - at[a])
            off = (abs(edges[a : b + 1] - edges[a] - t * (edges[b] - edges[a])) / (1 + 0.05 * edges[a : b + 1])).max(1)
            worst = int(off.argmax())
            if off[worst] > tolerance:
                keep.add(a + worst)
                stack += [(a, a + worst), (a + worst, b)]
        yield [[int(at[i]), *(round(float(v), 1) for v in edges[i])] for i in sorted(keep)]


if __name__ == "__main__":
    code = """const { circuit } = await import("./tools/courses.js"), t = circuit("miami"), rows = [];
      for (let s = 0; s < t.length; s++) { const p = t.at(s); rows.push([p.x, p.z, p.h, p.half, p.left.wall, p.right.wall]); }
      console.log(JSON.stringify(rows));"""
    road = np.array(json.loads(subprocess.check_output(["bun", "-e", code], cwd=ROOT)))
    text = [
        "// made by tools/miami/paint.py from the picture of the usda of november 2025. the turquoise paint beside the road: each row holds",
        "// metres after the line, and the inner and the outer edge in metres from the middle of the road.",
    ]
    for side, name in ((-1, "left"), (1, "right")):
        found = fields(road, side)
        text.append(f"export const {name} = [")
        for band in (0, 1):
            for rows in stretches(found[:, band]):
                text.append("  " + json.dumps(rows).replace(".0", "") + ",")
        text.append("];")
    file = ROOT / "deck/survey/miami-paint.js"
    file.write_text("\n".join(text) + "\n")
    print(file.relative_to(ROOT), file.stat().st_size, "bytes")
