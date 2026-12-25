# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "pillow>=11,<12"]
# ///
"""Trace the road of Suzuka in the picture from the air and write deck/survey/suzuka.js.

Run uv run tools/suzuka/tiles.py first. The white lines give both edges. The heights come from
the 5 m laser grid. It has no bridges: over three passages, and where the lap crosses itself, it holds
the ground below. The road above is carried across from both sides."""

import json
import os
import sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy import sparse
from scipy.interpolate import CubicSpline
from scipy.ndimage import map_coordinates, maximum_filter1d
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, os.environ.get("STRIP", str(TOOLS / "silverstone")))
from strip import even, normals, path, soft

ROOT = Path(os.environ.get("SUZUKA", TOOLS.parent / "artifacts/suzuka"))
LAP = 5807  # metres, fia
# east and north in metres, true to scale around the circuit.
PLANE = "+proj=tmerc +lat_0=34.8434 +lon_0=136.5403 +k=1 +ellps=GRS80 +units=m"
WORLD = 20037508.342789244
HILL = 70  # waves of the height that are shorter than this many metres are noise of the 5 m grid
STEP, WIDE = 0.125, 24
STRIPE = (-153.85, 179.04)  # the painted control line, east and north
# where the grid holds the ground below the road, in metres after the stripe: three passages and the lap itself.
BRIDGES = [(341, 374), (1992, 2041), (5327, 5375), (4899, 4967)]
# edges without a painted line, east and north, read from the picture. the first one on the right goes along the pit
# wall, an estimate 1.2 m before it, and then along the dotted line of the pit exit. the others go straight on where
# another road leaves or where something above the road hides the line.
DRAWN = json.loads((Path(__file__).parent / "edges.json").read_text())
to_plane = Transformer.from_crs(4326, PLANE, always_xy=True)
to_web = Transformer.from_crs(PLANE, 3857, always_xy=True)


class Mosaic:
    """a mosaic of tiles.py, read at places of the plane."""

    def __init__(self, name):
        self.data = np.load(ROOT / f"{name}.npy", mmap_mode="r")
        head = json.loads((ROOT / f"{name}.json").read_text())
        self.pixels = 2 ** head["zoom"] * 256
        self.corner = head["x"] * 256, head["y"] * 256

    def at(self, points, order=1):
        x, y = to_web.transform(points[..., 0], points[..., 1])
        column = (x + WORLD) / (2 * WORLD) * self.pixels - self.corner[0] - 0.5
        row = (WORLD - y) / (2 * WORLD) * self.pixels - self.corner[1] - 0.5
        layers = self.data[..., None] if self.data.ndim == 2 else self.data
        out = [map_coordinates(np.asarray(layers[..., k], "f4"), [row, column], order=order, mode="nearest") for k in range(layers.shape[2])]
        return out[0] if self.data.ndim == 2 else np.stack(out, -1)

    def beside(self, line, reach):
        """the pixels within a reach of the line, east, north and value."""
        rows, columns = np.indices(self.data.shape[:2]).reshape(2, -1)
        x = (columns + self.corner[0] + 0.5) / self.pixels * 2 * WORLD - WORLD
        y = WORLD - (rows + self.corner[1] + 0.5) / self.pixels * 2 * WORLD
        points = np.stack(to_web.transform(x, y, direction="INVERSE"), 1)
        near = np.isfinite(cKDTree(line).query(points, distance_upper_bound=reach)[0])
        return points[near], np.asarray(self.data).reshape(-1)[near]


def outline():
    ring = json.loads((ROOT.parent / "raw/jp-1962.geojson").read_text())["features"][0]["geometry"]["coordinates"]
    ring = np.array([to_plane.transform(*p) for p in ring])
    return ring[:-1] if np.allclose(ring[0], ring[-1], atol=0.5) else ring


def across(line, wide=WIDE, step=STEP):
    """places on a grid of one station by a fraction of a metre, left to right."""
    d = np.arange(-wide, wide, step) + step / 2
    return line[:, None] + normals(line)[:, None] * d[:, None], d


def drawn(line, points):
    """the stations beside an edge that was read by eye, and its distance to the right there."""
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(points, axis=0).T))]
    dense = np.stack([np.interp(np.arange(0, s[-1], 0.25), s, points[:, k]) for k in (0, 1)], 1)
    # only the stretch between both ends: another part of the lap may cross here.
    first, last = cKDTree(line).query(dense[[0, -1]])[1]
    stretch = np.arange(first, first + (last - first) % len(line) + 1) % len(line)
    at = stretch[cKDTree(line[stretch]).query(dense)[1]]
    away = np.einsum("ij,ij->i", dense - line[at], normals(line)[at])
    count = np.bincount(at, minlength=len(line))
    found = np.flatnonzero(count)
    return found, np.bincount(at, away, len(line))[found] / count[found]


