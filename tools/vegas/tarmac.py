# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow", "scipy>=1.14,<2", "rasterio>=1.4,<2"]
# ///
"""The wear of the road of Las Vegas, for the road shader. See tools/tarmac.py for the form of the picture.

The open pictures (USDA NAIP, 2022 and 2024) have pixels of 60 cm, so they only give the tone of each stretch: where the
asphalt of one year meets that of another. The rubber, the skid marks and the patches are made from the racing line. The
paver lays its lanes about four metres wide, and the joints between them stay visible.

uv run tools/vegas/survey.py, then uv run tools/vegas/tarmac.py"""

import json
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import rasterio
from scipy.ndimage import gaussian_filter, map_coordinates, median_filter

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
from tarmac import ALONG, D, driven, save  # noqa: E402

SURVEY = Path(os.environ.get("VEGAS", ROOT / "artifacts/vegas"))
FRAME = json.loads((Path(__file__).parent / "frame.json").read_text())


def tone(points, year):
    s = np.arange(len(points) * 2 * ALONG) / ALONG / 2
    at = lambda name: np.interp(s, np.arange(len(points) + 1), [points[i % len(points)][name] for i in range(len(points) + 1)])
    h = np.interp(s, np.arange(len(points) + 1), np.unwrap([points[i % len(points)]["h"] for i in range(len(points) + 1)]))
    east = FRAME["east"] + (at("x")[:, None] + D * np.cos(h)[:, None]) / FRAME["scale"]
    north = FRAME["north"] - (at("z")[:, None] + D * np.sin(h)[:, None]) / FRAME["scale"]
    light = np.zeros(east.shape)
    for part in ("ne", "se"):
        with rasterio.open(SURVEY / f"air-{year}-{part}.tif") as src:
            grey = src.read([1, 2, 3]).mean(0)
            spot = src.transform
        seen = map_coordinates(grey, [(spot.f - north) / -spot.e - 0.5, (east - spot.c) / spot.a - 0.5], order=1, cval=0)
        light = np.maximum(light, seen)
    inside = abs(D)[None] < at("half")[:, None] - 0.8
    light = (np.where(inside, light, np.nan) / 255) ** 2.2
    # cars and paint are small, so the middle of a wide patch is asphalt.
    whole = np.nanmedian(light, 1)
    whole = median_filter(whole, 25 * ALONG, mode="wrap")
    return whole / np.median(whole)


if __name__ == "__main__":
    code = """import { circuit } from "./tools/courses.js"; import { driven } from "./deck/circuits/road.js"; import { lines } from "./deck/survey/apex/vegas.js";
      const track = { ...circuit("vegas"), lines: Object.values(lines).filter(Array.isArray) }; await Bun.write(Bun.stdout, JSON.stringify(track.points.map((p, i) => ({ ...p, line: driven(track, i) }))))"""
    points = json.loads(subprocess.check_output(["bun", "-e", code], cwd=ROOT))
    # two flights rarely show the same shadow, and a shadow is always the darker one.
    street = np.clip(np.maximum(tone(points, 2022), tone(points, 2024)), 0.6, 1.5) ** 0.5
    street = gaussian_filter(street / np.median(street), 2, mode="wrap")
    # the air picture of may shows dust and old paint around the round hall. photographs of the race show darker asphalt.
    hall = slice(1580 * ALONG, 2270 * ALONG)
    street[hall] = np.minimum(street[hall], 1)
    joints = 1 - 0.13 * sum(np.exp(-(((D - at) / 0.09) ** 2)) for at in (-8, -4.1, 0.15, 4.2, 8.1))
    save("vegas", driven(points) * street[:, None] * joints[None])
    print(f"streets from {street.min():.2f} to {street.max():.2f} of the usual tone")
