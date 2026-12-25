"""Read parts of the open surveys of the United States. A survey script of a circuit imports this.
cloud() reads any other octree of laser points too, when its name is an address.

Laser points of the USGS lie on the web as an octree, height models and the pictures of NAIP as
tiled TIFF files, so nobody has to fetch a whole county. All of it is in the public domain."""

import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

import laspy
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window, from_bounds

BUCKET = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public"
os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"


def get(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "survey-fetch"}), timeout=60) as reply:
                return reply.read()
        except OSError:
            if attempt == 3:
                raise


def nodes(root, info, box, depth):
    """walk the octree and name each block of points that touches the box."""
    x0, y0, z0, x1, *_ = info["bounds"]
    size = x1 - x0
    found, pages, seen = {}, ["0-0-0-0"], {}
    while pages:
        for page in ThreadPoolExecutor(16).map(
            lambda k: json.loads(get(f"{root}/ept-hierarchy/{k}.json")), pages
        ):
            seen.update(page)
        pages = []
        for key, count in seen.items():
            d, x, y, _ = map(int, key.split("-"))
            cell = size / 2**d
            west, south = x0 + x * cell, y0 + y * cell
            if d > depth or west > box[2] or south > box[3] or west + cell < box[0] or south + cell < box[1]:
                continue
            if count == -1:
                pages.append(key)
            elif count:
                found[key] = count
        seen = {}
    return found


def cloud(target, name, crs, box, depth):
    """the laser points of a box in a UTM zone: metres from its south west corner, class and intensity."""
    if target.exists():
        return
    root = name if "://" in name else f"{BUCKET}/{name}"
    info = json.loads(get(f"{root}/ept.json"))
    grid = int(info["srs"]["horizontal"])
    out = Transformer.from_crs(crs, grid, always_xy=True)
    back = Transformer.from_crs(grid, crs, always_xy=True)
    west, south = out.transform(box[0], box[1])
    east, north = out.transform(box[2], box[3])
    keys = nodes(root, info, (west - 60, south - 60, east + 60, north + 60), depth)
    print(name, len(keys), "blocks", sum(keys.values()) / 1e6, "M points", flush=True)

    def block(key):
        las = laspy.read(io.BytesIO(get(f"{root}/ept-data/{key}.laz")))
        x, y = back.transform(np.asarray(las.x), np.asarray(las.y))
        inside = (x > box[0]) & (x < box[2]) & (y > box[1]) & (y < box[3])
        return (
            np.stack([x - box[0], y - box[1], np.asarray(las.z)], 1)[inside].astype("f4"),
            np.asarray(las.classification)[inside].astype("u1"),
            np.minimum(np.asarray(las.intensity)[inside], 65535).astype("u2"),
        )

    parts = list(ThreadPoolExecutor(24).map(block, keys))
    points, kind, shine = [np.concatenate(p) for p in zip(*parts)]
    np.savez(target, points=points, kind=kind, shine=shine)


def window(target, url, box):
    """the part of a height model or a picture that lies in the box."""
    if target.exists():
        return
    with rasterio.open(url) as src:
        part = from_bounds(*box, src.transform).round_offsets().round_lengths()
        part = part.intersection(Window(0, 0, src.width, src.height))
        data = src.read(window=part)
        profile = {k: src.profile[k] for k in ("driver", "dtype", "count", "crs", "nodata")}
        profile |= dict(width=part.width, height=part.height, transform=src.window_transform(part), compress="deflate")
    with rasterio.open(target, "w", **profile) as out:
        out.write(data)
