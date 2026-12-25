# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "laspy[lazrs]>=2.5,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Fetch the open survey of the Austin circuit into $AUSTIN (default artifacts/austin).

The picture from the air of January 2021 at 0.15 m (Texas Geographic Information Office, CC0) and
the one of August 2024 at 0.6 m (USDA NAIP), laser points and ground heights of 2017 (USGS 3DEP).
The outline of the lap (bacinger/f1-circuits, MIT) gives only the route. For the land to the horizon: heights at 10 m
(USGS 3DEP), the surface with its trees at 30 m (Copernicus DEM) and the colours at 10 m (ESA WorldCover, Sentinel-2,
CC BY 4.0). Everything lands in UTM zone 14 north, metres."""

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
import rasterio
from rasterio.enums import Resampling
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from usgs import cloud, get, window

ROOT = Path(os.environ.get("AUSTIN", Path(__file__).resolve().parents[2] / "artifacts/austin"))
ZONE = 26914
# west, south, east, north: the lap, and the land that a driver sees behind it.
LAP = (630450, 3333750, 632700, 3335250)
NEAR = (629450, 3332750, 633700, 3336250)
TREES = (629850, 3333150, 633300, 3335850)
WIDE = (622800, 3325700, 640400, 3343300)
SERVICE = "https://imagery.geographic.texas.gov/server/rest/services/StratMap/StratMap21_NCCIR_CapArea_Brazos_Kerr/ImageServer/exportImage?"
NAIP = "https://naipeuwest.blob.core.windows.net/naip/v002/tx/2024/tx_060cm_2024/30097/m_%s_14_060_20240821.tif"
COUNTRY = "/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n31w098/USGS_13_n31w098.tif"
SURFACE = "/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N30_00_W098_00_DEM/Copernicus_DSM_COG_10_N30_00_W098_00_DEM.tif"
SENTINEL = "/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/N30/ESA_WorldCover_10m_2021_v200_N30W098_S2RGBNIR.tif"
HEIGHTS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/TX_Central_B1_2017/TIFF/USGS_one_meter_%s_TX_Central_B1_2017.tif"

OUTLINE = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/us-2012.geojson"


def picture(target, pixel=0.15, tile=2000):
    """the picture of the state comes from a service that cuts and turns it: red, green, blue, infrared."""
    if target.exists():
        return
    west, south, east, north = LAP
    width, height = round((east - west) / pixel), round((north - south) / pixel)
    profile = dict(driver="GTiff", dtype="uint8", count=4, width=width, height=height, crs=ZONE)
    profile |= dict(transform=from_origin(west, north, pixel, pixel), tiled=True, compress="deflate", BIGTIFF="YES")

    def cut(place):
        column, row = place
        wide, high = min(tile, width - column), min(tile, height - row)
        x, y = west + column * pixel, north - row * pixel
        query = dict(bbox=f"{x},{y - high * pixel},{x + wide * pixel},{y}", bboxSR=ZONE, imageSR=ZONE, size=f"{wide},{high}")
        query |= dict(format="tiff", pixelType="U8", interpolation="RSP_BilinearInterpolation", f="image")
        with MemoryFile(get(f"{SERVICE}{urlencode(query)}")) as file, file.open() as src:
            return row, column, src.read()

    data = np.zeros((4, height, width), "u1")
    places = [(c, r) for r in range(0, height, tile) for c in range(0, width, tile)]
    for row, column, part in ThreadPoolExecutor(4).map(cut, places):
        data[:, row : row + part.shape[1], column : column + part.shape[2]] = part
    with rasterio.open(target, "w", **profile) as out:
        out.write(data)


def country(target, url, pixel=10):
    """the wide land on the grid of the zone. the box lies inside one file of a degree."""
    if target.exists():
        return
    west, south, east, north = WIDE
    grid = dict(crs=ZONE, transform=from_origin(west, north, pixel, pixel), width=(east - west) // pixel, height=(north - south) // pixel)
    with rasterio.open(url) as src, WarpedVRT(src, resampling=Resampling.cubic, **grid) as part:
        out = part.read()
    with rasterio.open(target, "w", driver="GTiff", dtype=out.dtype, count=len(out), compress="deflate", **grid) as file:
        file.write(out)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    jobs = [lambda: picture(ROOT / "air-2021.tif"), lambda: (ROOT / "us-2012.geojson").write_bytes(get(OUTLINE))]
    jobs += [lambda q=q: window(ROOT / f"air-2024-{q[-2:]}.tif", NAIP % q, NEAR) for q in ("3009751_se", "3009752_sw")]
    jobs += [lambda q=q: window(ROOT / f"ground-{q}.tif", HEIGHTS % q, NEAR) for q in ("x62y334", "x63y334")]
    # a point about every 0.4 m
    jobs.append(lambda: cloud(ROOT / "points-2017.npz", "USGS_LPC_TX_Central_B1_2017_LAS_2019", ZONE, LAP, 12))
    # and one about every 0.8 m for the trees around the circuit.
    jobs.append(lambda: cloud(ROOT / "points-trees.npz", "USGS_LPC_TX_Central_B1_2017_LAS_2019", ZONE, TREES, 11))
    jobs.append(lambda: country(ROOT / "wide-ground.tif", COUNTRY))
    jobs.append(lambda: country(ROOT / "wide-tops.tif", SURFACE))
    jobs.append(lambda: country(ROOT / "satellite.tif", SENTINEL))
    list(ThreadPoolExecutor(len(jobs)).map(lambda job: job(), jobs))
