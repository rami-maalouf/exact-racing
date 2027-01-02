# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "pyproj", "fast-simplification"]
# ///
# the islands on the horizon: real heights of ign france, turned to the evening sun of the circuit. the island of riou with
# its islets, as a boat in the east sees them, and the islands of hyeres from the north.
#   COAST_DATA=<folder> uv run tools/coast/isles.py     writes deck/aurelia/isles.json
import json, pathlib
import fast_simplification, numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage as nd
from geo import fetch
from place import SEA, SUN

out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia/isles.json"
lambert = Transformer.from_crs(4326, 2154, always_xy=True).transform
MIDDLE = np.array([250.0, 50.0])  # of the circuit
# box: west, south, east and north in degrees. anchor: the place that stands on `bearing`, `far` metres away, when somebody
# really looks towards `look`. soft: the sides of the box where land goes on, so it has to come down to the sea there.
groups = [
    dict(name="riou", box=(5.335, 43.162, 5.42, 43.2055), step=10, anchor=(5.386, 43.1765), look=270, bearing=265, far=6000, soft="n", faces=9000),
    dict(name="hyeres", box=(6.345, 42.985, 6.52, 43.065), step=20, anchor=(6.425, 43.02), look=180, bearing=213, far=12500, soft="", faces=3600),
]
flat = lambda bearing: np.array([np.sin(np.radians(bearing)), np.cos(np.radians(bearing))])

def island(name, box, step, anchor, look, bearing, far, soft, faces):
    (west, south), (east, north) = lambert(*box[:2]), lambert(*box[2:])
    west, south, east, north = (round(v / 100) * 100 for v in (west, south, east, north))
    h = fetch("coarse", west, south, east, north, step)
    rows, cols = h.shape
    y, x = np.mgrid[0:rows, 0:cols]
    for side, room in (("n", y), ("s", rows - 1 - y), ("w", x), ("e", cols - 1 - x)):
        if side in soft: h = h * np.clip((room * step - 40) / 400, 0, 1) ** 0.6
    # the shore is a clear line: under it the ground falls away.
    h = np.where(h > 0.8, h, -14.0)
    land = nd.binary_dilation(h > 0, iterations=2)
    # two triangles in each cell of land, then only as many as the eye needs.
    a = np.nonzero((land[:-1, :-1] | land[1:, 1:]).ravel())[0]; a = a + a // (cols - 1)
    cells = np.concatenate([np.column_stack([a, a + cols, a + 1]), np.column_stack([a + 1, a + cols, a + cols + 1])])
    points = np.column_stack([x.ravel() * step, h.ravel(), y.ravel() * step]).astype(np.float32)
    points, cells = fast_simplification.simplify(points, cells.astype(np.int32), target_count=faces)
    # the share of the sun: does a higher place stand between a point and the sun? the sun turns with the island.
    turn = bearing - look
    to = flat(np.degrees(np.arctan2(SUN[0], -SUN[2])) - turn)
    rise = SUN[1] / np.hypot(SUN[0], SUN[2])
    lit = np.ones(len(points))
    for k in np.geomspace(25, 2600, 48):
        over = nd.map_coordinates(h, [(points[:, 2] - to[1] * k) / step, (points[:, 0] + to[0] * k) / step], order=1, mode="nearest") - points[:, 1] - k * rise
        lit = np.minimum(lit, np.clip(0.5 - over / (6 + k * 0.02), 0, 1))
    # from the map of france to the horizon of the game: x runs east and z runs south.
    ax, ay = lambert(*anchor)
    way = np.column_stack([points[:, 0] + west + step / 2 - ax, north - step / 2 - points[:, 2] - ay])
    c, s = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    spot = MIDDLE + far * flat(bearing) * (1, -1)
    place = np.column_stack([spot[0] + way[:, 0] * c + way[:, 1] * s, SEA + points[:, 1], spot[1] - (way[:, 1] * c - way[:, 0] * s)])
    return place, cells, lit

def seen(place, cells):
    """the faces that somebody on the circuit sees. each eye paints them from far to near and looks what is left."""
    keep = np.zeros(len(cells), bool)
    for x, z in MIDDLE + np.array([(0, 0), (-280, -200), (280, -200), (280, 300), (-280, 300)]):
        d = place - (x, 2.0, z)
        far = np.hypot(d[:, 0], d[:, 2])
        angle, up = np.degrees(np.arctan2(d[:, 0], -d[:, 2])) % 360, np.degrees(np.arctan2(d[:, 1], far))
        low = angle.min()
        spots = np.column_stack([(angle - low) * 100, 20 + (up.max() - up) * 250])
        im = Image.new("I", (int(spots[:, 0].max()) + 2, int(20 + up.max() * 250 + 8)))
        ink = ImageDraw.Draw(im)
        for i in np.argsort(-far[cells].mean(1)): ink.polygon([tuple(p) for p in spots[cells[i]]], fill=int(i) + 1)
        found = np.unique(np.asarray(im))
        keep[found[found > 0] - 1] = True
    return cells[keep]

steps = lambda v: np.diff(np.concatenate([[0], np.asarray(v)])).astype(int).tolist()
shapes = []
for group in groups:
    place, cells, lit = island(**group)
    cells = seen(place, cells)
    used, index = np.unique(cells, return_inverse=True)
    place, lit = place[used], lit[used]
    # neighbours in the file are neighbours on the island, so the steps stay short.
    order = np.lexsort((place[:, 2], np.round(place[:, 0] / 120)))
    back = np.empty_like(order); back[order] = np.arange(len(order))
    index, place, lit = back[index].reshape(-1, 3), place[order], lit[order]
    index = index[np.argsort(index.min(1))]
    grain = 4 if group["far"] > 12000 else 2
    shapes.append({"grain": grain, "x": steps(np.round(place[:, 0] / grain)), "z": steps(np.round(place[:, 2] / grain)), "y": steps(np.round(place[:, 1])), "lit": "".join(str(int(v)) for v in np.round(lit * 9)), "face": steps(index.ravel())})
    print(group["name"], len(place), "corners", len(index), "faces, highest", round(float(place[:, 1].max())), "metres")
out.write_text(json.dumps(shapes, separators=(",", ":")) + "\n")
print(out.name, out.stat().st_size, "bytes")