def edges(line, air, reach=0):
    """distance of the left and right edge at each station. with a reach, look for the band of the road first."""
    places, d = across(line)
    colour = air.at(places)
    light = soft(colour.mean(-1), 1.6)
    # a stand or a tree lays its shadow over the road, so each metre has a brightness of its own.
    road = soft(np.quantile(light[:, abs(d) < (12 if reach else 5)], 0.3, axis=1), 6)
    shade = np.log(np.maximum(light, 8) / road[:, None])
    # tarmac and paint are grey. gravel, grass and kerbs are not.
    tint = soft(np.ptp(colour, axis=-1) / np.maximum(colour.max(-1), 8), 1.6)
    total = [np.pad(a, ((0, 0), (1, 0))).cumsum(1) for a in (shade, tint)]

    def mean(k, a, b):
        column = np.arange(shade.shape[1])
        lo, hi = (np.clip(column + round(m / STEP), 0, shade.shape[1]) for m in (a, b))
        return (total[k][:, hi] - total[k][:, lo]) / np.maximum(hi - lo, 1)

    if reach:
        pits, beside = drawn(line, np.array(DRAWN["right"][0]))
        middle = abs(mean(0, -5, 5)) + 2 * mean(1, -5, 5)
        rim = np.clip(mean(0, 5.5, 8.5), 0, 0.6) + np.clip(mean(0, -8.5, -5.5), 0, 0.6)
        mid = path(np.where(abs(d) < reach, 0.6 * rim - middle, -3), 1)
        mid = d[mid]
        mid[pits] = beside - 7.5
        return mid - 6, mid + 6
    found = []
    for name, side in (("left", -1), ("right", 1)):
        inner, stripe = ((-1.7, -0.45), (-0.3, 0.3)) if side > 0 else ((0.45, 1.7), (-0.3, 0.3))
        # a thin line counts as much as a white wall.
        paint = np.clip((mean(0, *stripe) - mean(0, *inner)) / 0.2, -0.5, 1)
        # behind the white line the tarmac may go on to a wall. the first line from the middle is the edge.
        ahead = np.where(side * d > 3.5, soft(np.clip(paint, 0, 1), 5), 0)[:, ::side]
        first = np.pad(np.maximum.accumulate(ahead, axis=1), ((0, 0), (9, 0)))[:, : len(d)][:, ::side]
        score = paint - 2 * np.clip(abs(mean(0, *inner)), 0, 0.5) - 2 * mean(1, *inner) - first
        inside = (side * d > 3.5) & (side * d < 9)
        edge = d[path(np.where(inside, score, -6), 1)]
        for points in DRAWN[name]:
            at, beside = drawn(line, np.array(points))
            edge[at] = beside
        found.append(edge)
    return found


def stiff(values, wave, weight):
    """the smoothest closed curve near the values. it follows waves longer than so many metres and drops the shorter ones."""
    n = len(values)
    third = sparse.diags([-1.0, 3.0, -3.0, 1.0], [0, 1, 2, 3], (n, n), format="lil")
    for row in range(n - 3, n):
        for k, v in enumerate((-1.0, 3.0, -3.0, 1.0)):
            third[row, (row + k) % n] = v
    third = third.tocsc()
    pull = sparse.diags(np.broadcast_to(wave / (2 * np.pi), n) ** 6)
    return spsolve((sparse.diags(weight) + third.T @ pull @ third).tocsc(), weight.reshape(-1, *[1] * (values.ndim - 1)) * values)


def waves(line, reach=15, growth=0.6):
    """how long the shortest true wave of the plan is: 25 m in a hairpin, some hundred metres on a straight."""
    calm = soft(line, 12)
    a, b = calm - np.roll(calm, 1, 0), np.roll(calm, -1, 0) - calm
    bend = np.abs(soft(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], 12))
    wave = np.tile(4.4 / np.sqrt(np.maximum(maximum_filter1d(bend, 2 * reach + 1, mode="wrap"), 5e-5)), 3)
    # a stiff straight would push a bend beside it away, so the length grows slowly after each bend.
    slope = growth * np.arange(len(wave))
    wave = np.minimum.accumulate(wave - slope) + slope
    return (np.minimum.accumulate((wave + slope)[::-1])[::-1] - slope)[len(line) : 2 * len(line)]


def trace(air):
    line, length = even(outline())
    for turn, reach in enumerate((9, 4, 2) + 9 * (0,)):
        left, right = (soft(side, 3) for side in edges(line, air, reach))
        middle = soft((left + right) / 2, 8 if reach else 3)
        # the picture was laid over the ground below a bridge, so it shows the road on the bridge beside its place.
        weight = np.ones(len(line))
        if not reach:
            stripe = cKDTree(line).query(STRIPE)[1]
            for a, b in BRIDGES:
                weight[np.arange(a - 3, b + 4) + stripe - len(line)] = 1e-6
        line, length = even(stiff(line + normals(line) * middle[:, None], waves(line), weight))
        away = np.sort(np.abs(middle))
        print(f"turn {turn}: {length:.1f} m, from the paint {away.mean():.3f} m on average, {away[int(0.95 * len(away))]:.2f} m at 95%, {away[-1]:.2f} m at most", flush=True)
    return line


