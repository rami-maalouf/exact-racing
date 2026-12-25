# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "laspy>=2.5,<3", "pymupdf>=1.25,<2"]
# ///
"""Fetch the open survey of the island of Montreal. Nothing here ships.

Run LAND=<folder> uv run tools/montreal/survey.py. It loads about 5 GB, keeps 1 GB in
<folder>/montreal and fetches each part once. All maps are in EPSG:2950, metres.
"""

import collections
import io
import json
import os
import struct
import sys
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.enums import Resampling
from rasterio.vrt import WarpedVRT
from rasterio.windows import from_bounds

sys.path.insert(0, str(Path(__file__).parents[1]))
from survey import CACHE, retry, session

DATA = CACHE / "montreal"
WEST, SOUTH, EAST, NORTH = 302000, 5039100, 303800, 5042100
OUTLINE = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/ca-1978.geojson"
# one tile of jpeg 2000 for each half of the island, so that a window needs the whole file.
AIR = "https://diffusion.mern.gouv.qc.ca/diffusion/RGQ/Imagerie/Orthomosaique/Generique/Mosa20rvb1630_20cm_Rvb/Mtm8/Jpeg2000/MOS_18_%s_20CM_F08.jp2"
SEAM = 5040020  # both pictures show this line
LASER = "https://depot.ville.montreal.qc.ca/geomatique/lidar_aerien/2015/LAS2015_classifiees_300-307.zip"
TILES = ("302-5039", "302-5040", "302-5041", "303-5039", "303-5040")
MODELS = "https://datacube.services.geo.ca/stac/api/search?collections=hrdem-lidar&bbox=-73.5299,45.4971,-73.5219,45.5143&limit=20"
CITY = "https://donnees.montreal.ca/dataset/"
SHEETS = CITY + "c9336648-098a-4984-b0cb-be65b951cadd/resource/bc1a8fd8-5208-4903-99ae-a06056c7d5b5/download/compilation_carto_2024_pdf.zip"
GRID = CITY + "e160983c-f5d2-49ec-9b81-d0f6fb66518a/resource/ad1924d4-2579-40aa-8aa7-b83d88166ee5/download/sqrc_1000.geojson"
NAMES = ("31H05-010-4038", "31H05-010-4039", "31H12-010-0138", "31H12-010-0139", "31H12-010-0238", "31H12-010-0239", "31H12-010-0338", "31H12-010-0339")
# the legend of the city map: colour, width and dashes of the lines that the game needs.
LEGEND = {
    ((0, 0, 0), 0.48, ""): "road",
    ((0.35, 0.35, 0.35), 0.48, ""): "path",
    ((0.35, 0, 0.35), 1.44, ""): "building",
    ((0.35, 0, 0.35), 0.48, ""): "detail",
    ((0, 0, 1), 1.08, ""): "water",
    ((0, 0, 1), 1.08, "[ 7.92 3 2.04 3 ]"): "basin",
    ((0, 1, 1), 1.44, ""): "dam",
    ((0, 0, 0), 1.44, ""): "bridge",
    ((0, 0.35, 0), 0.48, ""): "canopy",
}


class Remote(io.RawIOBase):
    """a file on a server that answers range requests, so that zipfile can read one member of 23 GB."""

    def __init__(self, url):
        self.url, self.at = url, 0
        self.size = int(retry(lambda: session.head(url, timeout=60, allow_redirects=True)).headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = offset + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, buffer):
        if self.at >= self.size:
            return 0
        data = span(self.url, self.at, min(self.size, self.at + len(buffer)))
        buffer[: len(data)] = data
        self.at += len(data)
        return len(data)


def span(url, start, end):
    """the bytes from start to end. a connection that breaks off is asked again."""

    def job():
        answer = session.get(url, headers={"Range": f"bytes={start}-{end - 1}"}, timeout=120)
        answer.raise_for_status()
        if len(answer.content) != end - start:
            raise ValueError("a part of the file is missing")
        return answer.content

    return retry(job)


def members(url, names, folder):
    """some files out of a large zip."""
    with zipfile.ZipFile(io.BufferedReader(Remote(url), 1 << 20)) as pack:
        rows = [row for row in pack.infolist() if any(name in row.filename for name in names)]
    for row in rows:
        file = folder / row.filename
        if file.exists():
            continue
        head = span(url, row.header_offset, row.header_offset + 30)
        start = row.header_offset + 30 + sum(struct.unpack("<HH", head[26:30]))
        inflate = zlib.decompressobj(-15)
        with open(file.with_suffix(".part"), "wb") as out:
            for at in range(start, start + row.compress_size, 1 << 24):
                out.write(inflate.decompress(span(url, at, min(at + (1 << 24), start + row.compress_size))))
        file.with_suffix(".part").rename(file)
        print(file.name, flush=True)


