# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "laspy[lazrs]>=2.5,<3", "rasterio>=1.4,<2", "requests>=2.32,<3"]
# ///
"""Print what lies beside the road of Silverstone, for deck/survey/silverstone-course.js.

Run uv run tools/silverstone/verges.py after road.py. For each side it prints the kerbs, and every
ten metres the outer end of the asphalt, the outer end of the gravel and the first thing that stands.
"""

import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import binary_closing, median_filter

sys.path.insert(0, str(Path(__file__).parent))
sys.path.insert(0, str(Path(__file__).parents[1]))
from road import LAP, cloud
from strip import soft, unroll
from survey import CACHE

WIDE, STEP = 60, 0.5

if __name__ == "__main__":
    road = np.load(CACHE / "silverstone/road.npz")
    line, half, count = road["line"], road["half"], len(road["line"])
    lap = lambda n: n * LAP / count
    points = cloud(CACHE / "silverstone")
    bright, ground = np.minimum(points[:, 3], 600), points[:, 4] == 2
    kept, s, d = unroll(line, points[:, :2], WIDE)
    points, bright, ground = points[kept], bright[kept], ground[kept]
    i = np.rint(s).astype(int) % count
    height = points[:, 2] - road["height"][i] - road["slope"][i] * np.clip(d, -12, 12)
    # the ground rises or falls away from the road, so an obstacle is measured from the ground beside it.
    cell = i // 5 * 60 + np.clip((d + WIDE) // 2, 0, 59).astype(int)
    floor = np.full((count // 5 + 1) * 60, np.nan)
    order = np.argsort(height[ground], kind="stable")[::-1]
    floor[cell[ground][order]] = height[ground][order]
    above = height - floor[cell]
    stands = (above > 0.55) & (above < 3)
    for sign in (-1, 1):
        name, edge = ("left", "right")[sign > 0], half[i]
        out = sign * d
        # painted blocks of concrete: bright and dark in turn, metre by metre.
        band = ground & (out > edge + 0.3) & (out < edge + 1.3)
        n = np.bincount(i[band], minlength=count)
        value = np.bincount(i[band], bright[band], count) / np.maximum(n, 1)
        value = np.where(n > 0, value, soft(value, 4))
        ripple = np.sqrt(soft((value - soft(value, 3)) ** 2, 6)) / np.maximum(soft(value, 6), 30)
        kerb = binary_closing(ripple > 0.2, iterations=8)
        turns = np.flatnonzero(np.diff(np.r_[0, kerb.astype(int), 0]))
        print(name, "kerbs", [(round(lap(a)), round(lap(b))) for a, b in turns.reshape(-1, 2) if b - a > 18])
        rows = []
        for at in range(0, count, 10):
            near = abs((i - at + count / 2) % count - count / 2) <= 5
            shelf = np.arange(0, WIDE, STEP)
            tone = np.full(len(shelf), np.nan)
            which = np.floor(out / STEP).astype(int)
            for k in range(len(shelf)):
                here = bright[near & ground & (which == k)]
                if len(here) > 2:
                    tone[k] = np.median(here)
            tone = np.interp(np.arange(len(tone)), np.flatnonzero(~np.isnan(tone)), tone[~np.isnan(tone)])
            grey = np.median(tone[: int(half[at] / STEP) - 1])
            # asphalt sends back about as much as the road, gravel two to four times and grass more.
            kind = median_filter(np.digitize(tone / grey, [2.1, 4.6]), 5)
            text = "".join("ago"[k] for k in kind)
            wall = np.sort(out[near & stands & (out > half[at] + 0.8)])
            wall = next((w for w in wall if ((wall >= w) & (wall < w + 1.2)).sum() >= 6), 99)
            runs, start = [], int(half[at] / STEP) + 3
            while start < min(len(text), wall / STEP):
                end = next((k for k in range(start, len(text)) if text[k] != text[start]), len(text))
                runs.append(f"{text[start]}{min(end * STEP, wall):.0f}")
                start = end
            rows.append(f"{lap(at):.0f}|{wall:.0f}|{' '.join(runs[:5])}")
        print(name, "\n".join("  ".join(rows[k : k + 5]) for k in range(0, len(rows), 5)))
