# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "laspy[lazrs]>=2.5,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Fetch the public domain survey of the Las Vegas circuit into $VEGAS (default artifacts/vegas).

Laser points of 2022 (USGS 3DEP), ground heights at 1 m of 2022 and 2016 (USGS) and aerial pictures
of 2022 and 2024 (USDA NAIP). Everything lands in UTM zone 11 north, metres."""

import io
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import laspy
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds

ROOT = Path(os.environ.get("VEGAS", Path(__file__).resolve().parents[2] / "artifacts/vegas"))
BUCKET = "https://s3-us-west-2.amazonaws.com/usgs-lidar-public"
CLOUDS = {"2022": "NV_ClarkCo_2_B22"}
ELEVATION = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects"
HEIGHTS = {
    "2022": "NV_ClarkCounty_B22/TIFF/USGS_1M_11_x66y400_NV_ClarkCounty_B22.tif",
    "2016": "NV_Las_Vegas_Region_2016_A16/TIFF/USGS_1M_11_x66y400_NV_Las_Vegas_Region_2016_A16.tif",
}
NAIP = "https://naipeuwest.blob.core.windows.net/naip/v002/nv/{y}/nv_060cm_{y}/36115/m_{q}_11_060_{d}.tif"
PICTURES = {"2022": "20220611", "2024": "20240516"}
QUADS = ["3611563_ne", "3611555_se"]
# west, south, east, north: the lap and the hotels that a driver sees behind it.
BOX = (663700, 3997000, 666200, 3999900)


def get(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "survey-fetch"}), timeout=60) as reply:
                return reply.read()
        except OSError:
            if attempt == 3:
                raise


def nodes(name, info, box, depth):
    """walk the octree and name each block of points that touches the box."""
    x0, y0, z0, x1, *_ = info["bounds"]
    size = x1 - x0
    found, pages, seen = {}, ["0-0-0-0"], {}
    while pages:
        for page in ThreadPoolExecutor(16).map(
            lambda k: json.loads(get(f"{BUCKET}/{name}/ept-hierarchy/{k}.json")), pages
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


def cloud(year, depth):
    target = ROOT / f"points-{year}.npz"
    if target.exists():
        return
    name = CLOUDS[year]
    info = json.loads(get(f"{BUCKET}/{name}/ept.json"))
    out = Transformer.from_crs(26911, 3857, always_xy=True)
    back = Transformer.from_crs(3857, 26911, always_xy=True)
    west, south = out.transform(BOX[0], BOX[1])
    east, north = out.transform(BOX[2], BOX[3])
    keys = nodes(name, info, (west - 60, south - 60, east + 60, north + 60), depth)
    print(year, len(keys), "blocks", sum(keys.values()) / 1e6, "M points", flush=True)

    def block(key):
        las = laspy.read(io.BytesIO(get(f"{BUCKET}/{name}/ept-data/{key}.laz")))
        x, y = back.transform(np.asarray(las.x), np.asarray(las.y))
        inside = (x > BOX[0]) & (x < BOX[2]) & (y > BOX[1]) & (y < BOX[3])
        return (
            np.stack([x - BOX[0], y - BOX[1], np.asarray(las.z)], 1)[inside].astype("f4"),
            np.asarray(las.classification)[inside].astype("u1"),
            np.minimum(np.asarray(las.intensity)[inside], 65535).astype("u2"),
        )

    parts = list(ThreadPoolExecutor(24).map(block, keys))
    points, kind, shine = [np.concatenate(p) for p in zip(*parts)]
    np.savez(target, points=points, kind=kind, shine=shine)


def window(url, box, name):
    target = ROOT / name
    if target.exists():
        return
    with rasterio.open(url) as src:
        part = from_bounds(*box, src.transform).round_offsets().round_lengths()
        part = part.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        data = src.read(window=part)
        profile = {k: src.profile[k] for k in ("driver", "dtype", "count", "crs", "nodata")}
        profile |= dict(width=part.width, height=part.height, transform=src.window_transform(part), compress="deflate")
    with rasterio.open(target, "w", **profile) as out:
        out.write(data)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    jobs = [lambda y=y, p=p: window(f"{ELEVATION}/{p}", BOX, f"ground-{y}.tif") for y, p in HEIGHTS.items()]
    for y, d in PICTURES.items():
        for q in QUADS:
            jobs.append(lambda y=y, d=d, q=q: window(NAIP.format(y=y, d=d, q=q), BOX, f"air-{y}-{q[-2:]}.tif"))
    list(ThreadPoolExecutor(6).map(lambda job: job(), jobs))
    # a point about every 0.6 m
    cloud("2022", 11)
