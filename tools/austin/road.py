# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Trace the road of Austin and write deck/survey/austin.js.

Run uv run tools/austin/survey.py first. Both sides of the whole lap carry a painted strip, so in
the picture of 2021 (0.15 m) each edge is where grey asphalt meets white or a colour."""

import json
import os
import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from scipy.ndimage import binary_dilation, correlate1d, gaussian_filter, map_coordinates, median_filter, uniform_filter1d
from scipy.signal import savgol_filter

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "silverstone"))
from strip import even, normals, path, soft, unroll

ROOT = HERE.parents[2]
CACHE = Path(os.environ.get("AUSTIN", ROOT / "artifacts/austin"))
BOX = (630450, 3333750)  # the corner that the laser points count from
LAP = 5513  # metres, fia
STRIPE = (630782.25, 3334358.91)  # the painted control line. the start line lies 296.3 m on, 296 m says the fia
SMOOTH = 45  # metres of road behind each point of the plan. a cubic keeps the tight corners
STEP, WIDE = 0.1, 26
# where another road joins on the left, only a thin or a broken white line shows the edge: the way
# out of the pits, the short layout, and the way into the pits.
LINES = [
    [(631218.2, 3334033.5), (631226.2, 3334028.9), (631251.4, 3334019.8)],
    [(631788.5, 3334650.5), (631798.5, 3334644.4), (631815.0, 3334637.2), (631831.5, 3334630.5)],
    [(630848.8, 3334545.6), (630834.9, 3334539.7), (630766.4, 3334508.4), (630723.7, 3334489.8), (630717.3, 3334487.3)],
]


def pictures():
    """the picture of 2021, then the one of 2024 for a gap at turn 11."""
    for name in ("2021", "2024-se"):
        with rasterio.open(CACHE / f"air-{name}.tif") as file:
            yield file.read([1, 2, 3]), file.transform


def lay(files, line):
    """the pictures unrolled along a line: colour at (metre of the lap, distance to the right)."""
    d = np.arange(-WIDE, WIDE + STEP / 2, STEP)
    right = normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    looks = []
    for bands, at in files:
        place = [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5]
        looks.append(np.stack([map_coordinates(b, place, order=1) for b in bands], 2).astype(float))
    # the service draws a chequered board where it has no picture.
    void = ((looks[0] == 0) | (looks[0] == 255)).all(2)
    gap = (gaussian_filter(void.astype(float), (3, 30), mode=("wrap", "nearest")) > 0.35).any(1)
    looks[0][gap] = looks[1][gap]
    return looks[0], d


def edges(files, line, slope):
    """distance of the left and the right edge of the road at each metre. slope is the largest step of
    an edge from one metre to the next, in tenths of a metre."""
    look, d = lay(files, line)
    # colour and light count against the asphalt in the middle of the same metre, so a shadow does no harm.
    grey = median_filter(np.median(look[:, abs(d) < 3], 1), (25, 1), mode="wrap")
    change = np.log((look + 6) / (grey[:, None] + 6))
    light = change.mean(2)
    colour = np.ptp(change, 2) - 0.5 * np.clip(-light, 0, None)  # shade is a little blue
    paint = np.maximum(np.clip(colour / 0.45, 0, 1), np.clip((light - 0.12) / 0.4, 0, 1))
    known = np.concatenate([np.linspace(a, b, 200) for way in LINES for a, b in zip(way, way[1:])])
    _, s, away = unroll(line, known, WIDE)
    for row, edge in {int(a): b for a, b in zip(s, away)}.items():
        paint[row, (d < edge) & (d > edge - 1.2)] = 1
    paint = uniform_filter1d(paint, 3, axis=0, mode="wrap")
    total = np.pad(paint, ((0, 0), (1, 0))).cumsum(1)
    column = np.arange(len(d))

    def mean(a, b):
        lo, hi = (np.clip(column + round(m / STEP), 0, len(d)) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    # a road wider than the radius of its bend folds over itself, so a pocket outside turn 12 stays out.
    right = normals(line, 4) @ [1, 1j]
    bend = np.angle(np.roll(right, -4) / np.roll(right, 4)) / 8
    reach = np.minimum(20, 0.9 / np.maximum(abs(bend), 0.001))[:, None]
    crossed = abs(total[:, :-1] - total[:, len(d) // 2, None]) * STEP
    found = []
    for side in (-1, 1):
        road, strip = (mean(-2.2, -0.15), mean(0.1, 1.1)) if side > 0 else (mean(0.15, 2.2), mean(-1.1, -0.1))
        score = strip - 1.5 * road - 0.35 * np.clip(crossed - 0.6, 0, 4)
        found.append(d[path(np.where((side * d > 4) & (side * d < reach), score, -3), slope)])
    return found


def trace(files):
    outline = json.loads((CACHE / "us-2012.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    ring = np.stack(Transformer.from_crs(4326, 26914, always_xy=True).transform(*np.array(outline).T), 1)
    line, _ = even(ring[:-1])
    for turn in range(6):
        left, right = edges(files, line, 4 if turn < 3 else 7)
        line, _ = even(savgol_filter(line + normals(line) * soft((left + right) / 2, 3)[:, None], SMOOTH, 3, axis=0, mode="wrap"))
    return line


def heights(line, half):
    """height of the centre and rise to the right, from the ground points of the laser on the road."""
    with np.load(CACHE / "points-2017.npz") as file:
        ground = file["points"][np.isin(file["kind"], (2, 14))]  # 14 is a road above a culvert
    # a coarse map of the lap first: the survey holds 26 million points.
    near = np.zeros((230, 160), bool)
    near[tuple(((line - BOX) // 10).astype(int).T)] = True
    near = binary_dilation(near, iterations=3)
    ground = ground[near[tuple((ground[:, :2] // 10).astype(int).T)]]
    kept, s, d = unroll(line, ground[:, :2] + BOX, 20)
    s, z, count = np.rint(s).astype(int) % len(line), ground[kept, 2], len(line)
    inside = good = abs(d) < half[s] - 0.3
    near = np.arange(-15, 16)
    # a plane for each metre, through the points of about ten metres around it. a foot bridge hides some metres
    # of the road from the laser. the plane knows the slope along the road, so it does not bend beside such a gap.
    for _ in range(4):
        add = lambda values, power: correlate1d(
            np.bincount(s[good], values[good], count), np.exp(-0.02 * near**2) * near**power, mode="wrap"
        )
        left = [[add(d ** (i + j), a + b) for j, b in ((0, 0), (0, 1), (1, 0))] for i, a in ((0, 0), (0, 1), (1, 0))]
        right = [add(z, 0), add(z, 1), add(z * d, 0)]
        plane = np.linalg.solve(np.array(left).transpose(2, 0, 1), np.array(right).T[..., None])[..., 0]
        off = abs(z - plane[s, 0] - plane[s, 2] * d)
        good = inside & (off < 0.12)
    print(f"laser: {np.median(off[good]):.3f} m from the plane of the road")
    return plane[:, 0], plane[:, 2]


if __name__ == "__main__":
    files = list(pictures())
    line = trace(files)
    left, right = edges(files, line, 7)
    half = soft((right - left) / 2, 2)
    height, slope = heights(line, half)
    # the lap starts at the stripe and has the official length.
    start = np.argmin(np.hypot(*(line - STRIPE).T))
    line, left, right, half, height, slope = (np.roll(a, -start, 0) for a in (line, left, right, half, height, slope))
    # the official length is measured on the road, so it counts the slopes.
    along = np.linalg.norm(np.diff(np.c_[line, height], axis=0, append=[[*line[0], height[0]]]), axis=1)
    along = np.r_[0, along.cumsum()]
    length = along[-1]
    scale, count = LAP / length, round(LAP / 2)
    at = np.interp(np.arange(count) * length / count, along, np.arange(len(along)))
    pick = lambda values: np.interp(at, np.arange(len(line) + 1), np.r_[values, values[:1]])
    x, y = pick(line[:, 0]), pick(line[:, 1])
    rows = [(x - x[0]) * scale * 1000, (y[0] - y) * scale * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4]
    text = ",\n".join("  " + ", ".join(str(int(n)) for n in row) for row in np.rint(np.stack(rows, 1)))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    (ROOT / "deck/survey/austin.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(CACHE / "road.npz", line=line, left=left, right=right, half=half, height=height, slope=slope, along=along, scale=scale)
    middle = abs(left + right) / 2
    print(f'"austin": {{"crs": 26914, "east": {float(x[0])!r}, "north": {float(y[0])!r}, "scale": {scale:.7f}}},')
    print(f"traced {length:.1f} m, {count} stations, width {2 * half.min():.1f} to {2 * half.max():.1f} m")
    print(f"the line is {np.quantile(middle, 0.95):.2f} m from the middle of the paint at 95%, {middle.max():.2f} m at most")
    print(f"height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
