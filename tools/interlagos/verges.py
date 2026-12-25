# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "laspy[lazrs]>=2.5,<3", "rasterio>=1.4,<2", "pyproj>=3.7,<4", "requests>=2.32,<3"]
# ///
"""Measure what lies beside the road of Interlagos and print the sides for deck/survey/interlagos-course.js.

Run uv run tools/interlagos/road.py first. The barriers come from the laser points of 2017, the kerbs,
the pavement and the grass from the picture of 2020. The course keeps these numbers, corrected by eye."""

import sys
from concurrent.futures import ThreadPoolExecutor

import laspy
import numpy as np
import rasterio
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, median_filter, uniform_filter, uniform_filter1d

import road
from road import DATA, LAP, survey
from strip import normals, unroll

FAR = 60
WEST, SOUTH, EAST, NORTH = survey.LAP


def points():
    """east, north, height and class of every laser point."""

    def one(sheet):
        file = laspy.read(DATA / f"laser-{sheet}.laz")
        return np.stack([np.asarray(file.x), np.asarray(file.y), np.asarray(file.z), np.asarray(file.classification)], 1)

    return np.concatenate(list(ThreadPoolExecutor(6).map(one, survey.SHEETS)))


def bare(cloud):
    """height of the bare ground in cells of one metre. the first row is the southern one."""
    ground = cloud[cloud[:, 3] == 2]
    i, j = (ground[:, 1] - SOUTH).astype(int), (ground[:, 0] - WEST).astype(int)
    ok = (i >= 0) & (j >= 0) & (i < NORTH - SOUTH) & (j < EAST - WEST) & (ground[:, 0] >= WEST) & (ground[:, 1] >= SOUTH)
    shape = NORTH - SOUTH, EAST - WEST
    at = i[ok] * shape[1] + j[ok]
    count = np.bincount(at, minlength=shape[0] * shape[1]).reshape(shape)
    total = np.bincount(at, ground[ok, 2], shape[0] * shape[1]).reshape(shape)
    near = distance_transform_edt(count == 0, return_distances=False, return_indices=True)
    return (total / np.maximum(count, 1))[tuple(near)]


def barriers(line, cloud):
    """how many points stand between half a metre and three and a half metres above the ground, at (metre, quarter metre)."""
    floor = bare(cloud)
    inside = (cloud[:, 0] > WEST + 1) & (cloud[:, 1] > SOUTH + 1) & (cloud[:, 0] < EAST - 1) & (cloud[:, 1] < NORTH - 1)
    cloud = cloud[inside & (cloud[:, 3] != 5)]
    above = cloud[:, 2] - map_coordinates(floor, [cloud[:, 1] - SOUTH - 0.5, cloud[:, 0] - WEST - 0.5], order=1)
    cloud = cloud[(above > 0.5) & (above < 3.5)]
    _, s, d = unroll(line, cloud[:, :2], FAR)
    cells = np.zeros((len(line), 8 * FAR))
    np.add.at(cells, (np.rint(s).astype(int) % len(line), ((d + FAR) * 4).astype(int).clip(0, 8 * FAR - 1)), 1)
    return cells


def colours(line, picture):
    """the picture beside the road, one metre along and a quarter metre across."""
    bands, at = picture
    d, right = np.arange(-FAR, FAR, 0.25) + 0.125, normals(line)
    x, y = (line[:, k, None] + right[:, k, None] * d for k in (0, 1))
    calm = [uniform_filter(band.astype("f4"), 3) for band in bands]
    return np.stack([map_coordinates(band, [(y - at.f) / at.e - 0.5, (x - at.c) / at.a - 0.5], order=1, mode="nearest") for band in calm], 2)


def simple(values, off):
    """the fewest corners of a line that stays within off of all values."""
    keep, parts = {0, len(values) - 1}, [(0, len(values) - 1)]
    while parts:
        a, b = parts.pop()
        if b - a < 2:
            continue
        gap = abs(values[a : b + 1] - np.interp(np.arange(a, b + 1), [a, b], [values[a], values[b]]))
        if gap.max() > off:
            m = a + int(gap.argmax())
            keep.add(m)
            parts += [(a, m), (m, b)]
    return sorted(keep)


def spells(mask, least):
    """the runs of true values that are at least so long, with gaps of ten metres closed."""
    change = np.flatnonzero(np.diff(np.r_[0, mask.astype(int), 0]))
    runs = [[int(a), int(b)] for a, b in zip(change[::2], change[1::2])]
    out = []
    for a, b in runs:
        if out and a - out[-1][1] < 10:
            out[-1][1] = b
        else:
            out.append([a, b])
    return [(a, b) for a, b in out if b - a >= least]


if __name__ == "__main__":
    kept = np.load(DATA / "road.npz")
    line, half, s = kept["line"], kept["half"], kept["s"]
    with rasterio.open(DATA / "air-2020.tif") as file:
        look = colours(line, (file.read(), file.transform))
    cells = barriers(line, points())
    np.savez_compressed(DATA / "verges.npz", look=look.astype("u1"), cells=cells.astype("f4"))
    crowd = uniform_filter(cells, (5, 3), mode=("wrap", "nearest")) * 15
    r, g, b = np.moveaxis(uniform_filter1d(look, 3, axis=0, mode="wrap") + 1, 2, 0)
    top, low = np.maximum(np.maximum(r, g), b), np.minimum(np.minimum(r, g), b)
    paint = (b > 1.12 * r) & (top > 60)  # the turquoise of the run-off
    paved = paint | ((top - low) / top < 0.16)
    pale = low > 150
    lap = lambda values: np.interp(np.arange(LAP + 1), np.r_[s, LAP], np.r_[values, values[:1]])
    for sign, name in ((-1, "left"), (1, "right")):
        side = slice(4 * FAR, None) if sign > 0 else slice(4 * FAR - 1, None, -1)
        d = np.arange(4 * FAR) / 4 + 0.125
        n = len(line)
        wall, apron, kerb = np.full(n, float(FAR)), np.zeros(n), np.zeros(n)
        for k in range(n):
            beyond = d > half[k] + 0.6
            hard = np.flatnonzero((crowd[k, side] > 5) & beyond)
            wall[k] = d[hard[0]] if len(hard) else FAR
            strip = pale[k, side][int(half[k] * 4) + 1 :]
            kerb[k] = np.argmin(strip) / 4 if strip[:3].any() else 0
            open_ = uniform_filter1d((~(paved | pale))[k, side].astype(float), 6)
            edge = np.flatnonzero((open_ > 0.8) & (d > half[k] + 0.4))
            apron[k] = d[edge[0]] - 0.6 if len(edge) else FAR
        wall, apron = median_filter(wall, 9, mode="wrap"), median_filter(np.minimum(apron, wall), 9, mode="wrap")
        kerb = median_filter(kerb, 9, mode="wrap")
        np.savez(DATA / f"verge-{name}.npz", wall=wall, apron=apron, kerb=kerb)
        w, a, k = lap(wall), lap(apron) - lap(half), lap(kerb)
        print(name, "walls", [(int(m), round(float(w[m]), 1)) for m in simple(w, 1.2)])
        print(name, "kerbs", [(*span, round(float(np.median(k[slice(*span)])), 1)) for span in spells(k > 0.6, 8)])
        print(name, "aprons", [(int(m), round(float(a[m]), 1)) for m in simple(np.clip(a, 0, 40), 1.2)])
