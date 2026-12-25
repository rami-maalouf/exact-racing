# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "laspy[lazrs]>=2.5,<3", "rasterio>=1.4,<2", "requests>=2.32,<3"]
# ///
"""Trace the road of Silverstone from the laser survey of 2019 and write deck/survey/silverstone.js.

Run uv run tools/survey.py silverstone first. White paint, kerbs and grass send back much more
of the laser than the road, so the brightness of the points shows both edges like a photograph.
"""

import sys
from pathlib import Path

import laspy
import numpy as np
from scipy.ndimage import binary_dilation, median_filter, uniform_filter1d
from scipy.signal import savgol_filter
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
from strip import even, normals, outline, path, soft, strip, unroll
from survey import CACHE, ROOT

LAP = 5891  # metres, fia
STRIPE = (467034.4, 241546.8)  # the painted control line. the start line lies 134.35 m on in the same picture, 134.36 m says the fia
SMOOTH = 45  # metres of road behind each point of the plan. a cubic keeps the tight corners
STEP, WIDE = 0.1, 24
BOX = (466700, 240700, 468350, 242800)


def cloud(folder):
    """east, north, height, brightness and class of the last returns around the circuit."""
    kept = folder / "cloud.npy"
    if not kept.exists():
        parts = []
        with laspy.open(next(folder.glob("*.laz"))) as file:
            for part in file.chunk_iterator(4_000_000):
                x, y = np.asarray(part.x), np.asarray(part.y)
                ok = (x > BOX[0]) & (x < BOX[2]) & (y > BOX[1]) & (y < BOX[3])
                ok &= np.asarray(part.return_number) == np.asarray(part.number_of_returns)
                parts.append(np.stack([x, y, part.z, part.intensity, part.classification], 1)[ok])
        np.save(kept, np.concatenate(parts))
    return np.load(kept)


def standing(line, things):
    """where something stands beside the road for at least 25 metres, on the grid of edges()."""
    kept, s, d = unroll(line, things, WIDE)
    hit = np.zeros((len(line), round(2 * WIDE / 0.5)))
    hit[np.rint(s).astype(int) % len(line), np.clip((d + WIDE) / 0.5, 0, hit.shape[1] - 1).astype(int)] = 1
    return np.repeat(uniform_filter1d(hit, 25, axis=0, mode="wrap") > 0.4, round(0.5 / STEP), axis=1)


def edges(line, points, bright, things, whole):
    """distance of the left and right edge at each station. whole looks for the band of the road first."""
    shade = strip(line, points, bright, WIDE, STEP, (4, 1.6))
    d = np.arange(shade.shape[1]) * STEP - WIDE  # the left side of each column
    shade = np.log(np.maximum(shade, 5) / soft(np.quantile(shade[:, abs(d) < 20], 0.15, axis=1), 8)[:, None])
    total = np.pad(shade, ((0, 0), (1, 0))).cumsum(1)

    def mean(a, b):
        column = np.arange(shade.shape[1])
        lo, hi = (np.clip(column + round(m / STEP), 0, shade.shape[1]) for m in (a, b))
        return (total[:, hi] - total[:, lo]) / np.maximum(hi - lo, 1)

    if whole:
        paint = np.clip(mean(6.6, 8.2), 0, 1) + np.clip(mean(-8.2, -6.6), 0, 1)
        mid = path(np.where(abs(d) < 17, paint - 4 * np.clip(mean(-6, 6), 0, 1), -3), 2)
        return d[mid] - 7, d[mid] + 7
    found, wall = [], standing(line, things)
    for side in (-1, 1):
        road, line_ = (mean(-1.6, -0.2), mean(0, 0.6)) if side > 0 else (mean(0.2, 1.6), mean(-0.6, 0))
        score = np.clip(line_ - road, -0.2, 1) - 1.2 * np.clip(road, 0, 1)
        # the paint lies in front of a pit wall and not behind it.
        beside = wall & (side * d > 4)
        score -= 3 * np.maximum.accumulate(beside[:, ::side], axis=1)[:, ::side]
        found.append(d[path(np.where((side * d > 4.2) & (side * d < 10.5), score, -3), 2)])
    # cars stood on the road during the flight, and bridges cross it. a width that jumps is one of them.
    wide = found[1] - found[0]
    jump = binary_dilation(abs(wide - median_filter(wide, 321, mode="wrap")) > 0.45, iterations=12)
    at = np.arange(len(line))
    return [np.interp(at, at[~jump], side[~jump], period=len(line)) for side in found]


