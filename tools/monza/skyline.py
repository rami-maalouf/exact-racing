# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "rasterio>=1.4,<2", "requests", "pyproj>=3.7,<4", "pillow>=11,<13"]
# ///
"""The mountains behind the plain, as an eye at the start of Monza sees them on a clear day.

    uv run tools/monza/skyline.py

writes deck/circuits/monza/skyline.js: how high the hills, the first ridges and the high alps stand over the level line, in
hundredths of a degree for every half degree of the horizon. The heights are the 30 m model of copernicus."""
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.enums import Resampling
from scipy.ndimage import map_coordinates

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from survey import COPERNICUS  # noqa: E402

os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
LAT, LON, EYE = 45.6157, 9.2812, 192.0  # the control line, and an eye six metres above the road
FROM, TO, STEP = -90, 90, 0.5  # degrees from the north
LAYERS = [(12, 32), (32, 58), (58, 150)]  # kilometres
CELL = 1200  # a degree of the model, thinned to about 90 metres


def tile(place):
    lat, lon = place
    with rasterio.open("/vsicurl/" + COPERNICUS % (lat, lon, lat, lon)) as source:
        return place, source.read(1, out_shape=(CELL, CELL), resampling=Resampling.average)


tiles = [(lat, lon) for lat in (45, 46) for lon in (7, 8, 9, 10, 11)]
model = np.zeros((2 * CELL, 5 * CELL), "f4")
with ThreadPoolExecutor(5) as pool:
    for (lat, lon), heights in pool.map(tile, tiles):
        row, col = (46 - lat) * CELL, (lon - 7) * CELL
        model[row : row + CELL, col : col + CELL] = heights

ways = np.radians(np.arange(FROM, TO + STEP / 2, STEP / 4))
layers = []
for near, far in LAYERS:
    r = np.arange(near * 1000, far * 1000, 90.0)[:, None]
    lat = LAT + r * np.cos(ways) / 111_150
    lon = LON + r * np.sin(ways) / (111_320 * np.cos(np.radians((LAT + lat) / 2)))
    high = map_coordinates(model, [(47 - lat) * CELL, (lon - 7) * CELL], order=1, mode="constant")
    # the earth falls away, and the air bends the light a seventh of the way back.
    angle = np.degrees(np.arctan2(high - EYE - r**2 * (1 - 1 / 7) / (2 * 6_371_000), r)).max(0)
    angle = np.pad(angle, 2, mode="edge")
    smooth = np.array([angle[i : i + 5].mean() for i in range(len(ways))])[::4]
    layers.append([max(0, round(100 * a)) for a in smooth])
    print(near, far, "highest", max(layers[-1]) / 100, "at", FROM + STEP * int(np.argmax(layers[-1])))
target = Path(__file__).resolve().parents[2] / "deck/circuits/monza/skyline.js"
target.write_text(
    "// made by tools/monza/skyline.py from the 30 m model of copernicus: the hills, the first ridges and the high alps.\n"
    f"export const skyline = {{\n  from: {FROM},\n  step: {STEP},\n  layers: [\n" + "".join(f"    {json.dumps(l, separators=(',', ':'))},\n" for l in layers) + "  ],\n};\n"
)
