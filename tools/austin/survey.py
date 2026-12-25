# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "laspy[lazrs]>=2.5,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Fetch the open survey of the Austin circuit into $AUSTIN (default artifacts/austin).

Pictures from the air of January 2019 and January 2021 at 0.15 m (Texas Geographic Information
Office, CC0) and of August 2024 at 0.6 m (USDA NAIP), laser points and ground heights of 2017
(USGS 3DEP). Everything lands in UTM zone 14 north, metres."""

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
import rasterio
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from usgs import cloud, get, window

ROOT = Path(os.environ.get("AUSTIN", Path(__file__).resolve().parents[2] / "artifacts/austin"))
ZONE = 26914
# west, south, east, north: the lap, and the land that a driver sees behind it.
LAP = (630450, 3333750, 632700, 3335250)
NEAR = (629450, 3332750, 633700, 3336250)
SERVICE = "https://imagery.geographic.texas.gov/server/rest/services/StratMap/"
STATE = {"2019": "StratMap19_NCCIR_CapArea", "2021": "StratMap21_NCCIR_CapArea_Brazos_Kerr"}
NAIP = "https://naipeuwest.blob.core.windows.net/naip/v002/tx/2024/tx_060cm_2024/30097/m_%s_14_060_20240821.tif"
HEIGHTS = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/TX_Central_B1_2017/TIFF/USGS_one_meter_%s_TX_Central_B1_2017.tif"


def picture(year, pixel=0.15, tile=2000):
    """the pictures of the state come from a service that cuts and turns them: red, green, blue, infrared."""
    target = ROOT / f"air-{year}.tif"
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
        with MemoryFile(get(f"{SERVICE}{STATE[year]}/ImageServer/exportImage?{urlencode(query)}")) as file, file.open() as src:
            return row, column, src.read()

    data = np.zeros((4, height, width), "u1")
    places = [(c, r) for r in range(0, height, tile) for c in range(0, width, tile)]
    for row, column, part in ThreadPoolExecutor(4).map(cut, places):
        data[:, row : row + part.shape[1], column : column + part.shape[2]] = part
    with rasterio.open(target, "w", **profile) as out:
        out.write(data)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    jobs = [lambda y=y: picture(y) for y in STATE]
    jobs += [lambda q=q: window(ROOT / f"air-2024-{q[-2:]}.tif", NAIP % q, NEAR) for q in ("3009751_se", "3009752_sw")]
    jobs += [lambda q=q: window(ROOT / f"ground-{q}.tif", HEIGHTS % q, NEAR) for q in ("x62y334", "x63y334")]
    # a point about every 0.4 m
    jobs.append(lambda: cloud(ROOT / "points-2017.npz", "USGS_LPC_TX_Central_B1_2017_LAS_2019", ZONE, LAP, 12))
    list(ThreadPoolExecutor(len(jobs)).map(lambda job: job(), jobs))
