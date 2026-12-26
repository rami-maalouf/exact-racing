# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "pillow>=11,<12"]
# ///
"""Trace the road of Monza and write deck/survey/monza.js.

Run uv run tools/monza/survey.py first. The picture of 2024 shows the new black asphalt with a white line on both
sides, and the 1 m laser model of the ministry gives the heights. Both are cc by 4.0. Below the old banking the
laser saw no road for 26 m: height and crossfall are carried across from both sides there."""

import importlib.util
import json
import os
import sys
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from scipy.interpolate import CubicSpline
from scipy.ndimage import grey_closing, map_coordinates, maximum_filter, minimum_filter1d
from scipy.spatial import cKDTree

TOOLS = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(TOOLS / "silverstone"), str(TOOLS)]
from strip import even, normals, path, soft

DATA = Path(os.environ.get("LAND") or TOOLS.parent / "artifacts/land") / "monza"
ZONE = 32632
LAP = 5793  # metres, fia
STRIPE = (521890.7, 5051443.9)  # the control line. it was not painted again yet, but its band shows. the start line is 309 m on, says the fia
BANKING = (522547.3, 5052398.1)  # the old banking crosses above the road here
CROSSED = 14  # metres of road before and after this place that the picture and the laser do not see
TUNNEL = (521934.6, 5051893.8)  # the ground model leaves the road out above this tunnel. the last echo has it
TREES = [(522930.9, 5052690.0)]  # a tree hides the left line here
WOOD = (522650.0, 5052495.0)  # the middle of the straight between turn 7 and turn 8
HILL = 70  # waves of the height that are shorter than this many metres are noise
LINE = 0.15  # metres, the width of the white line
STEP, WIDE = 0.1, 14
# edges without a painted line, east and north, read from the picture.
DRAWN = json.loads((Path(__file__).parent / "edges.json").read_text())


TO_ZONE = Transformer.from_crs(4326, ZONE, always_xy=True)


