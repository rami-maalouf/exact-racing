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
import sys
from pathlib import Path

import laspy
import numpy as np
import rasterio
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
