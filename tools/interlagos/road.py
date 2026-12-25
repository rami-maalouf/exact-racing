# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "laspy[lazrs]>=2.5,<3", "rasterio>=1.4,<2", "requests>=2.32,<3"]
# ///
"""Trace the road of Interlagos and write deck/survey/interlagos.js.

Run uv run tools/interlagos/survey.py first. A white line runs along both sides of the whole lap, and
the picture of 2020 shows it with two pixels. The heights are the laser points of 2017 on the road.
Both come from the city of São Paulo under CC BY-SA 4.0, so the table falls under it too."""

import importlib.util
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import laspy
import numpy as np
import rasterio
from pyproj import Transformer
from scipy.interpolate import CubicSpline
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

TOOLS = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(TOOLS / "silverstone"), str(TOOLS)]
from strip import even, normals, path, soft


def part(name):
    """a script of one circuit, by its path. every circuit has a road.py and a survey.py of its own."""
    spec = importlib.util.spec_from_file_location(name.replace("/", "_"), TOOLS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


survey, silverstone, suzuka = part("interlagos/survey"), part("silverstone/road"), part("suzuka/road")
ROOT, DATA = TOOLS.parent, survey.ROOT
LAP = 4309  # metres, fia
STRIPE = (326670.1, 7377597.59)  # the painted control line. the start line lies 60.0 m on in the picture, and 60 m says the fia
# where the way out of the pits joins, the left edge leaves its line slowly for the outer one. two points read from the picture.
JOIN = np.array([(327158.4, 7377494.0), (327175.0, 7377575.0)])
BRIDGE = (326756.5, 7377286.0)  # a footbridge crosses the road at turn 1 and lays its shadow beside itself
# in front of three kerbs the line is worn to a pale thread with a dark seam behind it: side, begin and end.
WORN = [(-1, (326743, 7377880), (326810, 7377940)), (-1, (326898, 7378024), (326945, 7378040)), (1, (326845, 7377705), (326794, 7377691))]
LINE = 0.17  # metres, the width of the white line
STEP, WIDE = 0.1, 13
HILL = 70  # waves of the height that are shorter than this many metres are noise. it moves 95% of the lap by 2 cm at most


def look(line, picture):
    """how much whiter than the road each place beside the line is, and its distance to the right."""
    bands, at = picture
    d = np.arange(-WIDE, WIDE, STEP) + STEP / 2
    right = normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    place = [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5]
    # grass, tarmac and the turquoise paint of the run-off are all dark in one of the three colours.
    light = np.min([map_coordinates(band, place, order=1, mode="nearest") for band in bands], 0).astype(float)
    light = np.log(np.maximum(light, 6))
    # a tree or a stand lays its shadow over the road, so each place counts against the tarmac around it.
    return light - soft(np.quantile(light[:, abs(d) < 5], 0.4, axis=1), 2)[:, None], d


def edges(line, picture, least=3.2, slope=4):
    """distance of the outer side of the white line on the left and right, and how clear it is.
    slope is the largest step of an edge from one metre to the next, in tenths of a metre."""
    light, d = look(line, picture)
    light = soft(light, 1.5)
    total = np.pad(light, ((0, 0), (1, 0))).cumsum(1)

    def mean(a, b):
        column = np.arange(light.shape[1])
        lo, hi = (np.clip(column + round(m / STEP), 0, light.shape[1]) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    blind = np.hypot(*(line - BRIDGE).T) < 12
    found = []
    for side in (-1, 1):
        inside = mean(-1.4, -0.3) if side > 0 else mean(0.4, 1.5)
        paint = np.clip((mean(-0.1, 0.2) - inside) / 0.35, -0.5, 1)
        kerb = mean(0.7, 1.4) if side > 0 else mean(-1.3, -0.6)
        thread = np.clip((mean(-0.1, 0.2) - np.maximum(mean(-0.6, -0.3), mean(0.4, 0.7))) / 0.1, 0, 1) * (kerb > 0.25)
        for which, *ends in WORN:
            if which == side:
                there = slice(*cKDTree(line).query(ends)[1])
                paint[there] = thread[there]
        # behind the white line lie pale kerbs and other lines. the first line from the middle is the edge.
        ahead = np.where(side * d > least, soft(np.clip(paint, 0, 1), 4), 0)[:, ::side]
        first = np.pad(np.maximum.accumulate(ahead, axis=1), ((0, 0), (6, 0)))[:, : len(d)][:, ::side]
        score = paint - first - 0.4 * abs(inside)
        score[blind] = 0
        score = np.where(side * d > least, score, -5)
        if side < 0:
            dense = np.linspace(*JOIN, 200)
            at = cKDTree(line).query(dense)[1]
            away = ((dense - line[at]) * normals(line)[at]).sum(1)
            for row in np.unique(at):
                score[row, abs(d - away[at == row].mean() - LINE / 2) < STEP] = 3
        best = path(score, slope)
        found += [d[best] + side * LINE / 2, paint[np.arange(len(line)), best]]
    return found


def trace(picture):
    route = json.loads((DATA / "br-1940.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    line, length = even(np.array(list(Transformer.from_crs(4326, survey.ZONE, always_xy=True).itransform(route[:-1]))))
    # the open outline lies up to seven metres beside the road.
    for turn, (least, slope) in enumerate(((0.6, 9), (0.6, 9), (1.5, 9), (3.2, 5), *4 * [(3.2, 4)])):
        left, _, right, _ = edges(line, picture, least, slope)
        middle = (soft(left, 2) + soft(right, 2)) / 2
        moved = line + normals(line) * middle[:, None]
        line, length = even(suzuka.stiff(moved, suzuka.waves(line), np.ones(len(line))))
        away = np.sort(abs(middle))
        print(f"turn {turn}: {length:.1f} m, the line moved {away.mean():.3f} m on average, {away[int(0.95 * len(away))]:.2f} m at 95%, {away[-1]:.2f} m at most", flush=True)
    return line


def ground(line):
    """laser points on the ground and in the thin layer above it, near the road."""

    def one(sheet):
        file = laspy.read(DATA / f"laser-{sheet}.laz")
        kind = np.asarray(file.classification)
        ok = (kind == 2) | (kind == 20)
        points = np.stack([np.asarray(file.x)[ok], np.asarray(file.y)[ok], np.asarray(file.z)[ok]], 1)
        return points[cKDTree(line[::4]).query(points[:, :2], distance_upper_bound=14)[0] < 14]

    return np.concatenate(list(ThreadPoolExecutor(6).map(one, survey.SHEETS)))


if __name__ == "__main__":
    with rasterio.open(DATA / "air-2020.tif") as file:
        picture = file.read(), file.transform
    line = trace(picture)
    left, sure_left, right, sure_right = edges(line, picture)
    # the game takes no road below eight metres. beside the way out of the pits the real one is 7.3 m wide.
    half = np.maximum(soft((right - left) / 2, 3), 4)
    points = ground(line)
    height, slope = silverstone.heights(line, half, points[:, :2], points[:, 2])
    height, slope = (suzuka.stiff(a, HILL, np.ones(len(line))) for a in (height, slope))

    # the lap starts at the stripe and has the official length.
    start = cKDTree(line).query(STRIPE)[1]
    line, half, height, slope, left, right, sure_left, sure_right = (
        np.roll(a, -start, 0) for a in (line, half, height, slope, left, right, sure_left, sure_right)
    )
    plan = np.hypot(*np.diff(np.vstack([line, line[:1]]), axis=0).T)
    rise = np.diff(np.r_[height, height[0]])
    scale = 1.0
    for _ in range(5):
        scale *= LAP / np.hypot(plan * scale, rise).sum()
    s, count = np.r_[0, np.cumsum(np.hypot(plan * scale, rise))], round(LAP / 2)
    pick = lambda values: CubicSpline(s, np.r_[values, values[:1]], bc_type="periodic")(np.arange(count) * s[-1] / count)
    x, z = pick((line[:, 0] - line[0, 0]) * scale), pick((line[0, 1] - line[:, 1]) * scale)
    rows = np.stack([x * 1000, z * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4], 1)
    text = ",\n".join("  " + ", ".join(str(int(n)) for n in row) for row in np.rint(rows))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    head += "// made from the picture of 2020 and the laser survey of 2017 of the city of são paulo (geosampa), cc by-sa 4.0. see interlagos-license.txt.\n"
    (ROOT / "deck/survey/interlagos.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(DATA / "road.npz", line=line, s=s[:-1], half=half, height=height, slope=slope, left=left, right=right, scale=scale, sure_left=sure_left, sure_right=sure_right)
    print(f"east {float(line[0, 0])!r} north {float(line[0, 1])!r} scale {scale:.7f} traced {plan.sum():.1f} m, {count} stations")
    print(f"the line is {np.quantile(abs(left + right) / 2, 0.95):.2f} m from the middle of the paint at 95%, {abs(left + right).max() / 2:.2f} m at most")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
    for name, sure in (("left", sure_left), ("right", sure_right)):
        print(f"{name}: the white line is clear on {np.mean(sure > 0.5):.0%} of the lap, unclear near", sorted(set((np.flatnonzero(sure <= 0.3) // 10 * 10).tolist())))