def crossing(line):
    """the two stations where the lap crosses itself."""
    pairs = np.array(sorted(tuple(sorted(p)) for p in cKDTree(line).query_pairs(1.5)))
    apart = pairs[:, 1] - pairs[:, 0]
    return pairs[np.minimum(apart, len(line) - apart) > 50].mean(0)


def heights(line, half, ground, bridges=BRIDGES, reach=16):
    """height of the centre and rise to the right, from a surface through the cells that lie on the road."""
    n, side = len(line), normals(line)
    points, z = ground.beside(line, 12)
    tree = cKDTree(points)
    gap = np.zeros(n, bool)
    for a, b in bridges:
        gap[a : b + 1] = True
    centre, slope = np.zeros(n), np.zeros(n)
    for i in np.flatnonzero(~gap):
        near = np.arange(i - reach, i + reach + 1) % n
        cells = np.array(tree.query_ball_point(line[i], reach + 4))
        k = np.square(points[cells][:, None] - line[near]).sum(-1).argmin(1)
        off = np.einsum("ij,ij->i", points[cells] - line[near[k]], side[near[k]])
        along = k - reach
        on = (abs(along) < reach) & (abs(off) < half[near[k]] - 0.5) & ~gap[near[k]]
        off, along = off[on], along[on]
        weight = np.exp(-np.square(along / 7) / 2)
        shape = np.stack([np.ones(on.sum()), off, along, along**2], 1) * weight[:, None]
        centre[i], slope[i] = np.linalg.lstsq(shape, z[cells][on] * weight, rcond=None)[0][:2]
    # a bridge begins and ends with the height, the grade and the crossfall of the road beside it.
    at = np.arange(n)
    for a, b in bridges:
        before, after = np.arange(a - 25, a), np.arange(b + 1, b + 26)
        first, last = np.polyfit(before - a, centre[before], 1), np.polyfit(after - b, centre[after], 1)
        centre[a : b + 1] = CubicSpline([a, b], [first[1], last[1]], bc_type=((1, first[0]), (1, last[0])))(at[a : b + 1])
        slope[a : b + 1] = np.interp(at[a : b + 1], [a, b], [slope[before].mean(), slope[after].mean()])
    return stiff(centre, HILL, np.ones(n)), stiff(slope, HILL, np.ones(n))


if __name__ == "__main__":
    air = Mosaic("air")
    line = trace(air)
    left, right = edges(line, air)
    # the lap starts at the stripe.
    stripe = cKDTree(line).query(STRIPE)[1]
    line, left, right = (np.roll(a, -stripe, 0) for a in (line, left, right))
    half = soft((right - left) / 2, 5)
    height, slope = heights(line, half, Mosaic("ground"))
    below, above = crossing(line)
    print(f"the lap crosses itself at {below:.0f} and {above:.0f}, the road above is {height[int(above)] - height[int(below)]:.2f} m higher")

    # its line in space has the official length.
    closed = np.vstack([line, line[:1]])
    plan = np.hypot(*np.diff(closed, axis=0).T)
    rise = np.diff(np.r_[height, height[0]])
    scale = 1.0
    for _ in range(5):
        scale *= LAP / np.hypot(plan * scale, rise).sum()
    s = np.r_[0, np.cumsum(np.hypot(plan * scale, rise))]
    count = round(LAP / 2)
    at = np.arange(count) * s[-1] / count
    pick = lambda values: CubicSpline(s, np.r_[values, values[:1]], bc_type="periodic")(at)
    x, z = pick((line[:, 0] - line[0, 0]) * scale), pick((line[0, 1] - line[:, 1]) * scale)
    rows = np.stack([x * 1000, z * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4], 1)
    text = ",\n".join("  " + ", ".join(str(int(n)) for n in row) for row in np.rint(rows))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    (TOOLS.parent / "deck/survey/suzuka.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    np.savez(ROOT / "trace.npz", line=line, left=left, right=right, half=half, height=height, slope=slope, scale=scale)
    print(f"stripe at east {line[0, 0]:.2f} north {line[0, 1]:.2f}, scale {scale:.6f}, traced {plan.sum():.1f} m, {count} stations")
    print(f"the line is {np.quantile(abs(left + right) / 2, 0.95):.2f} m from the middle of the paint at 95%, {abs(left + right).max() / 2:.2f} m at most")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
