# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "laspy[lazrs]>=2.5,<3", "rasterio>=1.4,<2", "requests>=2.32,<3"]
# ///
"""Trace the road of Montreal and write deck/survey/montreal.js.

Run uv run tools/montreal/survey.py first. Both edges are the white lines in the air picture of
22 june 2018. the paved edges of the city map show where to look for them, and they fill the
places that trees hide. The heights are the laser surveys of december 2023 and may 2024.
"""

import importlib.util
import json
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.ndimage import map_coordinates, maximum_filter1d, median_filter
from scipy.signal import savgol_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).parent
sys.path[:0] = [str(HERE.parent / "silverstone"), str(HERE.parent)]
from strip import even, normals, path, soft
from survey import CACHE, ROOT

spec = importlib.util.spec_from_file_location("silverstone", HERE.parent / "silverstone/road.py")
silverstone = importlib.util.module_from_spec(spec)
spec.loader.exec_module(silverstone)

DATA = CACHE / "montreal"
LAP = 4361  # metres, fia
STRIPE = (303024.6, 5040019.4)  # the chequered line in the picture, on the middle of the road
WEST, NORTH, PIXEL = 302000, 5042100, 0.2  # corner and grain of the picture
STEP, WIDE = 0.1, 13
SMOOTH = 31  # metres of road behind each point of the plan
# here a white line keeps the race out of a lane that joins from the right, so the pavement is wider than the road.
LANE = [
    (302487.9, 5040821.0), (302490.7, 5040831.9), (302493.9, 5040843.6), (302497.1, 5040855.4), (302500.4, 5040867.0),
    (302503.2, 5040878.7), (302506.7, 5040890.2), (302510.2, 5040901.6), (302513.4, 5040913.1), (302516.7, 5040924.7),
    (302520.0, 5040936.4), (302523.2, 5040948.0), (302526.4, 5040959.0), (302531.3, 5040967.1),
]
BRIDGE = (302505, 5040889, 26)  # the road to the city crosses here, and no laser sees the ground below it


def grey(line, picture):
    """brightness of the picture at (along, across), and the distance of each column from the line."""
    d = np.arange(-WIDE, WIDE, STEP)
    right = normals(line)
    x, y = line[:, :1] + d * right[:, :1], line[:, 1:] + d * right[:, 1:]
    at = [(NORTH - y) / PIXEL - 0.5, (x - WEST) / PIXEL - 0.5]
    # the lines are pale and the kerbs are red, so the weakest of the three colours finds the white best.
    return np.min([map_coordinates(band, at, order=1, mode="nearest") for band in picture], 0).astype(float), d


def nearest(line, right, lines, side, least):
    """distance of the closest of some map lines on one side of each station, or nan."""
    points = []
    for row in lines:
        row = np.array(row)
        for a, b in zip(row, row[1:]):
            points.append(np.linspace(a, b, max(2, round(np.hypot(*(b - a)) / 0.5)))[:-1])
    points = np.concatenate(points)
    away, near = cKDTree(line).query(points, distance_upper_bound=WIDE)
    near, points = near[np.isfinite(away)], points[np.isfinite(away)]
    edge = np.full(len(line), np.nan)
    for i, e in zip(near, ((points - line[near]) * right[near]).sum(1)):
        if side * e > least and not side * e > side * edge[i]:
            edge[i] = e
    return edge


def paved(line, roads):
    """distance of the paved edges of the map to the left and right of the line."""
    right = normals(line)
    lane = nearest(line, right, [LANE], 1, 0)
    edge = nearest(line, right, roads, 1, 3)
    return nearest(line, right, roads, -1, 3), np.where(np.isfinite(lane), lane, edge)


def filled(edge, reach=41):
    """an edge without holes, jumps and the mouths of side roads."""
    at, good = np.arange(len(edge)), np.isfinite(edge)
    whole = np.interp(at, at[good], edge[good], period=len(edge))
    calm = median_filter(whole, reach, mode="wrap")
    keep = good & (abs(whole - calm) < 0.5)
    return np.interp(at, at[keep], edge[keep], period=len(edge))


