# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numba>=0.61", "numpy>=2.1,<2.4", "pillow>=11,<12", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""Put the survey of Suzuka where tools/land.py looks for it: $LAND/suzuka or artifacts/land/suzuka.

Run uv run tools/suzuka/tiles.py first. The ground and the picture come from there. The heights of the
trees come from the canopy height maps of Meta and the World Resources Institute (1 m, CC BY 4.0), and
the colours of the country from the Sentinel-2 mosaic of ESA WorldCover (10 m, CC BY 4.0)."""

import json
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from rasterio.warp import Resampling, reproject

TOOLS = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(TOOLS))
import survey

SUZUKA = Path(os.environ.get("SUZUKA", TOOLS.parent / "artifacts/suzuka"))
CANOPY = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/%s.tif"
PLANE = survey.FRAMES["suzuka"]["crs"]
HALF = 20037508.342789244


def quadkeys(box, zoom=10):
    """the names of the canopy tiles under a box in the web mercator grid."""
    size = 2 * HALF / 2**zoom
    west, south, east, north = box
    for x in range(int((west + HALF) / size), int((east + HALF) / size) + 1):
        for y in range(int((HALF - north) / size), int((HALF - south) / size) + 1):
            yield "".join(str((x >> k & 1) + 2 * (y >> k & 1)) for k in range(zoom - 1, -1, -1))


class Sheet:
    """a square of the plane around the lap with one height for every step."""

    def __init__(self, reach, step):
        middle = np.array([f(survey.centre("suzuka"), 0) for f in (np.min, np.max)]).mean(0)
        self.side, self.step = math.ceil(reach / step) * 2, step
        west, north = np.round(middle / step) * step + [-self.side * step / 2, self.side * step / 2]
        self.grid = from_origin(west, north, step, step)

    def heights(self, name):
        """a height mosaic of tiles.py."""
        head, data = json.loads((SUZUKA / f"{name}.json").read_text()), np.load(SUZUKA / f"{name}.npy")
        pixel = 2 * HALF / 2 ** head["zoom"] / 256
        corner = from_origin(head["x"] * 256 * pixel - HALF, HALF - head["y"] * 256 * pixel, pixel, pixel)
        out = np.full((self.side, self.side), np.nan, np.float32)
        reproject(data, out, src_transform=corner, src_crs=3857, src_nodata=np.nan, dst_transform=self.grid, dst_crs=PLANE, dst_nodata=np.nan, resampling=Resampling.bilinear)
        return out

    def trees(self):
        """the height of what grows there, zero where nothing does."""
        from rasterio.warp import transform_bounds

        os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
        left, top = self.grid.c, self.grid.f
        box = transform_bounds(PLANE, 3857, left, top - self.side * self.step, left + self.side * self.step, top)

        def one(key):
            with rasterio.open("/vsicurl/" + CANOPY % key) as source:
                fine = Resampling.bilinear if self.step < 3 else Resampling.average
                with WarpedVRT(source, crs=PLANE, transform=self.grid, width=self.side, height=self.side, resampling=fine, nodata=255) as view:
                    return view.read(1, masked=True).filled(0)

        with ThreadPoolExecutor(3) as pool:
            return np.maximum.reduce(list(pool.map(one, quadkeys(box)))).astype(np.float32)

    def write(self, file, heights):
        with rasterio.open(file, "w", driver="GTiff", width=self.side, height=self.side, count=1, dtype="float32", crs=PLANE, transform=self.grid, compress="deflate", predictor=3) as target:
            target.write(heights.astype(np.float32), 1)
        print(file.name, heights.shape, np.nanmin(heights).round(1), np.nanmax(heights).round(1), f"{np.isnan(heights).mean():.3f} empty", flush=True)


def picture(file):
    head, data = json.loads((SUZUKA / "air.json").read_text()), np.load(SUZUKA / "air.npy")
    pixel = 2 * HALF / 2 ** head["zoom"] / 256
    grid = from_origin(head["x"] * 256 * pixel - HALF, HALF - head["y"] * 256 * pixel, pixel, pixel)
    with rasterio.open(file, "w", driver="GTiff", width=data.shape[1], height=data.shape[0], count=3, dtype="uint8", crs=3857, transform=grid, compress="deflate") as target:
        target.write(np.moveaxis(data, -1, 0))
    print(file.name, data.shape, flush=True)


if __name__ == "__main__":
    folder = survey.CACHE / "suzuka"
    folder.mkdir(parents=True, exist_ok=True)
    picture(folder / "summer.tif")
    survey.satellite(folder, "suzuka")
    # two kilometres around the lap, and all the country up to the mountains. the sea has no height in the survey.
    near, wide = Sheet(2160, 1), Sheet(33200, 25)
    for name, sheet, layer in (("", near, "ground"), ("wide-", wide, "country")):
        ground = sheet.heights(layer)
        if name:
            ground = np.nan_to_num(ground)
        sheet.write(folder / f"{name}ground.tif", ground)
        sheet.write(folder / f"{name}tops.tif", ground + sheet.trees())