def part(name):
    spec = importlib.util.spec_from_file_location(name.replace("/", "_"), TOOLS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


suzuka = part("suzuka/road")


class Ground:
    """the cells of the laser model as they came, in degrees."""

    def __init__(self, name):
        self.data = np.load(DATA / f"{name}.npy")
        self.head = json.loads((DATA / f"{name}.json").read_text())

    def beside(self, line, reach):
        """the cells within a reach of the line, east and north, and their heights."""
        west, north, step = (self.head[k] for k in ("west", "north", "step"))
        # only the cells beside the road: the whole grid has twenty millions.
        lon, lat = TO_ZONE.transform(*line.T, direction="INVERSE")
        band = np.zeros(self.data.shape, bool)
        band[((north - lat) / step).astype(int), ((lon - west) / step).astype(int)] = True
        rows, columns = np.nonzero(maximum_filter(band, 2 * round(reach / 0.75) + 1))
        points = np.stack(TO_ZONE.transform(west + (columns + 0.5) * step, north - (rows + 0.5) * step), 1)
        near = np.isfinite(cKDTree(line).query(points, distance_upper_bound=reach)[0])
        return points[near], self.data[rows, columns][near].astype(float)


class Road(Ground):
    """the ground model, with the last echo above the tunnel."""

    def beside(self, line, reach):
        (points, ground), (_, last) = super().beside(line, reach), Ground("last").beside(line, reach)
        return points, np.where(np.hypot(*(points - TUNNEL).T) < 40, last, ground)


def look(line, picture, wide=WIDE, step=STEP):
    """the picture unrolled along the line, and the distance of each column to the right."""
    bands, at = picture
    d = np.arange(-wide, wide, step) + step / 2
    right = normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    place = [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5]
    return np.stack([map_coordinates(band, place, order=1, mode="nearest") for band in bands], -1).astype(float), d


def edges(line, picture, least=3.2, slope=4):
    """distance of the outer side of the white line on the left and right, and how clear it is."""
    colour, d = look(line, picture)
    # grass and the painted strips are dark in one of the three colours, the white line in none.
    light = np.log(np.maximum(colour.min(-1), 8))
    # a tree or a stand lays its shadow over the road, so each place counts against the asphalt around it.
    light -= soft(np.quantile(light[:, abs(d) < least + 1.5], 0.4, axis=1), 2)[:, None]
    light = soft(light, 1.5)
    total = np.pad(light, ((0, 0), (1, 0))).cumsum(1)

    def mean(a, b):
        column = np.arange(light.shape[1])
        lo, hi = (np.clip(column + round(m / STEP), 0, light.shape[1]) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    found = []
    for name, side in (("left", -1), ("right", 1)):
        inside = mean(-1.4, -0.4) if side > 0 else mean(0.4, 1.4)
        paint = np.clip((mean(-0.15, 0.15) - inside) / 0.35, -0.5, 1)
        # behind the white line lie pale kerbs and other lines. the first line from the middle is the edge.
        ahead = np.where(side * d > least, soft(np.clip(paint, 0, 1), 4), 0)[:, ::side]
        first = np.pad(np.maximum.accumulate(ahead, axis=1), ((0, 0), (6, 0)))[:, : len(d)][:, ::side]
        score = np.where(side * d > least, paint - first - 0.4 * abs(inside), -5)
        clear = np.zeros(len(line), bool)
        for points in DRAWN[name]:
            at, beside = suzuka.drawn(line, np.array(points))
            score[at] = np.where(abs(d - beside[:, None]) < STEP, 3, score[at])
            clear[at] = True
        best = path(score, slope)
        sure = paint[np.arange(len(line)), best]
        # a van, a gantry or a shadow can hide the paint. there the edge goes straight on between its clear neighbours.
        at, clear = np.arange(len(line)), clear | (minimum_filter1d(sure, 7, mode="wrap") > 0.3)
        found += [np.interp(at, at[clear], (d[best] + side * LINE / 2)[clear], period=len(line)), sure]
    return found


def waves(line):
    """the straights are not quite straight. towards the banking the road bends three metres aside and back, and the
    laser shows the same bend between the banks on both sides."""
    near = np.hypot(*(line - BANKING).T)
    return np.minimum(suzuka.waves(line), np.clip(near, 150, 300))


def seen(line):
    """no weight for the places where a bridge or a tree hides an edge."""
    hidden = np.hypot(*(line - BANKING).T) < CROSSED
    for tree in TREES:
        hidden |= np.hypot(*(line - tree).T) < 18
    return np.where(hidden, 1e-6, 1.0)


def trace(picture):
    route = json.loads((DATA / "it-1922.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    line, length = even(np.array(list(TO_ZONE.itransform(p[:2] for p in route[:-1]))))
    # the open outline lies some metres beside the road.
    for turn, (least, slope) in enumerate(((0.6, 9), (0.6, 9), (1.5, 9), (3.2, 5), *4 * [(3.2, 4)])):
        left, _, right, _ = edges(line, picture, least, slope)
        middle = (soft(left, 2) + soft(right, 2)) / 2
        moved = line + normals(line) * middle[:, None]
        # the solver loses metres in coordinates of millions of metres, so they count from the stripe.
        line, length = even(suzuka.stiff(moved - STRIPE, waves(line), seen(line)) + STRIPE)
        away = np.sort(abs(middle))
        print(f"turn {turn}: {length:.1f} m, the line moved {away.mean():.3f} m on average, {away[int(0.95 * len(away))]:.2f} m at 95%, {away[-1]:.2f} m at most", flush=True)
    return line


if __name__ == "__main__":
    with rasterio.open(DATA / "air.tif") as file:
        picture = file.read(), file.transform
    line = trace(picture)
    left, sure_left, right, sure_right = edges(line, picture)
    n, hidden = len(line), np.flatnonzero(seen(line) < 1)
    clear = np.setdiff1d(np.arange(n), hidden)
    half = (right - left) / 2
    half[hidden] = np.interp(hidden, clear, half[clear], period=n)
    half = soft(half, 3)
    # in the wood the shade hides the lines in places. the road does not get narrower there.
    wood = np.hypot(*(line - WOOD).T) < 430
    half = np.where(wood, np.maximum(half, soft(grey_closing(half, 140, mode="wrap"), 8)), half)

    # the lap starts at the stripe.
    start = cKDTree(line).query(STRIPE)[1]
    line, half, left, right, sure_left, sure_right = (np.roll(a, -start, 0) for a in (line, half, left, right, sure_left, sure_right))
    suzuka.HILL = HILL
    below = int(cKDTree(line).query(BANKING)[1])
    height, slope = suzuka.heights(line, half, Road("ground"), [(below - CROSSED, below + CROSSED)])

    # its line in space has the official length.
    plan = np.hypot(*np.diff(np.vstack([line, line[:1]]), axis=0).T)
    rise = np.diff(np.r_[height, height[0]])
    scale = 1.0
    for _ in range(5):
        scale *= LAP / np.hypot(plan * scale, rise).sum()
    s, count = np.r_[0, np.cumsum(np.hypot(plan * scale, rise))], round(LAP / 2)
    pick = lambda values: CubicSpline(s, np.r_[values, values[:1]], bc_type="periodic")(np.arange(count) * s[-1] / count)
    x, z = pick((line[:, 0] - line[0, 0]) * scale), pick((line[0, 1] - line[:, 1]) * scale)
    rows = np.stack([x * 1000, z * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4], 1)
    text = ",\n".join("  " + ", ".join(str(int(v)) for v in row) for row in np.rint(rows))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    (TOOLS.parent / "deck/survey/monza.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(DATA / "road.npz", line=line, s=s[:-1], half=half, height=height, slope=slope, left=left, right=right, scale=scale)
    print(f'"monza": {{"crs": {ZONE}, "east": {float(line[0, 0])!r}, "north": {float(line[0, 1])!r}, "scale": {scale:.7f}}},')
    print(f"traced {plan.sum():.1f} m, {count} stations, the banking crosses at {below} m, {height[below]:.2f} m high")
    print(f"the line is {np.quantile(abs(left + right) / 2, 0.95):.2f} m from the middle of the paint at 95%, {abs(left + right).max() / 2:.2f} m at most")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
    for name, sure in (("left", sure_left), ("right", sure_right)):
        print(f"{name}: the white line is clear on {np.mean(sure > 0.5):.0%} of the lap, unclear near", sorted(set((np.flatnonzero(sure <= 0.3) // 10 * 10).tolist())))
