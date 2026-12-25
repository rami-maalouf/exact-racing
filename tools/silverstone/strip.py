"""The laser survey unrolled along a line: how bright and how high the ground is at (along, across)."""

import json
from pathlib import Path

import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter, gaussian_filter1d
from scipy.spatial import cKDTree


def outline(file):
    """the route of the open outline in british grid metres, closed."""
    from pyproj import Transformer

    to = Transformer.from_crs(4326, 27700, always_xy=True)
    ring = np.array([to.transform(*p) for p in json.loads(Path(file).read_text())["features"][0]["geometry"]["coordinates"]])
    return ring[:-1] if np.allclose(ring[0], ring[-1]) else ring


def even(ring, step=1.0):
    """a closed line with a point every step, and the length of the whole."""
    closed = np.vstack([ring, ring[:1]])
    for _ in range(3):
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(closed, axis=0).T))]
        line = CubicSpline(s, closed, bc_type="periodic")
        n = round(s[-1] / step)
        closed = line(np.linspace(0, s[-1], n + 1))
        closed[-1] = closed[0]
    return closed[:-1], float(np.hypot(*np.diff(closed, axis=0).T).sum())


def normals(line, reach=3):
    """unit vectors to the driver's right."""
    along = np.roll(line, -reach, 0) - np.roll(line, reach, 0)
    along /= np.linalg.norm(along, axis=1, keepdims=True)
    return np.stack([along[:, 1], -along[:, 0]], 1)


def unroll(line, points, wide):
    """station and distance to the right for each point nearer than wide."""
    distance, near = cKDTree(line).query(points, distance_upper_bound=wide * 1.05)
    kept = np.isfinite(distance)
    near, away = near[kept], points[kept] - line[near[kept]]
    right = normals(line)[near]
    return kept, near + away[:, 1] * right[:, 0] - away[:, 0] * right[:, 1], (away * right).sum(1)


def strip(line, points, values, wide, across=0.2, blur=(3, 0.8)):
    """the mean of values on a grid of one station by a fraction of a metre."""
    kept, s, d = unroll(line, points, wide)
    rows, columns = len(line), round(2 * wide / across)
    i, j = np.rint(s).astype(int) % rows, np.floor((d + wide) / across).astype(int)
    ok = (j >= 0) & (j < columns)
    at = i[ok] * columns + j[ok]
    total = np.bincount(at, values[kept][ok], rows * columns).reshape(rows, columns)
    count = np.bincount(at, minlength=rows * columns).reshape(rows, columns).astype(float)
    mode = ("wrap", "nearest")
    return gaussian_filter(total, blur, mode=mode) / np.maximum(gaussian_filter(count, blur, mode=mode), 1e-4)


def path(score, slope):
    """the closed path with the best sum of scores that moves at most slope columns per row."""
    rows, columns = score.shape
    turns = np.vstack([score[-120:], score, score[:120]])
    best, back = turns[0].copy(), np.zeros(turns.shape, np.int16)
    shifts = np.arange(-slope, slope + 1)
    for r in range(1, len(turns)):
        pad = np.pad(best, slope, constant_values=-1e9)
        choice = np.stack([pad[slope + k : slope + k + columns] - 0.06 * abs(k) for k in shifts])
        back[r] = shifts[choice.argmax(0)]
        best = choice.max(0) + turns[r]
    out = np.zeros(len(turns), int)
    out[-1] = best.argmax()
    for r in range(len(turns) - 1, 0, -1):
        out[r - 1] = np.clip(out[r] + back[r][out[r]], 0, columns - 1)
    return out[120:-120]


def soft(values, reach):
    return gaussian_filter1d(values, reach, axis=0, mode="wrap")
