# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["laspy[lazrs]>=2.5,<3", "numpy>=2.2,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""Make the files that tools/land.py reads for Interlagos from the survey of the city. Nothing here ships.

INTERLAGOS=<folder of survey.py> LAND=<folder> uv run tools/interlagos/country.py

The laser points give the ground, and those of its plants the crowns. Their brightness tells asphalt from soil and
grass, which have the same hue in the picture. The houses are no part of the land: they come from the measured plans of
the city. The picture from the air of 2020 gives the colours, and Sentinel-2 those of the far country, which are the only
ones with an infrared band."""

import importlib.util
import json
import re
import sys
from pathlib import Path

import laspy
import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage as nd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import survey as lands  # noqa: E402
from usgs import cloud  # noqa: E402

spec = importlib.util.spec_from_file_location("interlagos_survey", HERE / "survey.py")
lap = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lap)

KEY = "interlagos"
FOLDER = lands.CACHE / KEY
OCTREE = "https://ept-m3dc-pmsp.s3.sa-east-1.amazonaws.com"
CLOSE = (324900, 7375730, 329000, 7379830)  # west, south, east, north of the fine land
FAR = (318900, 7369730, 335000, 7385830)  # the city to the horizon, read every 25 metres
DULL = 34  # the brightness of a laser point on asphalt is 10 to 30, on soil and grass 45 to 65
GROUND, CROWN = (2, 20), (5,)  # the classes of the survey. half of all points of the ground carry number 20


def store(name, data, box, step, kind="float32"):
    data = data[None] if data.ndim == 2 else data
    grid = from_origin(box[0], box[3], step, step)
    profile = dict(driver="GTiff", width=data.shape[2], height=data.shape[1], count=len(data), dtype=kind, crs=lap.ZONE)
    with rasterio.open(FOLDER / (name + ".tif"), "w", **profile, transform=grid, compress="deflate") as out:
        out.write(data.astype(kind))
    print(name, data.shape, float(data.min()), float(data.max()), flush=True)


def laid(points, box, step, how):
    """one number for each cell with a point in it. the first row is the northern one."""
    high, wide = round((box[3] - box[1]) / step), round((box[2] - box[0]) / step)
    column, row = (points[:, 0] / step).astype(int), high - 1 - (points[:, 1] / step).astype(int)
    inside = (column >= 0) & (row >= 0) & (column < wide) & (row < high)
    at, z = (row * wide + column)[inside], points[inside, 2]
    if how == "mean":
        count = np.bincount(at, minlength=high * wide)
        out = np.bincount(at, z, high * wide) / np.maximum(count, 1)
        out[count == 0] = np.nan
    else:
        out = np.full(high * wide, -np.inf)
        np.maximum.at(out, at, z)
        out[np.isinf(out)] = np.nan
    return out.reshape(high, wide)


def close(heights):
    """no light of the laser comes back from under a roof or from water. there the ground goes on from its edges."""
    there = ~np.isnan(heights)
    out, left = np.where(there, heights, 0), there.astype(float)
    for size in (0.7, 1.5, 3, 6, 12, 24, 48):
        weight = nd.gaussian_filter(there.astype(float), size)
        around = nd.gaussian_filter(np.where(there, heights, 0), size) / np.maximum(weight, 1e-6)
        use = np.clip(weight * 8, 0, 1) * (1 - left)
        out, left = out + around * use, left + use
    return out / np.maximum(left, 1e-6)


def land(points, kind, box, step):
    ground = close(laid(points[np.isin(kind, GROUND)], box, step, "mean"))
    crown = laid(points[np.isin(kind, CROWN)], box, step, "most") - ground
    return ground, np.nan_to_num(np.where((crown > 1.5) & (crown < 40), crown, 0))


def read(name, box, depth):
    file = lap.ROOT / (name + ".npz")
    cloud(file, OCTREE, lap.ZONE, box, depth)
    data = np.load(file)
    return data["points"], data["kind"]


def pits():
    """the pit lane, as four corners on the map for each piece of it."""
    text = re.sub("//.*", "", (lands.ROOT / "deck/circuits/interlagos/lane.js").read_text())
    lane, behind, back = (np.array(json.loads(re.sub(r",\s*\]", "]", rows))) for rows in re.findall(r"= (\[.*?\]);", text, re.S))
    line, frame = lands.centre(KEY), lands.FRAMES[KEY]
    ahead = np.roll(line, -1, 0) - np.roll(line, 1, 0)
    left = ahead[:, ::-1] * [-1, 1] / np.linalg.norm(ahead, axis=1)[:, None]
    sides = []
    for rows in (lane, back):
        s = np.arange(rows[0, 0], rows[-1, 0], 4)
        near, far = (np.interp(s, rows[:, 0], rows[:, k])[:, None] for k in (1, 3))
        at = np.rint(s / 4309 * len(line)).astype(int) % len(line)
        sides.append((line[at] + left[at] * (near - 2.5), line[at] + left[at] * (far + 1)))
    middle, half = (behind[:, [0, 1]] + behind[:, [3, 4]]) / 2, (behind[:, [3, 4]] - behind[:, [0, 1]]) * 0.8
    sides.append([side * [1, -1] / frame["scale"] + [frame["east"], frame["north"]] for side in (middle - half, middle + half)])
    return [np.stack([a[i], b[i], b[i + 1], a[i + 1]]) for a, b in sides for i in range(len(a) - 1)]


def heights():
    ground, crown = land(*read("laser-near", CLOSE, 8), CLOSE, 1)
    # one point for each square metre leaves gaps in a crown.
    crown = nd.grey_closing(crown, 3)
    tarmac = np.zeros(ground.shape)
    # around the lap all ten points are here.
    for sheet in lap.SHEETS:
        with laspy.open(lap.ROOT / f"laser-{sheet}.laz") as file:
            las = file.read()
        x, y, z = np.asarray(las.x), np.asarray(las.y), np.asarray(las.z)
        box = [int(np.ceil(x.min())), int(np.ceil(y.min())), int(x.max()), int(y.max())]
        kind = np.asarray(las.classification)
        fine, tall = land(np.stack([x - box[0], y - box[1], z], 1), kind, box, 1)
        row, column = CLOSE[3] - box[3], box[0] - CLOSE[0]
        at = np.s_[row : row + len(fine), column : column + fine.shape[1]]
        ground[at], crown[at] = fine, tall
        low = np.isin(kind, GROUND)
        bright = laid(np.stack([x - box[0], y - box[1], np.asarray(las.intensity)], 1)[low], box, 1, "mean")
        tarmac[at] = np.clip((DULL - nd.median_filter(np.where(np.isnan(bright), 99, bright), 3)) / 8, 0, 1)
    # the triangles of the land are coarse, so its ground lies half a metre under the pit lane that the game draws.
    bed = [({"type": "Polygon", "coordinates": [[*piece.tolist(), piece[0].tolist()]]}, 1) for piece in pits()]
    ground -= 0.5 * rasterize(bed, ground.shape, transform=from_origin(CLOSE[0], CLOSE[3], 1, 1), all_touched=True)
    store("ground", ground, CLOSE, 1)
    store("tops", ground + crown, CLOSE, 1)
    store("tarmac", tarmac, CLOSE, 1)
    ground, crown = land(*read("laser-wide", FAR, 6), FAR, 25)
    store("wide-ground", ground, FAR, 25)
    # single trees in a street are no forest.
    store("wide-tops", ground + np.where(nd.uniform_filter((crown > 4).astype(float), 3) > 0.8, crown * 0.8, 0), FAR, 25)


def picture():
    file = lap.ROOT / "air-near.tif"
    lap.picture(file, "ORTO_RGB_2020", CLOSE, 0.5)
    with rasterio.open(file) as src:
        data = src.read().astype(np.float32)
    store("summer", (data[:, ::2, ::2] + data[:, 1::2, ::2] + data[:, ::2, 1::2] + data[:, 1::2, 1::2]) / 4 + 0.5, CLOSE, 1, "uint8")


if __name__ == "__main__":
    FOLDER.mkdir(parents=True, exist_ok=True)
    lands.satellite(FOLDER, KEY)
    heights()
    picture()
