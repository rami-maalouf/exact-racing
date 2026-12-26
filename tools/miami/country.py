# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.1,<3", "rasterio>=1.4,<2", "scipy>=1.15,<2"]
# ///
"""Make the files that tools/land.py reads for Miami from the open survey. Nothing here ships.

MIAMI=<folder of survey.py> LAND=<folder> uv run tools/miami/country.py

The laser flight of february 2024 gives the ground and the crowns: a crown is what stands on ground that is alive in the
picture from the air and is rough, so no roof becomes a tree. The picture of november 2025 gives the colours and, with its
infrared band, what is alive."""

import os
import shutil
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

FROM = Path(os.environ["MIAMI"])
FOLDER = Path(os.environ["LAND"]) / "miami"
ZONE = "EPSG:26917"
BOX = (574700, 2870000, 578100, 2872600)  # west, south, east, north


AIR = 575052  # where the picture from the air begins in the west

# two ramps of the motorway lie on banks beside the lap: the way of their middle in metres of the zone, half their width
# with the walls, and the height of the land beside them. the game builds the ramps, so the land goes on below.
FRAME = (576219.1610100254, 2871454.5430890336, 1.0011682)
RAMPS = [
    ([(500, -38.8), (540, -37.9), (610, -35.4), (680, -32.6), (735, -30.3), (760, -29)], 9.2, 1.6),
    ([(845, 45.6), (875, 43)], 7.6, 4.0),
]


def lowered(ground):
    z, x = np.mgrid[: ground.shape[0], : ground.shape[1]] + 0.5
    x, z = (BOX[0] + x - FRAME[0]) * FRAME[2], (FRAME[1] - BOX[3] + z) * FRAME[2]
    for line, half, level in RAMPS:
        for (ax, az), (bx, bz) in zip(line, line[1:]):
            t = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)
            near = (t > 0) & (t < 1) & (np.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < half)
            ground = np.where(near, np.minimum(ground, level), ground)
    return ground


# the canal in the north: its middle and half its width. the survey gives the level of the water, and the bed lies deeper.
CANAL = ([-1500, -1000, -400, 200, 800, 1300, 1850], [-184.5, -167.5, -145.5, -124.5, -103.5, -86.5, -64.5], 23)


def dug(ground):
    z, x = np.mgrid[: ground.shape[0], : ground.shape[1]] + 0.5
    x, z = (BOX[0] + x - FRAME[0]) * FRAME[2], (FRAME[1] - BOX[3] + z) * FRAME[2]
    return np.where((np.abs(z - np.interp(x, CANAL[0], CANAL[1])) < CANAL[2]) & (ground < 0.3), -1.2, ground)


def shape(box):
    return box[3] - box[1], box[2] - box[0]


def store(name, data, kind="float32", west=BOX[0]):
    data = data[None] if data.ndim == 2 else data
    profile = dict(driver="GTiff", width=data.shape[2], height=data.shape[1], count=len(data), dtype=kind, crs=ZONE)
    with rasterio.open(FOLDER / (name + ".tif"), "w", **profile, transform=from_origin(west, BOX[3], 1, 1), compress="deflate") as out:
        out.write(data.astype(kind))
    print(name, data.shape, float(np.nanmin(data)), float(np.nanmax(data)), flush=True)


def laid(name, bands, how):
    """a part of the survey on one grid of a metre."""
    out = np.full((len(bands), *shape(BOX)), np.nan, np.float32)
    with rasterio.open(FROM / (name + ".tif")) as source:
        for k, band in enumerate(bands):
            values = source.read(band).astype(np.float32)
            if source.nodata is not None:
                values[values == source.nodata] = np.nan
            reproject(values, out[k], src_transform=source.transform, src_crs=source.crs, src_nodata=np.nan,
                      dst_transform=from_origin(BOX[0], BOX[3], 1, 1), dst_crs=ZONE, dst_nodata=np.nan, resampling=how)
    return out


def highest(data):
    """the highest point over every square metre, and how far the points of it lie apart in height."""
    points, kind = data["points"], data["kind"]
    points = points[(kind == 1) | (kind == 2)]
    high, wide = shape(BOX)
    column, row = points[:, 0].astype(int).clip(0, wide - 1), high - 1 - points[:, 1].astype(int).clip(0, high - 1)
    top, low = np.full(high * wide, -np.inf, np.float32), np.full(high * wide, np.inf, np.float32)
    np.maximum.at(top, row * wide + column, points[:, 2])
    np.minimum.at(low, row * wide + column, points[:, 2])
    top, low = top.reshape(high, wide), low.reshape(high, wide)
    return np.where(np.isfinite(top), top, np.nan), np.where(np.isfinite(top), top - low, 0)


def linear(c):
    c = c / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


if __name__ == "__main__":
    FOLDER.mkdir(parents=True, exist_ok=True)
    ground = laid("ground-2024", [1], Resampling.bilinear)[0]
    # where the survey has no number, the nearest one is good enough.
    near = nd.distance_transform_edt(np.isnan(ground), return_distances=False, return_indices=True)
    ground = ground[tuple(near)]
    bank, ground = ground, dug(lowered(ground))
    store("ground", ground)
    air = np.nan_to_num(laid("air-2025", [1, 2, 3, 4], Resampling.average))
    top, loose = highest(np.load(FROM / "points-2024.npz"))
    above = np.where(np.isnan(top), 0, top - bank)
    red, infrared = linear(air[0]), linear(air[3])
    alive = nd.binary_opening(infrared - red > 0.25 * (infrared + red), iterations=1)
    # what is bright, but dull in the infrared, is asphalt, gravel, paint or a roof.
    hard = nd.gaussian_filter((infrared - red < 0.04 * (infrared + red)).astype(np.float32), 1)
    store("tarmac", np.where(air.max(0) > 0, hard, 0))
    # leaves let some of the light through, so points lie at many heights below them. a roof gives them all at one.
    rough = nd.uniform_filter((loose > 1).astype(np.float32), 3) > 0.45
    crown = np.where(alive & rough & (above > 1.5) & (above < 26), above, 0)
    crown = np.where(nd.uniform_filter((crown > 0).astype(np.float32), 3) > 0.3, nd.grey_closing(crown, 3), 0)
    print("under crowns", (crown > 0).mean().round(3), flush=True)
    store("tops", ground + crown)
    # the picture begins some way east of the box, and what is black there would count as a colour.
    air = air[..., AIR - BOX[0] :]
    store("summer", air[:3] + 0.5, "uint8", AIR)
    store("infrared", air[[3, 0]] + 0.5, "uint8", AIR)
    # where the satellite saw nothing the tool expects black.
    with rasterio.open(FROM / "satellite.tif") as source, rasterio.open(FOLDER / "satellite.tif", "w", **source.profile | {"nodata": None}) as out:
        out.write(np.nan_to_num(source.read()))
    for name in ("wide-ground", "wide-tops"):
        shutil.copyfile(FROM / (name + ".tif"), FOLDER / (name + ".tif"))