def trace(points, bright, things):
    line, _ = even(outline(CACHE / "silverstone/outline.geojson"))
    for whole in (True, True, False, False, False):
        left, right = (soft(side, 3) for side in edges(line, points, bright, things, whole))
        line, _ = even(savgol_filter(line + normals(line) * soft((left + right) / 2, 3)[:, None], SMOOTH, 3, axis=0, mode="wrap"))
    return line


def heights(line, half, points, z):
    """height of the centre and rise to the right, from a plane through the ground of ten metres of road."""
    kept, s, d = unroll(line, points, 9)
    i, z = np.rint(s).astype(int) % len(line), z[kept]
    ok = abs(d) < half[i] - 0.4
    i, d, z = i[ok], d[ok], z[ok]
    centre, slope = np.zeros(len(line)), np.zeros(len(line))
    order = np.argsort(i)
    i, d, z = i[order], d[order], z[order]
    first = np.searchsorted(i, np.arange(len(line) + 1))
    for n in range(len(line)):
        rows = [np.arange(first[m % len(line)], first[m % len(line) + 1]) for m in range(n - 4, n + 5)]
        along = np.concatenate([np.full(len(r), k - 4.0) for k, r in enumerate(rows)])
        rows = np.concatenate(rows)
        # under a bridge few points are left, and all of them on one side.
        if len(rows) < 40 or np.ptp(d[rows]) < 8:
            centre[n], slope[n] = np.nan, np.nan
            continue
        # a car, a sign over the road or a wrong class must not lift the plane.
        good = np.ones(len(rows), bool)
        for _ in range(3):
            plane = np.linalg.lstsq(np.stack([np.ones(good.sum()), d[rows][good], along[good]], 1), z[rows][good], rcond=None)[0]
            off = abs(z[rows] - plane @ [np.ones(len(rows)), d[rows], along])
            good = off < max(0.06, 2.5 * np.median(off))
        centre[n], slope[n] = plane[0], plane[1]
    gap, at = np.isnan(centre), np.arange(len(line))
    whole = lambda values: np.interp(at, at[~gap], values[~gap], period=len(line))
    return soft(whole(centre), 5), soft(whole(slope), 6)


if __name__ == "__main__":
    found = cloud(CACHE / "silverstone")
    ground = found[:, 4] == 2
    points, bright = found[ground, :2], np.minimum(found[ground, 3], 600)
    things = found[~ground, :2]
    line = trace(points, bright, things)
    left, right = edges(line, points, bright, things, False)
    half = soft((right - left) / 2, 5)
    height, slope = heights(line, half, points, found[ground, 2])

    # the lap starts at the stripe and has the official length.
    start = cKDTree(line).query(STRIPE)[1]
    line, half, height, slope = (np.roll(a, -start, 0) for a in (line, half, height, slope))
    length = np.hypot(*np.diff(np.vstack([line, line[:1]]), axis=0).T).sum()
    scale, count = LAP / length, round(LAP / 2)
    at = np.arange(count) * len(line) / count
    whole = np.arange(len(line) + 1)
    pick = lambda values: np.interp(at, whole, np.r_[values, values[:1]])
    x, y = (np.interp(at, whole, np.r_[line[:, k], line[:1, k]]) for k in (0, 1))
    rows = np.stack([(x - line[0, 0]) * scale * 1000, (line[0, 1] - y) * scale * 1000, pick(height) * 1000, pick(half) * 100, pick(slope) * 1e4], 1)
    text = ",\n".join("  " + ", ".join(str(int(n)) for n in row) for row in np.rint(rows))
    head = "// east, south and height in millimetres, half width in centimetres, rise to the right in parts per ten thousand.\n"
    (ROOT / "deck/survey/silverstone.js").write_text(head + "export const stations = [\n" + text + ",\n];\n")
    print(f"east {line[0, 0]!r} north {line[0, 1]!r} scale {scale:.7f} traced {length:.1f} m, {count} stations")
    print(f"the line is {np.quantile(abs(left + right) / 2, 0.95):.2f} m from the middle of the paint at 95%, {abs(left + right).max() / 2:.2f} m at most")
    print(f"width {2 * half.min():.1f} to {2 * half.max():.1f} m, height {height.min():.1f} to {height.max():.1f} m, crossfall {slope.min():.3f} to {slope.max():.3f}")
    np.savez(CACHE / "silverstone/road.npz", line=line, half=half, height=height, slope=slope, scale=scale)