def picture(file):
    """red, green and blue of 22 june 2018, 0.2 m a pixel."""
    if file.exists():
        return
    whole = np.lib.format.open_memmap(file.with_suffix(".part"), "w+", np.uint8, (3, (NORTH - SOUTH) * 5, (EAST - WEST) * 5))
    for half, low, high in (("31H05_NE", SOUTH, SEAM), ("31H12_SE", SEAM, NORTH)):
        local, url = DATA / f"{half}.jp2", AIR % half
        size, part = Remote(url).size, 1 << 26
        with open(local, "wb") as out, ThreadPoolExecutor(6) as pool:
            for data in pool.map(lambda at: span(url, at, min(at + part, size)), range(0, size, part)):
                out.write(data)
        with rasterio.open(local) as image:
            for south in range(low, high, 260):
                north = min(south + 260, high)
                rows = slice((NORTH - north) * 5, (NORTH - south) * 5)
                whole[:, rows] = image.read([1, 2, 3], window=from_bounds(WEST, south, EAST, north, image.transform))
        local.unlink()
    whole.flush()
    file.with_suffix(".part").rename(file)


def heights(folder):
    """ground and surface at one metre. the survey of 2024 fills the end of the island that the one of 2023 leaves out."""
    found = {row["id"][-7:-3]: row["assets"] for row in retry(lambda: session.get(MODELS, timeout=60).json())["features"] if "CMM" in row["id"]}
    for year in ("2023", "2024"):
        for kind in ("dtm", "dsm"):
            file = folder / f"{kind}-{year}.npy"
            if file.exists():
                continue
            place = rasterio.transform.from_origin(WEST, NORTH, 1, 1)
            with rasterio.open("/vsicurl/" + found[year][kind]["href"]) as source:
                with WarpedVRT(source, crs="EPSG:2950", transform=place, width=EAST - WEST, height=NORTH - SOUTH, resampling=Resampling.bilinear, nodata=-32767) as grid:
                    z = grid.read(1).astype(np.float32)
            np.save(file, np.where(z < -1000, np.nan, z))


def sheets(folder, file):
    """the lines of the city map in metres, a list for each class of the legend."""
    import pymupdf

    corners = {row["properties"]["FEUILLET"]: np.array(row["geometry"]["coordinates"][0])[:, :2] for row in retry(lambda: session.get(GRID, timeout=60).json())["features"]}
    to = Transformer.from_crs(4617, 2950, always_xy=True)
    point = 72 / 25.4  # points of the page for a metre at 1:1000
    out = collections.defaultdict(list)
    for name in NAMES:
        drawings = pymupdf.open(next(folder.glob(f"{name}*.pdf")))[0].get_drawings()
        east, north = to.transform(*corners[name].T)
        frame = max((d["rect"] for d in drawings if 2500 < d["rect"].width < 3000), key=lambda r: r.width * r.height)
        x0, y0 = east.min() - frame.x0 / point, north.max() + frame.y0 / point
        for d in drawings:
            if not d["color"] or not d["rect"].intersects(frame):
                continue
            dashes = "" if d["dashes"] == "[] 0" else d["dashes"].rsplit(" ", 1)[0]
            kind = LEGEND.get((tuple(round(c, 2) for c in d["color"]), round(d["width"] or 0, 2), dashes))
            if not kind:
                continue
            line = []
            for item in d["items"]:
                if item[0] in ("re", "qu"):
                    q = item[1].quad if item[0] == "re" else item[1]
                    points = [q.ul, q.ur, q.lr, q.ll, q.ul]
                else:
                    points = [item[1], item[-1]]
                points = [(round(x0 + p.x / point, 2), round(y0 - p.y / point, 2)) for p in points]
                if line and np.hypot(*np.subtract(line[-1], points[0])) < 0.02:
                    line += points[1:]
                else:
                    line = points
                    out[kind].append(line)
    file.write_text(json.dumps(out))


if __name__ == "__main__":
    for name in ("laser", "sheets", "survey"):
        (DATA / name).mkdir(parents=True, exist_ok=True)
    if not (DATA / "outline.geojson").exists():
        (DATA / "outline.geojson").write_text(retry(lambda: session.get(OUTLINE, timeout=60).text))
    heights(DATA / "survey")
    members(SHEETS, NAMES, DATA / "sheets")
    if not (DATA / "survey/map.json").exists():
        sheets(DATA / "sheets", DATA / "survey/map.json")
    members(LASER, TILES, DATA / "laser")
    picture(DATA / "survey/picture-2018.npy")
