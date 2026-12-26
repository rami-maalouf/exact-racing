# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "laspy[lazrs]>=2.5,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Fetch the open survey of the Miami circuit into $MIAMI (default artifacts/miami).

The picture from the air of November 2025 at 0.3 m and the one of January 2023 (USDA NAIP), laser points and
ground heights of the flight of 2024 (USGS 3DEP). All of these are in the public domain. A radar picture of the Saturday
of the race of 2023 (Umbra Open Data, CC BY 4.0) shows the walls and stands that go away again. The outline of the lap
(bacinger/f1-circuits, MIT) gives only the route. For the land to the horizon: heights at 10 m (USGS 3DEP), the surface
with its trees and houses at 30 m (Copernicus DEM) and the colours at 10 m (ESA WorldCover, Sentinel-2, CC BY 4.0).
Everything lands in UTM zone 17 north, metres."""

import os
import sys
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

import laspy
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from usgs import get, window

ROOT = Path(os.environ.get("MIAMI", Path(__file__).resolve().parents[2] / "artifacts/miami"))
ZONE = 26917
# west, south, east, north: the lap, and the land that a driver sees behind it.
LAP = (575440, 2870820, 577220, 2871620)
NEAR = (574700, 2870000, 578100, 2872600)
NAIP = "https://naipeuwest.blob.core.windows.net/naip/v002/fl/%s/fl_030cm_%s/25080/m_2508007_nw_17_030_%s.tif"
STAGED = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/FL_MiamiDade_D23/TIFF/USGS_1M_17_x57y288_FL_MiamiDade_D23.tif"
POINTS = "https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/LPC/Projects/FL_MiamiDade_D23/FL_MiamiDade_1_D23/LAZ/USGS_LPC_FL_MiamiDade_D23_LID2024_%s_0901.laz"
TILES = ("314547", "314548", "314847", "314848")
RADAR = (
    "/vsicurl/https://umbra-open-data-catalog.s3.amazonaws.com/sar-data/tasks/ad%20hoc/Miami,%20FL/F1/10a551c1-c9b7-4d72-b9c0-6054093534b7/"
    "2023-05-06-15-28-01_UMBRA-04/2023-05-06-15-28-01_UMBRA-04_GEC.tif"
)
WIDE = (567400, 2862600, 585000, 2880200)
# the circuit lies five kilometres south of a line between two files of a degree.
COUNTRY = ["/vsicurl/https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/%s/USGS_13_%s.tif" % (n, n) for n in ("n26w081", "n27w081")]
SURFACE = ["/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/%s/%s.tif" % (n, n) for n in ("Copernicus_DSM_COG_10_N25_00_W081_00_DEM", "Copernicus_DSM_COG_10_N26_00_W081_00_DEM")]
SENTINEL = ["/vsicurl/https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/%s/ESA_WorldCover_10m_2021_v200_%sW081_S2RGBNIR.tif" % n for n in (("N25", "N25"), ("N26", "N26"))]
OUTLINE = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/us-2022.geojson"


def tile(name, piece=4_000_000):
    """one file of laser points. the server gives one stream 0.1 MB a second, so twenty of them share the file."""
    target = ROOT / f"{name}.laz"
    if target.exists():
        return
    url = POINTS % name
    with urlopen(Request(url, method="HEAD", headers={"User-Agent": "survey-fetch"}), timeout=60) as reply:
        size = int(reply.headers["content-length"])

    def part(start):
        ask = {"User-Agent": "survey-fetch", "Range": f"bytes={start}-{min(start + piece, size) - 1}"}
        for attempt in range(6):
            try:
                with urlopen(Request(url, headers=ask), timeout=60) as reply:
                    return reply.read()
            except OSError:
                if attempt == 5:
                    raise

    data = b"".join(ThreadPoolExecutor(20).map(part, range(0, size, piece)))
    assert len(data) == size, name
    target.write_bytes(data)


def radar(target):
    """the part of the radar picture around the lap, 0.3 m. it lies 15 m too far east and 9 m too far south."""
    if target.exists():
        return
    west, south, east, north = LAP
    grid = dict(crs=ZONE, transform=from_origin(west, north + 20, 0.3, 0.3), width=5940, height=2740)
    with rasterio.open(RADAR) as file, WarpedVRT(file, resampling=Resampling.average, **grid) as view:
        picture = view.read(1)
    with rasterio.open(target, "w", driver="GTiff", dtype=picture.dtype, count=1, compress="deflate", **grid) as out:
        out.write(picture, 1)


def country(target, urls, pixel=10):
    """the wide land on the grid of the zone, from the files of two degrees."""
    if target.exists():
        return
    west, south, east, north = WIDE
    grid = dict(crs=ZONE, transform=from_origin(west, north, pixel, pixel), width=(east - west) // pixel, height=(north - south) // pixel)
    out = None
    for url in urls:
        with rasterio.open(url) as src, WarpedVRT(src, resampling=Resampling.cubic, nodata=-9999 if src.nodata is None else src.nodata, **grid) as part:
            data = np.where(part.read_masks() > 0, part.read(), np.nan).astype("f4")
        out = data if out is None else np.where(np.isnan(out), data, out)
    with rasterio.open(target, "w", driver="GTiff", dtype="float32", count=len(out), compress="deflate", **grid) as file:
        file.write(out)
    print(target.name, out.shape, "without a number", float(np.isnan(out).mean()), flush=True)


def points(name):
    """the points of one file that lie near the circuit: metres from the corner of NEAR, class and intensity."""
    las = laspy.read(ROOT / f"{name}.laz")
    grid = las.header.parse_crs()
    x, y = Transformer.from_crs(grid.sub_crs_list[0] if grid.is_compound else grid, ZONE, always_xy=True).transform(las.x, las.y)
    unit = 1200 / 3937 if "foot" in grid.axis_info[-1].unit_name else 1
    inside = (x > NEAR[0]) & (x < NEAR[2]) & (y > NEAR[1]) & (y < NEAR[3])
    place = np.stack([x - NEAR[0], y - NEAR[1], np.asarray(las.z) * unit], 1)[inside].astype("f4")
    time = np.asarray(las.gps_time)
    return place, np.asarray(las.classification)[inside].astype("u1"), np.asarray(las.intensity)[inside], (time.min(), time.max())


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    jobs = [lambda: (ROOT / "us-2022.geojson").write_bytes(get(OUTLINE))]
    jobs += [lambda: window(ROOT / "air-2025.tif", NAIP % (2025, 2025, "20251117"), NEAR)]
    jobs += [lambda: window(ROOT / "air-2023.tif", NAIP % (2023, 2023, "20230111_20230530"), NEAR)]
    jobs += [lambda: window(ROOT / "ground-2024.tif", STAGED, NEAR)]
    jobs += [lambda: radar(ROOT / "radar-2023.tif")]
    jobs += [lambda n=n, u=u: country(ROOT / f"{n}.tif", u) for n, u in (("wide-ground", COUNTRY), ("wide-tops", SURFACE), ("satellite", SENTINEL))]
    list(ThreadPoolExecutor(8).map(lambda job: job(), jobs))
    for name in TILES:
        tile(name)
    if not (ROOT / "points-2024.npz").exists():
        with ProcessPoolExecutor(2) as pool:
            *parts, times = zip(*pool.map(points, TILES))
        place, kind, shine = [np.concatenate(p) for p in parts]
        np.savez(ROOT / "points-2024.npz", points=place, kind=kind, shine=shine)
        print(f"{len(place) / 1e6:.0f} M points, gps time {min(t[0] for t in times):.0f} to {max(t[1] for t in times):.0f}")
