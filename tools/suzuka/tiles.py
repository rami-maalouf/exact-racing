# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow>=11,<12"]
# ///
"""Fetch the open survey of the Suzuka circuit into $SUZUKA (default artifacts/suzuka).

Pictures from the air (about 0.5 m), ground heights from an airborne laser (5 m) and the heights of the
country around (10 m) from the Geospatial Information Authority of Japan. Each becomes one mosaic in the
web mercator grid, beside a small json with its corner and its scale in metres on the ground."""

import io
import json
import math
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

ROOT = Path(os.environ.get("SUZUKA", Path(__file__).resolve().parents[2] / "artifacts/suzuka"))
TILES = "https://cyberjapandata.gsi.go.jp/xyz"
# west, south, east, north in degrees: the lap with about 500 m around it, two kilometres around it, and all that a driver sees.
LAP = (136.5165, 34.8345, 136.5490, 34.8530)
PLACE = (136.5080, 34.8230, 136.5580, 34.8650)
COUNTRY = (136.16, 34.53, 136.91, 35.16)
LAYERS = {
    "air": ("seamlessphoto", 18, "jpg", LAP),
    "ground": ("dem5a_png", 15, "png", PLACE),
    "country": ("dem_png", 12, "png", COUNTRY),
}


def tile(lon, lat, zoom):
    n = 2**zoom
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return (lon + 180) / 360 * n, y * n


def get(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "survey-fetch"}), timeout=20) as reply:
                return reply.read()
        except HTTPError as error:
            if error.code == 404:
                return None
            if attempt == 3:
                raise
        except OSError:
            if attempt == 3:
                raise


def heights(picture):
    # 24 bit two's complement in centimetres, 2^23 stands for no data.
    r, g, b = np.moveaxis(np.asarray(picture.convert("RGB")).astype("i4"), 2, 0)
    v = r * 65536 + g * 256 + b
    return np.where(v == 1 << 23, np.nan, np.where(v < 1 << 23, v, v - (1 << 24)) / 100).astype("f4")


def mosaic(name):
    layer, zoom, kind, box = LAYERS[name]
    west, north = tile(box[0], box[3], zoom)
    east, south = tile(box[2], box[1], zoom)
    cols, rows = range(int(west), int(east) + 1), range(int(north), int(south) + 1)
    folder = ROOT / "tiles" / layer
    folder.mkdir(parents=True, exist_ok=True)

    def fetch(at):
        file = folder / f"{at[0]}-{at[1]}.{kind}"
        if not file.exists():
            file.write_bytes(get(f"{TILES}/{layer}/{zoom}/{at[0]}/{at[1]}.{kind}") or b"")
        return at, file.read_bytes()

    shape = (len(rows) * 256, len(cols) * 256)
    out = np.full(shape, np.nan, "f4") if kind == "png" else np.zeros((*shape, 3), "u1")
    missing = 0
    with ThreadPoolExecutor(8) as pool:
        for (x, y), data in pool.map(fetch, [(x, y) for x in cols for y in rows]):
            if not data:
                missing += 1
                continue
            picture = Image.open(io.BytesIO(data))
            part = heights(picture) if kind == "png" else np.asarray(picture.convert("RGB"))
            j, i = (y - rows[0]) * 256, (x - cols[0]) * 256
            out[j : j + 256, i : i + 256] = part
    np.save(ROOT / f"{name}.npy", out)
    # a pixel of the grid at the middle of the circuit, in metres on the ground.
    lat = math.radians((box[1] + box[3]) / 2)
    scale = 40075016.686 * math.cos(lat) / 2**zoom / 256
    (ROOT / f"{name}.json").write_text(json.dumps({"zoom": zoom, "x": cols[0], "y": rows[0], "metres": scale}))
    print(name, out.shape, f"{scale:.4f} m", missing, "tiles missing")


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or LAYERS:
        mosaic(name)
