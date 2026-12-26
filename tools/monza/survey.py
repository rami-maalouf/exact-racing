# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow>=11,<12", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.14,<2"]
# ///
"""Fetch the open survey of Monza into $LAND/monza (default artifacts/land/monza). Nothing here ships.

The picture from the air is the one of agea (2024). The heights are the 1 m laser model of the italian ministry of
the environment, flown in 2009 and 2010: the ground, the first echo with trees and roofs, and the last echo.
Both are cc by 4.0. The country to the horizon has the 30 m model of copernicus and the satellite picture of esa worldcover.
The ministry packs its cells on request, so the first run waits some minutes."""

import io
import json
import math
import os
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
import rasterio
from PIL import Image
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy.ndimage import binary_closing, binary_dilation, binary_opening, gaussian_filter, generate_binary_structure, grey_opening, label

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import survey

ROOT = Path(os.environ.get("LAND") or Path(__file__).resolve().parents[2] / "artifacts/land") / "monza"
ZONE = 32632
BOX = (521200, 5050600, 523700, 5053700)  # west, south, east, north in metres of the zone: the lap and 400 m around it
AIR = "https://geoportale.agea.gov.it/image/rest/services/AgEA/Ortofoto_AgEA_2024/ImageServer/tile/18"
GRID = "https://gis.platform.sim.mase.gov.it/portalgis/rest/services/Hosted/Grigliato_lidar/FeatureServer/2/query"
ORDERS = "https://sim.mase.gov.it/core/api/esri/api/v1/downloads"
CELLS = [(e, n) for e in (927, 928, 929, 930) for n in (4560, 4561, 4562, 4563, 4564)]  # west and south in hundredths of a degree


def get(url, body=None):
    head = {"User-Agent": "Mozilla/5.0"} | ({"Content-Type": "application/json"} if body else {})
    for wait in (2, 8, 30, None):
        try:
            with urlopen(Request(url, body and json.dumps(body).encode(), head), timeout=300) as reply:
                return reply.read()
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)


