# open data of ign france (licence ouverte 2.0) in lambert 93 metres: laser heights with
# trees and houses, bare ground, air photographs and land cover. every answer is kept in
# $COAST_DATA, so a second run needs no network.
import io, json, os, pathlib, time, urllib.parse, urllib.request
import numpy as np
from PIL import Image

data = pathlib.Path(os.environ.get("COAST_DATA", "target/coast"))
layers = {
    "top": "IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
    "ground": "IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93",
    "coarse": "ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES",
    "photo": "ORTHOIMAGERY.ORTHOPHOTOS",
    "cover": "IGNF_COSIA_2021-2023",
}
heights = ("top", "ground", "coarse")

def ask(kind, box, w, h):
    form = "image/x-bil;bits=32" if kind in heights else "image/png" if kind == "cover" else "image/jpeg"
    query = urllib.parse.urlencode({"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap", "LAYERS": layers[kind], "STYLES": "", "CRS": "EPSG:2154", "BBOX": ",".join(map(str, box)), "WIDTH": w, "HEIGHT": h, "FORMAT": form})
    for wait in (0, 2, 6, 15, 40, 90):
        time.sleep(wait)
        try:
            request = urllib.request.Request("https://data.geopf.fr/wms-r?" + query, headers={"User-Agent": "terrain-fetch/1.0"})
            raw = urllib.request.urlopen(request, timeout=120).read()
            if kind in heights:
                return np.frombuffer(raw, "<f4").reshape(h, w)
            return np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"))
        except Exception as error:
            problem = error
    raise RuntimeError(f"{kind} {box}: {problem}")

def fetch(kind, west, south, east, north, step, tile=1000):
    """a grid with its first row in the north. each cell holds the value at its centre."""
    folder = data / "ign"
    folder.mkdir(parents=True, exist_ok=True)
    cols, rows = round((east - west) / step), round((north - south) / step)
    flat = kind in heights
    out = np.zeros((rows, cols) if flat else (rows, cols, 3), np.float32 if flat else np.uint8)
    for r in range(0, rows, tile):
        for c in range(0, cols, tile):
            h, w = min(tile, rows - r), min(tile, cols - c)
            x, y = west + c * step, north - r * step
            box = (x, y - h * step, x + w * step, y)
            name = folder / ("%s_%d_%d_%d_%d_%g.npy" % (kind, *map(int, box), step))
            if not name.exists():
                np.save(name, ask(kind, box, w, h))
                time.sleep(0.15)
            out[r : r + h, c : c + w] = np.load(name)
    return np.where(out < -500, np.float32(-1), out) if flat else out

def buildings(west, south, east, north):
    """the ground plan of every building, with its use, from bd topo."""
    name = data / "ign" / f"buildings_{west}_{south}_{east}_{north}.json"
    if not name.exists():
        query = urllib.parse.urlencode({"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": "BDTOPO_V3:batiment", "SRSNAME": "EPSG:2154", "BBOX": f"{west},{south},{east},{north},EPSG:2154", "OUTPUTFORMAT": "application/json", "COUNT": 5000})
        request = urllib.request.Request("https://data.geopf.fr/wfs/ows?" + query, headers={"User-Agent": "terrain-fetch/1.0"})
        name.write_bytes(urllib.request.urlopen(request, timeout=120).read())
    return json.loads(name.read_text())["features"]
