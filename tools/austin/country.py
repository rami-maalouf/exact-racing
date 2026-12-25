# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.1,<3", "rasterio>=1.4,<2", "scipy>=1.15,<2"]
# ///
"""Make the files that tools/land.py reads for Austin from the open survey. Nothing here ships.

AUSTIN=<folder of survey.py> LAND=<folder> uv run tools/austin/country.py

The survey of 2017 gives the ground, and the points that it calls plants give the crowns, so no roof becomes a tree. The
pictures from the air of August 2024 give the colours, what is alive (with their infrared band), and the bushes that
grew since the survey."""

import os
import shutil
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

FROM = Path(os.environ["AUSTIN"])
FOLDER = Path(os.environ["LAND"]) / "austin"
ZONE = "EPSG:26914"
BOX = (629450, 3332750, 633700, 3336250)  # west, south, east, north of the ground
TREES = (629850, 3333150, 633300, 3335850)  # where the laser points are here
AIR = (629450, 3333234, 633700, 3336250)  # both pictures reach so far south
MIDDLE, HIGH = 4, 5  # the classes of plants that are taller than a bush


def shape(box):
    return box[3] - box[1], box[2] - box[0]


def store(name, data, box, kind="float32"):
    data = data[None] if data.ndim == 2 else data
    profile = dict(driver="GTiff", width=data.shape[2], height=data.shape[1], count=len(data), dtype=kind, crs=ZONE)
    with rasterio.open(FOLDER / (name + ".tif"), "w", **profile, transform=from_origin(box[0], box[3], 1, 1), compress="deflate") as out:
        out.write(data.astype(kind))
    print(name, data.shape, float(np.nanmin(data)), float(np.nanmax(data)), flush=True)


def laid(names, box, bands, how):
    """the parts of a survey on one grid of a metre. a later part fills what the earlier ones left open."""
    out = np.full((len(bands), *shape(box)), np.nan, np.float32)
    for name in names:
        with rasterio.open(FROM / (name + ".tif")) as source:
            for k, band in enumerate(bands):
                part = np.full(shape(box), np.nan, np.float32)
                values = source.read(band).astype(np.float32)
                if source.nodata is not None:
                    values[values == source.nodata] = np.nan
                reproject(values, part, src_transform=source.transform, src_crs=source.crs, src_nodata=np.nan,
                          dst_transform=from_origin(box[0], box[3], 1, 1), dst_crs=ZONE, dst_nodata=np.nan, resampling=how)
                out[k] = np.where(np.isnan(out[k]), part, out[k])
    return out


def linear(c):
    c = c / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def part(data, frame, box):
    """the same places of a larger grid."""
    row, column = frame[3] - box[3], box[0] - frame[0]
    return data[..., row : row + box[3] - box[1], column : column + box[2] - box[0]]


def since(crown, air):
    """a tree of the survey is dark and alive in the picture, and dry grass is neither. such a place without a crown is a
    bush that came later: as high as it is wide."""
    red, infrared = linear(air[0]), linear(air[3])
    dark = linear(air[:3]).mean(0) < 0.13
    alive = infrared - red > 0.35 * (infrared + red)
    free = nd.maximum_filter(crown, 7) < 1.5
    bush = nd.binary_opening(dark & alive & free, iterations=1)
    label, count = nd.label(bush)
    size = nd.sum_labels(bush, label, np.arange(count + 1))
    # a pond or a field that is alive as a whole is no bush.
    bush &= (size[label] > 5) & (size[label] < 3000)
    dome = 1.2 + 1.1 * nd.distance_transform_edt(np.pad(bush, 1))[1:-1, 1:-1]
    print("bushes since the survey", int(((size > 5) & (size < 3000)).sum()), "share", bush.mean().round(4), flush=True)
    return np.where(bush, np.minimum(dome, 5), crown)


def crowns(ground, air):
    """the highest plant over every square metre."""
    data = np.load(FROM / "points-trees.npz")
    plants = np.isin(data["kind"], (MIDDLE, HIGH))
    points = data["points"][plants]
    high, wide = shape(TREES)
    column, row = points[:, 0].astype(int), high - 1 - points[:, 1].astype(int)
    inside = (column >= 0) & (row >= 0) & (column < wide) & (row < high)
    top = np.full(high * wide, -np.inf, np.float32)
    np.maximum.at(top, (row * wide + column)[inside], points[inside, 2])
    top = top.reshape(high, wide)
    low = part(ground, BOX, TREES)
    crown = np.where(np.isfinite(top), top - low, 0)
    # a wire or a bird is no crown.
    crown = np.where((crown > 1.5) & (crown < 30), crown, 0)
    crown = np.where(nd.uniform_filter((crown > 0).astype(np.float32), 3) > 0.3, nd.grey_closing(crown, 3), 0)
    # the picture ends 84 m before the points do.
    seen = (TREES[0], AIR[1], TREES[2], TREES[3])
    crown[: seen[3] - seen[1]] = since(crown[: seen[3] - seen[1]], part(air, AIR, seen))
    return low + crown


if __name__ == "__main__":
    FOLDER.mkdir(parents=True, exist_ok=True)
    ground = laid(["ground-x63y334", "ground-x62y334"], BOX, [1], Resampling.bilinear)[0]
    # where the survey has no number, the nearest one is good enough.
    near = nd.distance_transform_edt(np.isnan(ground), return_distances=False, return_indices=True)
    ground = ground[tuple(near)]
    store("ground", ground, BOX)
    air = np.nan_to_num(laid(["air-2024-se", "air-2024-sw"], AIR, [1, 2, 3, 4], Resampling.average))
    store("tops", crowns(ground, air), TREES)
    store("summer", air[:3] + 0.5, AIR, "uint8")
    store("infrared", air[[3, 0]] + 0.5, AIR, "uint8")
    for name in ("satellite", "wide-ground", "wide-tops"):
        shutil.copyfile(FROM / (name + ".tif"), FOLDER / (name + ".tif"))
