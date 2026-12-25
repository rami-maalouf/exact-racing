# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.2,<3", "pyproj>=3.7,<4", "pyshp>=2.3,<3", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""Make the files that tools/land.py reads for Silverstone from open data. Nothing here ships.

uv run tools/silverstone/country.py, with the files below in $LAND/silverstone:
  DTM, FZ_DSM, VOM and Intensity_LZ of tile SP6540, National LIDAR Programme 2019, Environment Agency
  os/t50.zip, OS Terrain 50, and os/oml.zip, OS OpenMap Local for SP, Ordnance Survey
All of them come under the Open Government Licence.

No open photograph from the air shows Silverstone. The laser gives a brightness for every metre, and that is enough to
tell asphalt from grass. Sentinel-2 gives the colour of every ten metres. Together they make the picture of the ground.
"""

import io
import sys
import zipfile
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject
from scipy import ndimage as nd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import survey  # noqa: E402

KEY = "silverstone"
FOLDER = survey.CACHE / KEY
WEST, NORTH, SIDE = 465000, 245000, 5000  # the laser tile, in metres of the british grid
FAR = (456000, 252000, 23000)  # the wide country, with a step of 25 metres
CROWNS = 13  # metres that a wood stands high where no laser file is kept. an estimate
# the reflectance of asphalt, roofs and crowns, times ten thousand, from ten metre squares that hold nothing else.
ASPHALT, ROOF, CROWN = (np.array(c, np.float32)[:, None, None] for c in ((930, 880, 780), (1400, 1400, 1350), (330, 460, 290)))


def read(name):
    with rasterio.open(next(FOLDER.glob(name + "_SP*.tif"))) as f:
        a = f.read(1)
    return np.where(a < -100, np.nan, a)


def store(name, data, west, north, step, kind="float32"):
    data = np.atleast_3d(data.T).T if data.ndim == 2 else data
    with rasterio.open(
        FOLDER / (name + ".tif"), "w", driver="GTiff", width=data.shape[2], height=data.shape[1], count=len(data),
        dtype=kind, crs=27700, transform=from_origin(west, north, step, step), compress="deflate",
    ) as f:
        f.write(data.astype(kind))
    print(name, data.shape, float(np.nanmin(data)), float(np.nanmax(data)), flush=True)


def terrain():
    """the terrain of the ordnance survey, joined and read every 25 metres."""
    west, north, side = FAR
    coarse = np.full((side // 50 + 400, side // 50 + 400), np.nan, np.float32)
    x0, y0 = west // 10000 * 10000, -(-north // 10000) * 10000
    with zipfile.ZipFile(FOLDER / "os/t50.zip") as pack:
        for name in pack.namelist():
            square = Path(name).name[:4]
            if "/sp/" not in name or not name.endswith(".zip"):
                continue
            east, up = 400000 + int(square[2]) * 10000, 200000 + int(square[3]) * 10000
            row, column = (y0 - up - 10000) // 50, (east - x0) // 50
            if row < 0 or column < 0 or row + 200 > len(coarse) or column + 200 > len(coarse):
                continue
            with zipfile.ZipFile(io.BytesIO(pack.read(name))) as part:
                text = part.read(next(n for n in part.namelist() if n.lower().endswith(".asc"))).decode().split("\n")
            coarse[row : row + 200, column : column + 200] = np.loadtxt(text[5:], max_rows=200, dtype=np.float32)
    at = (np.arange(side // 25) + 0.5) * 25
    # a cell of the file stands for the height in its middle.
    row, column = np.meshgrid((y0 - north + at) / 50 - 0.5, (west - x0 + at) / 50 - 0.5, indexing="ij")
    return nd.map_coordinates(coarse, [row, column], order=1).astype(np.float32)


def woods():
    import shapefile

    west, north, side = FAR
    with zipfile.ZipFile(FOLDER / "os/oml.zip") as pack:
        parts = {end: io.BytesIO(pack.read(next(n for n in pack.namelist() if n.endswith("SP_Woodland." + end)))) for end in ("shp", "shx", "dbf")}
    shapes = [s.__geo_interface__ for s in shapefile.Reader(**parts).iterShapes(bbox=(west, north - side, west + side, north))]
    return rasterize(shapes, (side // 25, side // 25), transform=from_origin(west, north, 25, 25))


def satellite(step):
    out = np.zeros((4, SIDE // step, SIDE // step), np.float32)
    with rasterio.open(FOLDER / "satellite.tif") as f:
        reproject(rasterio.band(f, [1, 2, 3, 4]), out, dst_transform=from_origin(WEST, NORTH, step, step), dst_crs=27700, resampling=Resampling.bilinear)
    return out


def coarse(a):
    return a.reshape(*a.shape[:-2], SIDE // 10, 10, SIDE // 10, 10).mean((-1, -3))


def fine(a):
    at = (np.arange(SIDE) + 0.5) / 10 - 0.5
    grid = np.meshgrid(at, at, indexing="ij")
    return np.stack([nd.map_coordinates(band, grid, order=1, mode="nearest") for band in a]).astype(np.float32)


def summer(ground, tops, crown):
    light = read("Intensity_LZ")
    light = np.where(np.isfinite(light), light, 300).astype(np.float32)
    calm = nd.median_filter(light, 3)
    step = lambda v, low, high: np.clip((v - low) / (high - low), 0, 1)
    tree = step(crown, 1.2, 2.4)
    roof = step(tops - ground, 1.8, 2.6) * (1 - tree)
    # water and wet ground are dark too, but they are not grey.
    seen = satellite(10)
    alive = fine(((seen[3] - seen[0]) / (seen[3] + seen[0] + 1))[None])[0]
    asphalt = step(calm, 215, 165) * step(alive, 0.72, 0.6) * (1 - tree) * (1 - roof)
    rest = 1 - tree - roof - asphalt
    share = [coarse(v) for v in (tree, roof, asphalt, rest)]
    # what is left of the colour of a square, without its asphalt, roofs and crowns, is the colour of its open ground.
    left = seen[:3] - CROWN * share[0] - ROOF * share[1] - ASPHALT * share[2]
    good = share[3] > 0.45
    open_ground = np.clip(left / np.maximum(share[3], 0.45), 150, 3000)
    weight = nd.gaussian_filter(good.astype(np.float32), 1.2) + 1e-4
    around = np.stack([nd.gaussian_filter(np.where(good, b, 0), 1.2) for b in open_ground]) / weight
    far = np.stack([nd.gaussian_filter(np.where(good, b, 0), 9) for b in open_ground]) / (nd.gaussian_filter(good.astype(np.float32), 9) + 1e-4)
    open_ground = np.where(good, open_ground, np.where(weight > 0.05, around, far))
    # small marks in the grass and on the asphalt come from the laser.
    marks = np.clip(calm / np.maximum(nd.gaussian_filter(calm, 7), 1), 0.6, 1.6)
    colour = fine(open_ground) * marks**0.35 * rest + ASPHALT * marks**0.6 * asphalt + ROOF * roof + CROWN * tree
    c = colour / 10000 * 3
    c = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
    return np.clip(c, 0, 1) * 255 + 0.5


if __name__ == "__main__":
    survey.satellite(FOLDER, KEY)
    ground, crown = read("DTM"), np.nan_to_num(read("VOM"))
    tops = np.fmax(read("FZ_DSM"), ground)
    store("ground", ground, WEST, NORTH, 1)
    store("tops", ground + crown, WEST, NORTH, 1)
    wide = terrain()
    store("wide-ground", wide, FAR[0], FAR[1], 25)
    store("wide-tops", wide + CROWNS * woods(), FAR[0], FAR[1], 25)
    store("summer", summer(ground, tops, crown), WEST, NORTH, 1, "uint8")
