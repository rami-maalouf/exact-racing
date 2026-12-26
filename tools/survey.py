# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3"]
# ///
"""Fetch the open survey data around Spa and the Red Bull Ring. Nothing here ships.

Run uv run tools/survey.py [spa|spielberg]. Files go to $LAND or artifacts/land and are
fetched once. tools/land.py reads the heights through grid().
"""

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
import requests
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(os.environ.get("LAND") or ROOT / "artifacts/land")
# the game counts metres east (x) and south (z) from the timing line. both maps are
# stretched a little, so that the surveyed centre line is as long as the official lap.
FRAMES = {
    "spa": {"crs": 3812, "east": 763450.0428852709, "north": 627040.8718932357, "scale": 1.0015426985},
    "spielberg": {"crs": 32633, "east": 482338.54837243113, "north": 5229672.852181156, "scale": 1.002378},
    "silverstone": {"crs": 27700, "east": 467034.39044490847, "north": 241546.69359751075, "scale": 1.0011227},
    # the plane of tools/suzuka/road.py.
    "suzuka": {"crs": "+proj=tmerc +lat_0=34.8434 +lon_0=136.5403 +k=1 +ellps=GRS80 +units=m", "east": -154.07, "north": 179.11, "scale": 0.999650},
    "interlagos": {"crs": 31983, "east": 326670.26838069834, "north": 7377597.569643737, "scale": 1.0011924555},
    "austin": {"crs": 26914, "east": 630781.9382081376, "north": 3334359.1513536125, "scale": 1.0022332},
    "montreal": {"crs": 2950, "east": 303025.2551515759, "north": 5040019.239484254, "scale": 0.9998431},
    "monza": {"crs": 32632, "east": 521890.69617702084, "north": 5051443.785970296, "scale": 1.0000609},
    "miami": {"crs": 26917, "east": 576219.1610100254, "north": 2871454.5430890336, "scale": 1.0011682},
}
WALLONIA = "https://geoservices.wallonie.be/arcgis/rest/services/"
STYRIA = "https://gis.stmk.gv.at/arcgis/services/OGD/ALS%s_1m_UTM33N/MapServer/WCSServer?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=%s_Gesamtmodell&CRS=EPSG:32633&RESPONSE_CRS=EPSG:32633&FORMAT=GeoTIFF"
STYRIAN = {"ground": ("Gelaendeinformation", "Gelaendehoehe"), "tops": ("Hoeheninformation", "Oberflaechenhoehe")}
BASEMAP = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857/%d/%d/%d.jpeg"
COPERNICUS = "https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N%02d_00_E%03d_00_DEM/Copernicus_DSM_COG_10_N%02d_00_E%03d_00_DEM.tif"
SENTINEL = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021/%s/ESA_WorldCover_10m_2021_v200_%s%s_S2RGBNIR.tif"
session = requests.Session()
session.headers["User-Agent"] = "open-data-client/1.0"


def retry(job):
    for wait in (2, 8, 30, 90, None):
        try:
            return job()
        except (requests.RequestException, ValueError, KeyError) as error:
            if wait is None:
                raise
            print("again in", wait, "s:", str(error)[:120], flush=True)
            time.sleep(wait)


def centre(key):
    """the centre line in map coordinates, from the survey the game drives on."""
    text = (ROOT / f"deck/survey/{key}.js").read_text()
    rows = np.array([float(n) for n in text.split("[")[1].split("]")[0].strip().strip(",").split(",")]).reshape(-1, 5)
    f = FRAMES[key]
    return rows[:, :2] * [1, -1] / 1000 / f["scale"] + [f["east"], f["north"]]


