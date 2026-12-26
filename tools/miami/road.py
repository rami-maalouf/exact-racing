# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Trace the road of Miami and write deck/survey/miami.js.

Run uv run tools/miami/survey.py first. A white line marks both sides of the whole lap. The laser of February 2024 sees
it as bright paint beside dark asphalt, also in the shade and below the motorway, so the edges and the heights come
from the same points. The picture of 2025 is the check: it shows the same lines."""

import json
import os
import sys
from functools import cache
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from scipy.ndimage import binary_dilation, correlate1d, map_coordinates, median_filter, minimum_filter, uniform_filter1d
from scipy.signal import savgol_filter

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1] / "silverstone"))
from strip import even, normals, path, soft, strip, unroll

ROOT = HERE.parents[2]
CACHE = Path(os.environ.get("MIAMI", ROOT / "artifacts/miami"))
BOX = (574700, 2870000)  # the corner that the laser points count from
LAP = 5412  # metres, fia
STRIPE = (576220.6, 2871456.0)  # the painted control line. the start line lies 158 m on (57 laps less 308.326 km)
SMOOTH = 45  # metres of road behind each point of the plan. a cubic keeps the tight corners
STEP, WIDE = 0.1, 20


def lay(line):
    """the picture unrolled along a line: colour at (metre of the lap, distance to the right)."""
    d = np.arange(-WIDE, WIDE + STEP / 2, STEP)
    right = normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    with rasterio.open(CACHE / "air-2025.tif") as file:
        at, bands = file.transform, file.read([1, 2, 3])
    place = [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5]
    return np.stack([map_coordinates(b, place, order=1) for b in bands], 2).astype(float), d


def outline():
    """the open outline with the parts that follow the picture."""
    ring = json.loads((CACHE / "us-2022.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    ring = np.stack(Transformer.from_crs(4326, 26917, always_xy=True).transform(*np.array(ring).T), 1)
    ring = ring[:-1] if np.allclose(ring[0], ring[-1]) else ring
    for part in map(np.array, ROUTE):
        a, b = (np.argmin(np.hypot(*(ring - part[k]).T)) for k in (0, -1))
        ring = np.vstack([ring[:a], part, ring[b + 1 :]])
    return even(ring)[0]


@cache
def cloud():
    """the laser points around the lap: ground with its brightness, and what stands up to 1.6 metres high."""
    with np.load(CACHE / "points-2024.npz") as file:
        place, kind, shine = file["points"], file["kind"], file["shine"]
    cell = (place[:, :2] // 10).astype(int)
    near = np.zeros(cell.max(0) + 1, bool)
    near[tuple(((outline() - BOX) // 10).astype(int).T)] = True
    kept = binary_dilation(near, iterations=4)[tuple(cell.T)]
    place, soil, shine = place[kept].astype(float) + (*BOX, 0), kind[kept] == 2, shine[kept].astype(float)
    # the height above the lowest ground within two metres.
    cell = ((place[:, :2] - BOX) // 2).astype(int)
    low = np.full(cell.max(0) + 1, np.inf)
    np.minimum.at(low, tuple(cell[soil].T), place[soil, 2])
    high = place[:, 2] - minimum_filter(low, 3)[tuple(cell.T)]
    return place[soil], shine[soil], place[~soil & (high > 0.4) & (high < 1.6)]


def painted(line, laser):
    """how much each spot beside the line looks like paint, from 0 to 1, in the picture or in the laser."""
    if laser:
        place, shine, _ = cloud()
        look = strip(line, place[:, :2], shine, WIDE + STEP / 2, STEP, (1.5, 3))
        dark = np.median(look[:, 170:231], 1)[:, None]
        return np.clip((look - dark) / 1200 - 0.3, 0, 1)
    look, d = lay(line)
    # colour and light count against the asphalt in the middle of the same metre, so a shadow does no harm.
    grey = median_filter(np.median(look[:, abs(d) < 3], 1), (9, 1), mode="wrap")
    change = np.log((look + 6) / (grey[:, None] + 6))
    light = change.mean(2)
    colour = np.ptp(change, 2) - 0.5 * np.clip(-light, 0, None)  # shade is a little blue
    paint = np.maximum(np.clip(colour / 0.45, 0, 1), np.clip((light - 0.12) / 0.4, 0, 1))
    return paint


def edges(line, slope, laser=True):
    """distance of the left and the right edge of the road at each metre. slope is the largest step of
    an edge from one metre to the next, in tenths of a metre."""
    paint = painted(line, laser)
    paint = uniform_filter1d(paint, 5, axis=0, mode="wrap")
    d = np.linspace(-WIDE, WIDE, paint.shape[1])
    total = np.pad(paint, ((0, 0), (1, 0))).cumsum(1)
    column = np.arange(len(d))

    def mean(a, b):
        lo, hi = (np.clip(column + round(m / STEP), 0, len(d)) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    right = normals(line, 4) @ [1, 1j]
    bend = np.angle(np.roll(right, -4) / np.roll(right, 4)) / 8
    reach = np.minimum(14, 0.9 / np.maximum(abs(bend), 0.001))[:, None]
    crossed = abs(total[:, :-1] - total[:, len(d) // 2, None]) * STEP
    # no edge lies behind a wall.
    _, s, away = unroll(line, cloud()[2][:, :2], 12)
    found = []
    for side in (-1, 1):
        wall = np.full(len(line), 12.0)
        front = side * away > 3
        np.minimum.at(wall, np.rint(s[front]).astype(int) % len(line), side * away[front])
        wall = np.minimum(reach, median_filter(wall, 9, mode="wrap")[:, None])
        road, stripe = (mean(-2.2, -0.15), mean(0.1, 0.7)) if side > 0 else (mean(0.15, 2.2), mean(-0.7, -0.1))
        score = stripe - 1.5 * road - 0.35 * np.clip(crossed - 0.6, 0, 4)
        score = np.where((side * d > 3) & (side * d < wall), score, -3)
        edge = d[path(score, slope)]
        for a, b, where in HIDDEN:
            if where in (side, 0):
                edge[a : b + 1] = np.linspace(edge[a], edge[b], b + 1 - a)
        found.append(edge)
    return found


# the open outline cuts turn 1 and lies 15 m beside the long straight. these parts follow the picture.
ROUTE = [
    [(576446, 2871320), (576492, 2871292), (576536, 2871264), (576552, 2871252), (576559, 2871236), (576552, 2871220),
     (576528, 2871198), (576510, 2871184), (576496, 2871168), (576491, 2871150), (576492, 2871132)],
    [(577095, 2871351), (577104, 2871364), (577110, 2871378), (577102, 2871387), (577088, 2871396), (577088, 2871405),
     (577092, 2871425), (577097, 2871450), (577104, 2871470), (577105, 2871482), (577098, 2871491), (577088, 2871494),
     (577068, 2871495), (577005, 2871496), (576951, 2871498), (576780, 2871503), (576685, 2871507), (576564, 2871509),
     (576396, 2871515), (576274, 2871520), (576090, 2871527), (575926, 2871533), (575815, 2871537), (575797, 2871533),
     (575786, 2871520), (575790, 2871507), (575804, 2871494), (575828, 2871478)],
]
# metres of the lap without a line: the streets that cross it, the ways in and out of the pits, trees, and two ramps
# above the road. the edge runs straight on there. -1 is the left side, 1 the right, 0 both.
HIDDEN = [
    (455, 478, 1), (2752, 2832, -1), (2750, 2818, 1), (3506, 3530, 0), (3634, 3660, 0), (4010, 4062, 0), (4674, 4692, -1),
    (4734, 4762, -1), (5092, 5118, 1),
]


def begin(line):
    """the lap starts at the painted stripe."""
    return np.roll(line, -np.argmin(np.hypot(*(line - STRIPE).T)), 0)


def trace():
    line = begin(outline())
    for turn in range(6):
        left, right = edges(line, 4 if turn < 3 else 7)
        line = savgol_filter(line + normals(line) * soft((left + right) / 2, 3)[:, None], SMOOTH, 3, axis=0, mode="wrap")
        line = begin(even(line)[0])
    return line


def heights(line, half):
    """height of the centre and rise to the right, from the ground points of the laser on the road."""
    place, *_ = cloud()
    kept, s, d = unroll(line, place[:, :2], 20)
    s, z, count = np.rint(s).astype(int) % len(line), place[kept, 2], len(line)
    inside = good = abs(d) < half[s] - 0.3
    near = np.arange(-15, 16)
    # a plane for each metre, through the points of about ten metres around it. a ramp hides some metres of the
    # road from the laser. the plane knows the slope along the road, so it does not bend beside such a gap.
    for _ in range(4):
        add = lambda values, power: correlate1d(
            np.bincount(s[good], values[good], count), np.exp(-0.02 * near**2) * near**power, mode="wrap"
        )
        left = [[add(d ** (i + j), a + b) for j, b in ((0, 0), (0, 1), (1, 0))] for i, a in ((0, 0), (0, 1), (1, 0))]
        right = [add(z, 0), add(z, 1), add(z * d, 0)]
        plane = np.linalg.solve(np.array(left).transpose(2, 0, 1), np.array(right).T[..., None])[..., 0]
        off = abs(z - plane[s, 0] - plane[s, 2] * d)
        good = inside & (off < 0.12)
    seen = np.bincount(s[good], minlength=count)
    print(f"laser: {np.median(off[good]):.3f} m from the plane of the road, {np.median(seen):.0f} points a metre, {(seen < 5).sum()} m with less than 5")
    return plane[:, 0], plane[:, 2]


if __name__ == "__main__":
    line = trace()
    left, right = edges(line, 7)
    np.savez(CACHE / "trace.npz", line=line, left=left, right=right)
    half = soft((right - left) / 2, 2)
    height, slope = heights(line, half)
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
    (ROOT / "deck/survey/miami.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(CACHE / "road.npz", line=line, left=left, right=right, half=half, height=height, slope=slope, along=along, scale=scale)
    middle = abs(left + right) / 2
    seen = edges(line, 7, laser=False)
    # a picture from the air is not laid as well as the laser: take out how far it lies beside it over 100 metres.
    for name, a, b in (("left", left, seen[0]), ("right", right, seen[1])):
        away = b - a - median_filter(b - a, 100, mode="wrap")
        print(f"{name} edge in the picture: {np.median(abs(b - a)):.2f} m beside the laser, half of it within {np.median(abs(away)):.2f} m of its own mean")
    print(f'"miami": {{"crs": 26917, "east": {float(x[0])!r}, "north": {float(y[0])!r}, "scale": {scale:.7f}}},')
    print(f"traced {length:.1f} m, {count} stations, width {2 * half.min():.1f} to {2 * half.max():.1f} m")
    print(f"the line is {np.quantile(middle, 0.95):.2f} m from the middle of the paint at 95%, {middle.max():.2f} m at most")
    print(f"height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