def edges(line, picture, roads):
    """distance of the white line on the left and right, how clear it is, and the paved edge of the map."""
    light, d = grey(line, picture)
    light = np.log(np.maximum(light, 8))
    light = np.stack([soft(column, 1.5) for column in light.T], 1)
    total = np.pad(light, ((0, 0), (1, 0))).cumsum(1)

    def mean(a, b):
        column = np.arange(light.shape[1])
        lo, hi = (np.clip(column + round(m / STEP), 0, light.shape[1]) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    found = []
    for side, edge in zip((-1, 1), paved(line, roads)):
        rim = filled(edge)
        inside = mean(-1.3, -0.3) if side > 0 else mean(0.4, 1.4)
        score = np.clip(mean(0, 0.2) - inside, -0.1, 0.5)
        off = side * (d[None] - rim[:, None])  # more than 0 lies beyond the pavement
        score = np.where((off > -2.2) & (off < 0.5), score - 0.05 * abs(off + 0.35), -2)
        best = path(score, 2)
        clear = score[np.arange(len(line)), best]
        found.append((d[best] + STEP, clear, rim))
    return found


def trace(picture, roads, first):
    line = first
    for reach in (61, SMOOTH, SMOOTH, SMOOTH):
        (left, *_), (right, *_) = edges(line, picture, roads)
        line, _ = even(savgol_filter(line + normals(line) * soft((left + right) / 2, 2)[:, None], reach, 3, axis=0, mode="wrap"))
    # on a straight each small wave would move the steering, and no wave there is shorter than some ten metres.
    calm = soft(line, 9)
    a, b = calm - np.roll(calm, 1, 0), np.roll(calm, -1, 0) - calm
    bend = maximum_filter1d(abs(soft(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], 6)), 25, mode="wrap")
    straight = 1 - soft(np.clip((bend - 1 / 500) / (1 / 120 - 1 / 500), 0, 1), 6)[:, None]
    line, _ = even(line + (calm - line) * straight)
    return line


def ground():
    """the bare ground in 2023, with the survey of 2024 where the first one ends, as points."""
    old, new = (np.load(DATA / f"survey/dtm-{year}.npy") for year in (2023, 2024))
    z = np.where(np.isnan(old), new, old)
    i, j = np.nonzero(np.isfinite(z))
    points = np.stack([WEST + j + 0.5, NORTH - i - 0.5], 1)
    seen = np.hypot(*(points - BRIDGE[:2]).T) > BRIDGE[2]
    return points[seen], z[i, j][seen].astype(float)


if __name__ == "__main__":
    picture = np.load(DATA / "survey/picture-2018.npy", mmap_mode="r")
    roads = json.loads((DATA / "survey/map.json").read_text())["road"]
    route = json.loads((DATA / "outline.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    first, _ = even(np.array(list(Transformer.from_crs(4326, 2950, always_xy=True).itransform(route[:-1]))))
    line = trace(picture, roads, first)
    (left, sure_left, rim_left), (right, sure_right, rim_right) = edges(line, picture, roads)
    # the game takes no road below eight metres. the measured one is 0.16 m narrower on ten metres below the bridge, where
    # the picture does not show the lines.
    half = np.maximum(soft((right - left) / 2, 4), 4)
    points, z = ground()
    near = cKDTree(line[::5]).query(points, distance_upper_bound=20)[0] < 20
    height, slope = silverstone.heights(line, half, points[near], z[near])

    # the lap starts at the stripe and has the official length.
    start = cKDTree(line).query(STRIPE)[1]
    line, half, height, slope, left, right, sure_left, sure_right, rim_left, rim_right = (
        np.roll(a, -start, 0) for a in (line, half, height, slope, left, right, sure_left, sure_right, rim_left, rim_right)
    )
    length = np.hypot(*np.diff(np.vstack([line, line[:1]]), axis=0).T).sum()
    scale, count = LAP / length, round(LAP / 2)
    at = np.arange(count) * len(line) / count
    whole = np.arange(len(line) + 1)
    pick = lambda values: np.interp(at, whole, np.r_[values, values[:1]])
    x, y = pick(line[:, 0]), pick(line[:, 1])
    rows = np.stack([(x - x[0]) * scale * 1000, (y[0] - y) * scale * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4], 1)
    text = ",\n".join("  " + ", ".join(str(int(n)) for n in row) for row in np.rint(rows))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    (ROOT / "deck/survey/montreal.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(DATA / "survey/road.npz", line=line, half=half, height=height, slope=slope, left=left, right=right, scale=scale, sure_left=sure_left, sure_right=sure_right, rim_left=rim_left, rim_right=rim_right)
    print(f"east {line[0, 0]!r} north {line[0, 1]!r} scale {scale:.7f} traced {length:.1f} m, {count} stations")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
    for name, sure, edge, rim in (("left", sure_left, left, rim_left), ("right", sure_right, right, rim_right)):
        print(f"{name}: the white line is clear on {np.mean(sure > 0.06):.0%} of the lap, {np.quantile(abs(edge - rim), 0.5):.2f} m from the paved edge of the map, {np.quantile(abs(edge - rim), 0.95):.2f} m at 95%")
