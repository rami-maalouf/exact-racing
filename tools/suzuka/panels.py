# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "pillow>=11,<12"]
# ///
"""Print the light panels, the marshal posts and the turns of the FIA map as metres after the stripe, negative on the left.

    uv run tools/suzuka/panels.py <map.pdf>     after road.py. needs pdftocairo and pdftotext

The map is page 2 of the circuit map paper of 2026. The traced lap is turned and sized until it lies on
the drawn road, so a label finds its place on the lap. Nothing of the road comes from the drawing."""

import re
import subprocess
import sys

import numpy as np
from scipy.spatial import cKDTree

from road import LAP, ROOT, normals

SECTORS = 2184, 2184 + 2526


def page(*call):
    return subprocess.run([*call, "-f", "2", "-l", "2", sys.argv[1], "-"], capture_output=True, text=True, check=True).stdout


if __name__ == "__main__":
    line = np.load(ROOT / "trace.npz")["line"] * [1, -1]
    # the grey pieces that shade the asphalt, inside the frame of the map.
    marks = []
    for tag in page("pdftocairo", "-svg").split("<path ")[1:]:
        at = re.search(r' d="M ([\d.]+) ([\d.]+)', tag[:400])
        if at and re.search(r'fill="rgb\(85\.899353%', tag[:300]):
            marks.append((float(at[1]), float(at[2])))
    marks = np.array(marks)
    marks = marks[(marks[:, 0] < 560) & (marks[:, 1] > 215) & (marks[:, 1] < 720)]

    best = None
    size = np.ptp(marks, axis=0).max() / np.ptp(line, axis=0).max()
    for turn in np.radians(np.arange(0, 360, 15)):
        matrix = size * np.array([[np.cos(turn), -np.sin(turn)], [np.sin(turn), np.cos(turn)]])
        shift = marks.mean(0) - line.mean(0) @ matrix.T
        for _ in range(60):
            away, near = cKDTree(line @ matrix.T + shift).query(marks)
            good = away <= np.quantile(away, 0.97)
            a, b = line[near[good]], marks[good]
            u, s, v = np.linalg.svd((b - b.mean(0)).T @ (a - a.mean(0)))
            flip = np.diag([1, np.sign(np.linalg.det(u @ v))])
            matrix = u @ flip @ v * (s * np.diag(flip)).sum() / np.square(a - a.mean(0)).sum()
            shift = b.mean(0) - a.mean(0) @ matrix.T
        error = np.median(away)
        if best is None or error < best[0]:
            best = error, matrix, shift
    error, matrix, shift = best
    points = np.sqrt(abs(np.linalg.det(matrix)))
    drawn, side = line @ matrix.T + shift, normals(line * [1, -1]) * [1, -1] @ matrix.T
    print(f"{len(marks)} marks, half of them within {error / points:.1f} m of the lap, {1 / points:.2f} m for a point of the page")

    words = [((float(x) + float(z)) / 2, (float(y) + float(w)) / 2, text) for x, y, z, w, text in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<', page("pdftotext", "-bbox"))]
    # the legend shows a panel and a post of its own.
    words = [(x, y, text) for x, y, text in words if 215 < y < 720 and not (x > 455 and y < 345)]
    boxes = []
    for tag in page("pdftocairo", "-svg").split("<path ")[1:]:
        if re.search(r'fill="rgb\(100%, 100%, 0%\)', tag[:300]):
            numbers = np.array(re.findall(r"-?[\d.]+", re.search(r' d="([^"]*)"', tag)[1]), float).reshape(-1, 2)
            boxes.append((numbers.min(0) + numbers.max(0)) / 2)
    boxes = np.array(boxes)

    def place(x, y, start=0, end=LAP):
        """the station beside a label. where the lap passes twice, the part that comes next counts."""
        s = np.arange(len(line)) * LAP / len(line)
        off = np.array([x, y]) - drawn
        away = np.where((s >= start) & (s < end), np.hypot(*off.T), np.inf)
        k = away.argmin()
        return (1 if off[k] @ side[k] > 0 else -1) * round(s[k]), away[k] / points

    last, panels = 0, []
    for n in range(1, 30):
        x, y = next((x, y) for x, y, text in words if text == str(n) and len(boxes) and np.hypot(*(boxes - (x, y)).T).min() < 4)
        s, away = place(x, y, last, last + 900)
        panels.append(s)
        last = abs(s)
        print(f"panel {n}: {s}, label {away:.0f} m from the road")
    print("panels", panels)
    print("posts", sorted(((text, place(x, y)[0]) for x, y, text in words if re.fullmatch(r"M\d+(\.\d+)?", text)), key=lambda p: abs(p[1])))
    print("turns", [(text, place(x, y)[0]) for x, y, text in words if text.isdigit() and int(text) <= 18 and np.hypot(*(boxes - (x, y)).T).min() >= 4])
