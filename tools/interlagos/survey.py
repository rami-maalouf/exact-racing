# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "laspy[lazrs]>=2.5,<3", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Fetch the open survey of Interlagos into $INTERLAGOS (default artifacts/interlagos).

The city of São Paulo (GeoSampa) gives the picture from the air of 2020 at 0.10 m, the laser survey
of 2017 and the footprints of the buildings with their heights under CC BY-SA 4.0. What is made from
them stays in deck/survey/interlagos*, deck/circuits/interlagos/ and tools/interlagos/. The outline
(bacinger/f1-circuits, MIT) gives only the route. Everything is in SIRGAS 2000, UTM zone 23 south, metres."""

import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

import numpy as np
import rasterio
from rasterio.io import MemoryFile
from rasterio.transform import from_origin

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from usgs import get

ROOT = Path(os.environ.get("INTERLAGOS", Path(__file__).resolve().parents[2] / "artifacts/interlagos"))
ZONE = 31983
# west, south, east, north of the lap
LAP = (326440, 7377080, 327460, 7378480)
SHEETS = (424, 433, 452, 454, 461, 463)
LASER = "https://laz-m3dc-pmsp.s3.sa-east-1.amazonaws.com/MDS_color_3333-%d.laz"
PICTURES = "http://raster.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wms?"
HOUSES = "http://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs?"
OUTLINE = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/br-1940.geojson"


def once(target, url):
    if not target.exists():
        target.write_bytes(get(url))


def picture(target, layer, box, pixel, tile=2000):
    """the map server cuts a picture of a box. the first row is the northern one."""
    if target.exists():
        return
    west, south, east, north = box
    width, height = round((east - west) / pixel), round((north - south) / pixel)

    def cut(place):
        column, row = place
        wide, high = min(tile, width - column), min(tile, height - row)
        x, y = west + column * pixel, north - row * pixel
        query = dict(service="WMS", version="1.1.1", request="GetMap", layers=layer, styles="", srs=f"EPSG:{ZONE}")
        query |= dict(bbox=f"{x},{y - high * pixel},{x + wide * pixel},{y}", width=wide, height=high, format="image/png")
        with MemoryFile(get(PICTURES + urlencode(query))) as file, file.open() as src:
            return row, column, src.read([1, 2, 3])

    data = np.zeros((3, height, width), "u1")
    places = [(c, r) for r in range(0, height, tile) for c in range(0, width, tile)]
    for row, column, part in ThreadPoolExecutor(6).map(cut, places):
        data[:, row : row + part.shape[1], column : column + part.shape[2]] = part
    profile = dict(driver="GTiff", dtype="uint8", count=3, width=width, height=height, crs=ZONE)
    profile |= dict(transform=from_origin(west, north, pixel, pixel), tiled=True, compress="deflate")
    with rasterio.open(target, "w", **profile) as out:
        out.write(data)
    print(target.name, data.shape, flush=True)


def houses(target, box, tall=0):
    """the plan of each house in a box with its height, from the map of the city, page by page."""
    if target.exists():
        return
    query = dict(service="WFS", version="2.0.0", request="GetFeature", typeNames="geoportal:edificacao", count=5000)
    query |= dict(outputFormat="application/json", srsName=f"EPSG:{ZONE}", sortBy="cd_identificador")
    query["cql_filter"] = f"BBOX(ge_poligono,{','.join(map(str, box))}) AND qt_altura_edificacao > {tall}"
    found = []
    while len(found) % 5000 == 0:
        page = json.loads(get(HOUSES + urlencode(query | dict(startIndex=len(found)))))["features"]
        found += [dict(height=p["properties"]["qt_altura_edificacao"], rings=p["geometry"]["coordinates"]) for p in page]
        if not page:
            break
    target.write_text(json.dumps(found))
    print(target.name, len(found), "houses", flush=True)


if __name__ == "__main__":
    ROOT.mkdir(parents=True, exist_ok=True)
    jobs = [lambda q=q: once(ROOT / f"laser-{q}.laz", LASER % q) for q in SHEETS]
    jobs.append(lambda: once(ROOT / "br-1940.geojson", OUTLINE))
    jobs.append(lambda: picture(ROOT / "air-2020.tif", "ORTO_RGB_2020", LAP, 0.1))
    # the city on the hills around the lap, and its towers as far as the horizon.
    jobs.append(lambda: houses(ROOT / "houses-near.json", (324900, 7375730, 329000, 7379830)))
    jobs.append(lambda: houses(ROOT / "houses-tall.json", (318900, 7369730, 335000, 7385830), 20))
    list(ThreadPoolExecutor(len(jobs)).map(lambda job: job(), jobs))
