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
from survey import CACHE, centre, retry, satellite, session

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


def model(kind, place, wide, high, **overview):
    """one raster of the two surveys, which share the region between them."""
    out = np.full((high, wide), np.nan, np.float32)
    found = [row for row in retry(lambda: session.get(MODELS, timeout=60).json())["features"] if "CMM" in row["id"]]
    for year in ("2023", "2024"):
        href = next(row["assets"][kind]["href"] for row in found if row["id"][-7:-3] == year)
        with rasterio.open("/vsicurl/" + href, **overview) as source:
            with WarpedVRT(source, crs="EPSG:2950", transform=place, width=wide, height=high, resampling=Resampling.bilinear, nodata=-32767) as grid:
                z = grid.read(1).astype(np.float32)
        out = np.where(np.isnan(out) & (z > -1000), z, out)
    return out


def city(folder):
    """what tools/montreal/city.py reads: nine by thirteen kilometres round the island, four metres a sample."""
    for kind in ("dtm", "dsm"):
        file = folder / f"city-{kind}.npy"
        if not file.exists():
            np.save(file, model(kind, rasterio.transform.from_origin(297400, 5047600, 4, 4), 2300, 3200, overview_level=1))


def country(folder):
    """what tools/land.py reads: the ground and what stands on it, one metre near the lap and sixteen to the horizon."""
    line = centre("montreal")
    east, north = np.round((line.min(0) + line.max(0)) / 2)
    for name, kind, reach, step in (("bare", "dtm", 2160, 1), ("high", "dsm", 2160, 1), ("wide-bare", "dtm", 9000, 16), ("wide-high", "dsm", 9000, 16)):
        file = folder / f"{name}.tif"
        if file.exists():
            continue
        place, side = rasterio.transform.from_origin(east - reach, north + reach, step, step), 2 * reach // step
        # each overview of the model halves its samples.
        out = model(kind, place, side, side, **({"overview_level": 3} if step > 1 else {}))
        with rasterio.open(file, "w", driver="GTiff", width=side, height=side, count=1, dtype="float32", crs="EPSG:2950", transform=place, nodata=np.nan, compress="deflate", predictor=3) as target:
            target.write(out, 1)
        print(file.name, side, f"{np.isnan(out).mean():.1%} empty", flush=True)
    file = folder / "summer.tif"
    if not file.exists():
        whole = np.load(folder / "survey/picture-2018.npy", mmap_mode="r")
        # three pixels each way become one of 0.6 m.
        rows, columns = (n // 3 for n in whole.shape[1:])
        small = whole[:, : rows * 3, : columns * 3].reshape(3, rows, 3, columns, 3).mean((2, 4), dtype=np.float32)
        with rasterio.open(file, "w", driver="GTiff", width=columns, height=rows, count=3, dtype="uint8", crs="EPSG:2950", transform=rasterio.transform.from_origin(WEST, NORTH, 0.6, 0.6), compress="deflate") as target:
            target.write((small + 0.5).astype(np.uint8))
    satellite(folder, "montreal")
    if not (folder / "tops.tif").exists():
        crowns(folder)
    for name in ("ground", "wide-ground"):
        if not (folder / f"{name}.tif").exists():
            water(folder, name)
    if not (folder / "tarmac.tif").exists():
        paved(folder)


def crowns(folder):
    """both surveys saw the trees without leaves. the gaps in the crowns close here, and buildings are left out."""
    from rasterio.features import rasterize
    from scipy import ndimage as nd

    with rasterio.open(folder / "bare.tif") as low, rasterio.open(folder / "high.tif") as high:
        bare, tops, form, place = low.read(1), high.read(1), high.profile, high.transform
    lines = json.loads((folder / "survey/map.json").read_text())["building"]
    houses = [{"type": "Polygon", "coordinates": [line]} for line in lines if len(line) > 3 and line[0] == line[-1]]
    built = nd.binary_dilation(rasterize(houses, bare.shape, transform=place).astype(bool), iterations=2)
    disc = np.hypot(*np.mgrid[-2:3, -2:3]) < 2.3
    above = nd.grey_closing(np.where(built, 0, np.nan_to_num(tops - bare)), footprint=disc)
    with rasterio.open(folder / "tops.tif", "w", **form) as target:
        target.write(np.where(np.isnan(tops), np.nan, bare + above).astype(np.float32), 1)
    print("tops.tif", len(houses), "houses left out", flush=True)


def paved(folder):
    """how much of each metre is asphalt or concrete: grey in the open picture, under the open sky and no roof."""
    from scipy import ndimage as nd

    whole = np.load(folder / "survey/picture-2018.npy", mmap_mode="r")
    rows, columns = (n // 5 for n in whole.shape[1:])
    red, green, blue = whole[:, : rows * 5, : columns * 5].reshape(3, rows, 5, columns, 5).mean((2, 4), dtype=np.float32)
    light = (red + green + blue) / 3
    # the camera saw asphalt a little green. grass is greener, sand is redder and deep water has no red.
    grey = (abs(green - red - 0.05 * light) < 0.075 * light) & (abs(blue - green + 0.005 * light) < 0.06 * light) & (light > 72)
    with rasterio.open(folder / "bare.tif") as low, rasterio.open(folder / "high.tif") as high:
        form, place = low.profile, low.transform
        window = from_bounds(WEST, NORTH - rows, WEST + columns, NORTH, place)
        above = high.read(1, window=window, boundless=True, fill_value=np.nan) - low.read(1, window=window, boundless=True, fill_value=np.nan)
    # paint, cars and thin shade lie on it, and a crumb of grey in a lawn is none.
    ring = nd.generate_binary_structure(2, 1)
    grey = nd.binary_closing(grey | (light > 205), ring, iterations=2)
    grey = nd.binary_opening(grey, ring, iterations=1)
    label, _ = nd.label(grey)
    grey &= (np.bincount(label.ravel()) > 60)[label] & (label > 0)
    grey &= ~nd.binary_dilation(np.nan_to_num(above) > 2.5, iterations=1)
    form = form | {"width": columns, "height": rows, "transform": rasterio.transform.from_origin(WEST, NORTH, 1, 1)}
    with rasterio.open(folder / "tarmac.tif", "w", **form) as target:
        target.write(grey.astype(np.float32), 1)
    print("tarmac.tif", f"{grey.mean():.1%} paved", flush=True)


def water(folder, name):
    """the river falls three metres along the island, and the basin has its own level. the ground goes below the water."""
    from rasterio.warp import reproject
    from scipy import ndimage as nd

    with rasterio.open(folder / f"{name.replace('ground', 'bare')}.tif") as file, rasterio.open(folder / "satellite.tif") as space:
        bare, form, place, step = file.read(1), file.profile, file.transform, round(file.transform.a)
        bands = np.zeros((4, *bare.shape), np.float32)
        for k in range(4):
            reproject(rasterio.band(space, k + 1), bands[k], dst_transform=place, dst_crs=file.crs, resampling=Resampling.bilinear)
    red, green, _, infrared = bands / 10000
    # open water swallows the infrared. a bridge hides it, so the level comes from all water around.
    sure = nd.binary_erosion((infrared < 0.07) & (infrared < green) & (green > 0.02), iterations=max(1, 14 // step))
    side = max(1, 16 // step)
    rows, columns = (n // side for n in bare.shape)
    parts = np.where(sure, bare, np.nan)[: rows * side, : columns * side].reshape(rows, side, columns, side).transpose(0, 2, 1, 3).reshape(rows, columns, -1)
    use = np.isfinite(parts).mean(-1) > 0.3
    level = np.full(use.shape, np.nan, np.float32)
    level[use] = np.nanmedian(parts[use], -1)
    row, column = nd.distance_transform_edt(~use, return_distances=False, return_indices=True)
    level = np.repeat(np.repeat(level[row, column], side, 0), side, 1)
    level = np.pad(level, [(0, a - b) for a, b in zip(bare.shape, level.shape)], mode="edge")
    wet = nd.binary_propagation(sure, mask=sure | (np.nan_to_num(bare, nan=0) < level + 0.15))
    np.savez_compressed(folder / f"{name}-water.npz", wet=wet, level=level[:: max(1, 4 // step), :: max(1, 4 // step)])
    with rasterio.open(folder / f"{name}.tif", "w", **form) as target:
        target.write(np.where(wet, level - 2.5, bare).astype(np.float32), 1)
    if name == "wide-ground":
        # the towers of a city are no forest: only what is alive keeps its height.
        with rasterio.open(folder / "wide-high.tif") as file, rasterio.open(folder / "wide-tops.tif", "w", **form) as target:
            target.write(np.where(infrared - red > 0.35 * (infrared + red), file.read(1), bare).astype(np.float32), 1)
    print(name, f"{wet.mean():.0%} water", flush=True)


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
    country(DATA)
    city(DATA / "survey")