def air(step=0.4):
    """the tiles of level 18, laid on the metric grid."""
    n = 2**18
    world = 20037508.342789244
    corners = rasterio.warp.transform_bounds(ZONE, 4326, *BOX)
    at = lambda lon, lat: ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    (x0, y0), (x1, y1) = (map(int, at(*p)) for p in ((corners[0], corners[3]), (corners[2], corners[1])))
    tiles = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    whole = np.zeros((3, (y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), "u1")
    with ThreadPoolExecutor(8) as pool:
        for (x, y), data in zip(tiles, pool.map(lambda t: get(f"{AIR}/{t[1]}/{t[0]}"), tiles)):
            row, column = (y - y0) * 256, (x - x0) * 256
            whole[:, row : row + 256, column : column + 256] = np.moveaxis(np.asarray(Image.open(io.BytesIO(data)).convert("RGB")), 2, 0)
    pixel = 2 * world / n / 256
    save("air", whole, 3857, from_origin(x0 * 256 * pixel - world, world - y0 * 256 * pixel, pixel, pixel), step, Resampling.cubic)


def laser(name, product):
    """the cells of one product of the ministry, as its download page orders them."""
    folder = ROOT / name
    folder.mkdir(exist_ok=True)
    west, south, east, north = min(e for e, _ in CELLS) / 100, min(n for _, n in CELLS) / 100, max(e for e, _ in CELLS) / 100 + 0.01, max(n for _, n in CELLS) / 100 + 0.01
    if not any(folder.glob("*.tiff")):
        box = f"{west + 0.001},{south + 0.001},{east - 0.001},{north - 0.001}"
        rows = json.loads(get(f"{GRID}?where=1%3D1&geometry={box}&geometryType=esriGeometryEnvelope&inSR=4326&outFields=*&returnGeometry=false&f=json"))["features"]
        order = [{k: str(row["attributes"][k]) for k in ("fid", "tavola", "regione", "contratto")} for row in rows]
        body = {"canale": "PST2", "prodotto": "LIDAR_2014", "layer": product, "tileList": order, "metadataList": []}
        session = json.loads(get(ORDERS, body))["idSessione"]
        while not (state := json.loads(get(f"{ORDERS}/{session}")))["urls"]:
            time.sleep(20)
        for url in state["urls"]:
            with zipfile.ZipFile(io.BytesIO(get(f"{ORDERS}/{session}/file/{url.rsplit('/', 1)[1]}"))) as pack:
                for file in pack.namelist():
                    if file.endswith(".tiff"):
                        (folder / Path(file).name).write_bytes(pack.read(file))
    whole = np.full((round((north - south) * 1e5), round((east - west) * 1e5)), np.nan, "f4")
    for file in folder.glob("*.tiff"):
        with rasterio.open(file) as cell:
            row, column = round((north - cell.bounds.top) * 1e5), round((cell.bounds.left - west) * 1e5)
            part = cell.read(1)
            whole[row : row + 1000, column : column + 1000] = np.where(part < -100, np.nan, part)
    np.save(ROOT / f"{name}.npy", whole)
    (ROOT / f"{name}.json").write_text(json.dumps({"west": west, "north": north, "step": 1e-5}))
    save(name, whole[None], 4326, from_origin(west, north, 1e-5, 1e-5), 1, Resampling.bilinear)


def save(name, bands, crs, at, step, how):
    west, south, east, north = BOX
    out = np.zeros((len(bands), round((north - south) / step), round((east - west) / step)), bands.dtype)
    where = from_origin(west, north, step, step)
    reproject(bands, out, src_transform=at, src_crs=crs, dst_transform=where, dst_crs=ZONE, resampling=how)
    with rasterio.open(ROOT / f"{name}.tif", "w", driver="GTiff", width=out.shape[2], height=out.shape[1], count=len(out), dtype=out.dtype, crs=ZONE, transform=where, compress="deflate") as file:
        file.write(out)
    print(name, out.shape, "empty" if out.dtype == "u1" else f"without a value {np.isnan(out).mean():.2%}")


def route():
    """the first line of the trace, from the f1 circuits of github.com/bacinger, mit."""
    (ROOT / "it-1922.geojson").write_bytes(get("https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/it-1922.geojson"))


def paved():
    """how much of each metre is asphalt or concrete: grey in the picture, under the open sky and no roof."""
    with rasterio.open(ROOT / "ground.tif") as low, rasterio.open(ROOT / "tops.tif") as high, rasterio.open(ROOT / "air.tif") as file:
        form, above, colour = low.profile, high.read(1) - low.read(1), np.zeros((3, *low.shape), "f4")
        for band in range(3):
            reproject(rasterio.band(file, band + 1), colour[band], dst_transform=low.transform, dst_crs=ZONE, resampling=Resampling.average)
    red, green, blue = colour
    light = colour.mean(0)
    # soil and gravel are yellow, grass is green and shade is dark. the old concrete of the banking is only a little warm.
    grey = (red - blue < np.interp(light, (60, 110, 200), (16, 14, 26))) & (green - np.maximum(red, blue) < 6) & (light > 62)
    ring = generate_binary_structure(2, 1)
    grey = binary_opening(binary_closing(grey, ring, iterations=2), ring, iterations=1)
    names, _ = label(grey)
    grey &= (np.bincount(names.ravel()) > 80)[names] & (names > 0)
    grey &= ~binary_dilation(np.nan_to_num(above) > 2.5, iterations=1)
    with rasterio.open(ROOT / "tarmac.tif", "w", **form) as file:
        file.write(grey.astype("f4"), 1)
    print("tarmac", f"{grey.mean():.1%} paved")


def picture():
    """the picture as an array for tools/tarmac.py, which gets this folder as its first argument."""
    with rasterio.open(ROOT / "air.tif") as file:
        np.save(ROOT / "picture-2024.npy", file.read([1, 2, 3]))
        (ROOT / "picture-2024.json").write_text(json.dumps({"corner": [file.transform.c, -file.transform.f], "step": file.transform.a}))


def country(reach=9000, step=25):
    """the plain and the first hills. the model of copernicus sees the top of houses and trees, so the ground is the lowest place around."""
    west, north = round(np.mean(BOX[::2])) - reach, round(np.mean(BOX[1::2])) + reach
    where, size = from_origin(west, north, step, step), 2 * reach // step
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    tops = np.zeros((size, size), "f4")
    with rasterio.open("/vsicurl/" + survey.COPERNICUS % (45, 9, 45, 9)) as source:
        reproject(rasterio.band(source, 1), tops, dst_transform=where, dst_crs=ZONE, resampling=Resampling.bilinear)
    ground = gaussian_filter(grey_opening(gaussian_filter(tops, 0.7), 13), 3)
    # the two models have two zeros. they meet at the fields around the lap.
    with rasterio.open(ROOT / "ground.tif") as laser:
        near = np.full_like(ground, np.nan)
        reproject(rasterio.band(laser, 1), near, dst_transform=where, dst_crs=ZONE, resampling=Resampling.average, src_nodata=np.nan, dst_nodata=np.nan)
    lift = np.nanmedian(near - ground)
    ground, tops = ground + lift, tops + lift
    for name, heights in (("wide-ground", ground), ("wide-tops", np.maximum(tops, ground))):
        with rasterio.open(ROOT / f"{name}.tif", "w", driver="GTiff", width=size, height=size, count=1, dtype="float32", crs=ZONE, transform=where, compress="deflate") as file:
            file.write(heights, 1)
    print("wide", tops.shape, ground.min(), tops.max())
    survey.satellite(ROOT, "monza")
    if not (ROOT / "summer.tif").exists():
        (ROOT / "summer.tif").symlink_to("air.tif")


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    jobs = {"route": route, "air": air, "ground": lambda: laser("ground", "dtm_1x1"), "tops": lambda: laser("tops", "dsm_first_1x1"), "last": lambda: laser("last", "dsm_last_1x1"), "paved": paved, "picture": picture, "country": country}
    for name in sys.argv[1:] or jobs:
        jobs[name]()