def grid(key, name):
    """heights with the map position of the first sample and the step. the first row is the northern one."""
    folder = CACHE / key
    if (whole := folder / (name + ".tif")).exists() and key not in ("spa", "spielberg"):
        with rasterio.open(whole) as f:
            grid = f.transform
            return f.read(1), grid.c + grid.a / 2, grid.f - grid.a / 2, grid.a
    if key == "spielberg":
        if name.startswith("wide"):
            with rasterio.open(folder / (name + ".tif")) as f, rasterio.open(folder / "wide-gap.tif") as gap:
                heights = f.read(1)
                return np.where(heights > 0, heights, gap.read(1)), 456012.5, 5255987.5, 25
        out = np.zeros((4000, 4000), np.float32)
        for i, east in enumerate((480000, 482000)):
            for j, north in enumerate((5230000, 5228000)):
                with rasterio.open(folder / f"{name}-{east}-{north}.tif") as f:
                    out[j * 2000 : j * 2000 + 2000, i * 2000 : i * 2000 + 2000] = f.read(1)
        return out, 480000.5, 5231999.5, 1
    tiles = [(int(e), int(n), f) for f in folder.glob(name + "-*.npy") for e, n in [f.stem[len(name) + 1 :].split("-")]]
    step = {"tops": 1, "ground": 2}.get(name, 25)
    west, north = min(e for e, _, _ in tiles), max(n for _, n, _ in tiles) + 100 * step
    columns = (max(e for e, _, _ in tiles) - west) // step + 100
    out = np.full(((north - min(n for _, n, _ in tiles)) // step, columns), np.nan, np.float32)
    for e, n, file in tiles:
        row, column = (north - n) // step - 100, (e - west) // step
        out[row : row + 100, column : column + 100] = np.load(file)
    return out, west + step / 2, north - step / 2, step


def distance(key, x, y):
    road = centre(key)[::5]
    return np.sqrt(((x[..., None] - road[:, 0]) ** 2 + (y[..., None] - road[:, 1]) ** 2).min(-1))


# wallonia has no raster download for a small area, but the map answers for ten thousand points at a time.
def wallonia(model, x, y):
    points = np.stack([x.ravel(), y.ravel()], 1).round(2).tolist()
    form = {
        "geometry": json.dumps({"points": points}, separators=(",", ":")),
        "geometryType": "esriGeometryMultipoint",
        "sr": 3812,
        "layers": "all",
        "tolerance": 0,
        "mapExtent": f"{x.min() - 1},{y.min() - 1},{x.max() + 1},{y.max() + 1}",
        "imageDisplay": "4096,4096,96",
        "returnGeometry": "false",
        "f": "json",
    }

    def ask():
        answer = session.post(WALLONIA + f"RELIEF/WALLONIE_{model}_2021_2022/MapServer/identify", data=form, timeout=120)
        heights = [float(r["attributes"]["Stretch.Pixel Value"]) for r in answer.json()["results"]]
        if len(heights) != len(points):
            raise ValueError(f"{len(heights)} heights for {len(points)} points")
        return np.array(heights, np.float32).reshape(x.shape)

    return retry(ask)


def spa(folder):
    # one metre surface and two metre ground close to the road, 25 metres to the horizon.
    jobs = []
    for name, model, step, reach in (("tops", "MNS", 1, 380), ("ground", "MNT", 2, 420)):
        side = 100 * step
        for east in range(761900, 765700, side):
            for north in range(624300, 628500, side):
                near = distance("spa", np.array([east + side / 2]), np.array([north + side / 2]))[0]
                if near < reach + side * 0.7:
                    jobs.append((near, f"{name}-{east}-{north}", model, east, north, step))
    for name, model in (("wide-ground", "MNT"), ("wide-tops", "MNS")):
        for east in range(756200, 771200, 2500):
            for north in range(619600, 634600, 2500):
                jobs.append((0, f"{name}-{east}-{north}", model, east, north, 25))

    # the closest tiles first, and one at a time: the service gives up under more.
    print("spa:", len(jobs), "height tiles", flush=True)
    for n, (_, name, model, east, north, step) in enumerate(sorted(jobs)):
        file = folder / (name + ".npy")
        if file.exists():
            continue
        # samples sit in the middle of each cell, the first row is the northern one.
        at = (np.arange(100) + 0.5) * step
        x, y = np.meshgrid(east + at, north + at[::-1])
        try:
            np.save(file, wallonia(model, x, y))
        except ValueError as error:
            print("no answer for", name, error, flush=True)
        if n % 25 == 0:
            print(n, "of", len(jobs), flush=True)
    for name, service, box, pixel in (
        ("summer", "ORTHO_2023_ETE", (761800, 624100, 765800, 628500), 1),
        ("spring", "ORTHO_2026_PRINTEMPS", (761800, 624100, 765800, 628500), 1),
        ("infrared", "ORTHO_2023_ETE_IR", (761800, 624100, 765800, 628500), 1),
    ):
        picture(folder / (name + ".jpg"), service, box, pixel)


def picture(file, service, box, pixel):
    if file.exists():
        return
    west, south, east, north = box
    query = f"bbox={west},{south},{east},{north}&bboxSR=3812&imageSR=3812&size={(east - west) // pixel},{(north - south) // pixel}&format=jpg&f=image"

    def ask():
        answer = session.get(WALLONIA + f"IMAGERIE/{service}/MapServer/export?{query}", timeout=300)
        if answer.content[:2] != b"\xff\xd8":
            raise ValueError(str(answer.content[:120]))
        file.write_bytes(answer.content)

    retry(ask)
    # the service makes a large picture smaller. a world file beside it says where each pixel lies.
    with rasterio.open(file) as source:
        wide, high = (east - west) / source.width, (north - south) / source.height
    file.with_suffix(".jgw").write_text(f"{wide}\n0\n0\n{-high}\n{west + wide / 2}\n{north - high / 2}\n")
    print(file.name, file.stat().st_size, flush=True)


def spielberg(folder):
    for name, (service, coverage) in STYRIAN.items():
        boxes = [(f"{name}-{e}-{n}", e, n, 2000, 2000) for e in (480000, 482000) for n in (5228000, 5230000)]
        boxes.append((f"wide-{name}", 456000, 5204000, 52000, 2080))
        for file, east, north, side, pixels in boxes:
            target = folder / (file + ".tif")
            if target.exists():
                continue
            url = STYRIA % (service, coverage) + f"&BBOX={east},{north},{east + side},{north + side}&WIDTH={pixels}&HEIGHT={pixels}"

            def ask():
                answer = session.get(url, timeout=400)
                if answer.content[:2] not in (b"II", b"MM"):
                    raise ValueError(str(answer.content[:160]))
                target.write_bytes(answer.content)

            retry(ask)
            print(target.name, target.stat().st_size, flush=True)
    basemap(folder / "summer.tif", (480600, 5228500, 483700, 5231300), 17)
    beyond_styria(folder / "wide-gap.tif")


def beyond_styria(file):
    """the styrian model ends at the border in the south, below the highest ridges."""
    from rasterio.transform import from_origin
    from rasterio.warp import Resampling, reproject

    if file.exists():
        return
    out, grid = np.zeros((2080, 2080), np.float32), from_origin(456000, 5256000, 25, 25)
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    for lat, lon in ((46, 14), (46, 15), (47, 14), (47, 15)):
        part = np.zeros_like(out)
        with rasterio.open("/vsicurl/" + COPERNICUS % (lat, lon, lat, lon)) as source:
            reproject(rasterio.band(source, 1), part, dst_transform=grid, dst_crs=32633, resampling=Resampling.bilinear)
        out = np.maximum(out, part)
    with rasterio.open(file, "w", driver="GTiff", width=2080, height=2080, count=1, dtype="float32", crs=32633, transform=grid, compress="deflate") as target:
        target.write(out, 1)
    print(file.name, out.min(), out.max(), flush=True)


def basemap(file, box, zoom):
    """austrian orthophoto tiles, joined on the web mercator grid."""
    from pyproj import Transformer
    from rasterio.io import MemoryFile
    from rasterio.transform import from_origin

    if file.exists():
        return
    west, south, east, north = Transformer.from_crs(32633, 3857, always_xy=True).transform_bounds(*box)
    half = 20037508.342789244
    size = 2 * half / 2**zoom
    columns = range(int((west + half) / size), int((east + half) / size) + 1)
    rows = range(int((half - north) / size), int((half - south) / size) + 1)
    out = np.zeros((3, 256 * len(rows), 256 * len(columns)), np.uint8)

    def one(place):
        row, column = place
        data = retry(lambda: session.get(BASEMAP % (zoom, row, column), timeout=60).content)
        with MemoryFile(data) as memory, memory.open() as tile:
            y, x = (row - rows[0]) * 256, (column - columns[0]) * 256
            out[:, y : y + 256, x : x + 256] = tile.read([1, 2, 3])

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(one, [(r, c) for r in rows for c in columns]))
    clean(out, columns[0] * 256, rows[0] * 256)
    grid = from_origin(columns[0] * size - half, half - rows[0] * size, size / 256, size / 256)
    with rasterio.open(file, "w", driver="GTiff", width=out.shape[2], height=out.shape[1], count=3, dtype="uint8", crs=3857, transform=grid, compress="deflate") as target:
        target.write(out)
    print(file.name, out.shape, flush=True)


def clean(picture, west, north):
    """a small year is printed every 320 pixels. bridge it with the ground above and below."""
    for top in range((86 - north) % 320, picture.shape[1] - 17, 320):
        for left in range((243 - west) % 320, picture.shape[2] - 26, 320):
            box = picture[:, top : top + 17, left : left + 26].astype(np.float32)
            down = np.linspace(0, 1, 17)[:, None]
            picture[:, top : top + 17, left : left + 26] = box[:, :1] * (1 - down) + box[:, -1:] * down


def satellite(folder, key):
    """sentinel-2 in red, green, blue and near infrared, ten metres, for the country to the horizon."""
    from rasterio.warp import transform_bounds

    file = folder / "satellite.tif"
    if file.exists():
        return
    f, reach = FRAMES[key], 27000 if key == "spielberg" else 9000
    box = (f["east"] - reach, f["north"] - reach, f["east"] + reach, f["north"] + reach)
    west, south, east, north = transform_bounds(f["crs"], 4326, *box)
    parts = []
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    for lat in range(int(np.floor(south)), int(np.floor(north)) + 1):
        for lon in range(int(np.floor(west)), int(np.floor(east)) + 1):
            row, column = f"{'NS'[lat < 0]}{abs(lat):02}", f"{'EW'[lon < 0]}{abs(lon):03}"
            with rasterio.open("/vsicurl/" + SENTINEL % (row, row, column)) as source:
                area = (max(west, lon), max(south, lat), min(east, lon + 1), min(north, lat + 1))
                window = from_bounds(*area, source.transform).round_offsets().round_lengths()
                parts.append((source.read(window=window), source.window_transform(window), source.crs))
    from rasterio.io import MemoryFile
    from rasterio.merge import merge

    held, opened = [], []
    for data, grid, crs in parts:
        memory = MemoryFile()
        with memory.open(driver="GTiff", width=data.shape[2], height=data.shape[1], count=4, dtype=data.dtype, crs=crs, transform=grid) as target:
            target.write(data)
        held.append(memory)
        opened.append(memory.open())
    data, grid = merge(opened)
    with rasterio.open(file, "w", driver="GTiff", width=data.shape[2], height=data.shape[1], count=4, dtype=data.dtype, crs=crs, transform=grid, compress="deflate") as target:
        target.write(data)
    print(file.name, data.shape, flush=True)


if __name__ == "__main__":
    for key, fetch in (("spa", spa), ("spielberg", spielberg)):
        if key in (sys.argv[1:] or FRAMES):
            folder = CACHE / key
            folder.mkdir(parents=True, exist_ok=True)
            satellite(folder, key)
            fetch(folder)
