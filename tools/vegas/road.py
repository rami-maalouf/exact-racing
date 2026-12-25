# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "rasterio>=1.4,<2"]
# ///
"""Build deck/survey/vegas.js from the traced edges and the ground survey of 2022.

trace.json holds the left and right edge of the track every 10 m from the timing stripe, read
from the NAIP pictures of May 2024: the painted lines, kerbs and walls from turn 17 to turn 4,
and elsewhere the kerbstones of the streets with the drawing of the FIA between them. The
heights come from the USGS survey at 1 m. The land of the pits was raised after that survey,
so there they are an estimate, see raised().
Run tools/vegas/survey.py first."""

import json
import os
from pathlib import Path

import numpy as np
import rasterio
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as gauss
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parents[2]
CACHE = Path(os.environ.get("VEGAS", ROOT / "artifacts/vegas"))
LAP = 6201
# the site of the pits in metres from the origin of the trace, and its highest wall.
SITE = [(1566, 510), (1950, 875)]
WALL = 4.88


def smooth(a, metres):
    return gauss(a, metres / 2, axis=0, mode="wrap")


def ring(line, values, n):
    """n even steps round the closed line, with the values that belong to it."""
    closed = np.vstack([line, line[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(closed, axis=0), axis=1))]
    at = np.arange(n) * s[-1] / n
    spline = CubicSpline(s, np.vstack([values, values[:1]]), bc_type="periodic")
    return spline(at), s[-1]


def sample(raster, points):
    with rasterio.open(CACHE / raster) as src:
        a, b, c, d, e, f = tuple(src.transform)[:6]
        grid = src.read(1)
    return map_coordinates(grid, [(points[..., 1] - f) / e - 0.5, (points[..., 0] - c) / a - 0.5], order=1)


trace = json.loads((Path(__file__).parent / "trace.json").read_text())
left, right = [np.array(trace[k]) + trace["origin"] for k in ("left", "right")]
n = round(LAP / 2)
edges = np.hstack([left, right])
for _ in range(3):
    edges, length = ring((edges[:, :2] + edges[:, 2:]) / 2, edges, n)
# a reading is right to half a metre. on a straight that would be a wave, so a long mean takes it out there.
broad, fine = smooth(edges, 25), smooth(edges, 6)
turn = np.unwrap(np.arctan2(*np.gradient((broad[:, :2] + broad[:, 2:]) / 2, axis=0).T))
corner = np.clip(smooth(abs(np.gradient(turn)) / 2, 12) / 0.0035 - 0.4, 0, 1)[:, None]
edges = broad + (fine - broad) * smooth(corner, 10)
# the smoothing pulls the points of a bend together, so divide the line once more.
for _ in range(3):
    edges, length = ring((edges[:, :2] + edges[:, 2:]) / 2, edges, n)
centre = (edges[:, :2] + edges[:, 2:]) / 2
half = smooth(np.linalg.norm(edges[:, 2:] - edges[:, :2], axis=1) / 2, 10)
way = np.roll(centre, -2, 0) - np.roll(centre, 2, 0)
way /= np.linalg.norm(way, axis=1, keepdims=True)
across = np.stack([way[:, 1], -way[:, 0]], 1)

# a plane through seven heights across the road, without the odd car or sign that the survey kept.
offsets = np.array([-5, -3.75, -2, 0, 2, 3.75, 5])
heights = sample("ground-2022.tif", centre[:, None] + offsets[None, :, None] * across[:, None])
middle = np.median(heights, axis=1)
bank = np.array([np.median([(row[j] - row[i]) / (offsets[j] - offsets[i]) for i in range(7) for j in range(i + 2, 7)]) for row in heights])
bank = smooth(np.clip(bank, -0.045, 0.045), 24)


def raised(points, ground):
    """how far the platform of the pits lies above the old ground.

    the builders levelled the site for the building and the track with walls of 16 feet
    (kimley-horn, engineering news-record). the highest one stands on the lowest edge."""
    low, high = np.array(SITE) + trace["origin"]
    x, y = [np.arange(low[k], high[k], 1.0) for k in (0, 1)]
    fence = np.vstack([np.column_stack([x, 0 * x + side]) for side in (low[1], high[1])]
                      + [np.column_stack([0 * y + side, y]) for side in (low[0], high[0])])
    level = np.percentile(sample("ground-2022.tif", fence), 1) + WALL
    inside = ((points > low) & (points < high)).all(axis=1)
    return np.where(inside, np.maximum(0, level - ground), 0)


height = smooth(middle, 14)
height += smooth(raised(centre, height), 24)

scale = LAP / length
plan = (centre - centre[0]) * [1, -1] * scale
rows = np.column_stack([plan * 1000, height * 1000, half * 100, bank * 10000]).round().astype(int)
if __name__ == "__main__":
    old = smooth(np.median(sample("ground-2016.tif", centre[:, None] + offsets[None, :, None] * across[:, None]), axis=1), 14)
    print(f"traced {length:.1f} m, scale {scale:.6f}, heights {height.min():.1f} to {height.max():.1f} m")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, against 2016 {np.median(abs(old - smooth(middle, 14))):.2f} m median")
    (Path(__file__).parent / "frame.json").write_text(
        json.dumps({"crs": 26911, "east": centre[0, 0], "north": centre[0, 1], "scale": scale}) + "\n"
    )
    (ROOT / "deck/survey/vegas.js").write_text(
        "// surveyed every two metres from the timing stripe. see docs/circuits.md for sources.\n"
        "// east, south and altitude in mm, half width in cm, rightward rise per 10000.\n"
        "export const stations = [\n" + "".join("  " + ",".join(map(str, r)) + ",\n" for r in rows) + "];\n"
    )
