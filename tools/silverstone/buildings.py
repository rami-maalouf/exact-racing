# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.2,<3", "pyproj>=3.7,<4", "pyshp>=2.3,<3", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2", "shapely>=2,<3"]
# ///
"""Measure every roof around Silverstone in the laser survey of 2019 (Environment Agency, Open Government Licence).

uv run tools/silverstone/buildings.py writes deck/survey/silverstone-roofs.js. A roof is one rectangle: its middle and its
direction in the frame of the game, its length and depth, and the height above its ground at four depths, from the side
of the road to the back. deck/circuits/silverstone/stands.js says which of them are stands. Buildings that are newer than
the survey come from OS OpenMap Local of 2026 (Ordnance Survey, same licence), which has no heights.
"""

import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as nd
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from country import FOLDER, KEY, NORTH, WEST, read  # noqa: E402
import survey  # noqa: E402

REACH = 420  # metres from the road


def rectangle(points):
    """the smallest rectangle around a shape: middle, direction of the long side, length and depth."""
    from shapely import MultiPoint

    box = np.array(MultiPoint(points).minimum_rotated_rectangle.exterior.coords)
    a, b = box[1] - box[0], box[2] - box[1]
    if np.hypot(*a) < np.hypot(*b):
        a, b = b, a
    return box[:4].mean(0), a / np.hypot(*a), np.hypot(*a), np.hypot(*b)


def split(points, up):
    """a curved stand is cut across its length until its pieces fill their rectangles."""
    middle, along, length, depth = rectangle(points)
    if len(points) > 0.72 * length * depth or length < 36:
        return [(points, up, middle, along, length, depth)]
    first = (points - middle) @ along < 0
    return [part for half in (first, ~first) if half.sum() > 40 for part in split(points[half], up[half])]


def measure():
    ground, crown, tops = read("DTM"), np.nan_to_num(read("VOM")), read("FZ_DSM")
    height = np.nan_to_num(tops - ground)
    solid = (height > 2.2) & (nd.uniform_filter(crown, 3) < 0.6)
    label, _ = nd.label(nd.binary_opening(solid, iterations=1))
    f, road = survey.FRAMES[KEY], survey.centre(KEY)
    tree = cKDTree(road)
    ahead = np.roll(road, -1, 0) - np.roll(road, 1, 0)
    ahead /= np.hypot(*ahead.T)[:, None]
    out = []
    for n, box in enumerate(nd.find_objects(label), 1):
        row, column = np.nonzero(label[box] == n)
        if len(row) < 60:
            continue
        points = np.stack([WEST + box[1].start + column + 0.5, NORTH - box[0].start - row - 0.5], 1)
        floor = ground[box][row, column]
        for points, up, middle, along, length, depth in split(points, height[box][row, column]):
            far, k = tree.query(middle)
            # the laser sees the deck of a bridge as a roof. as a building it would stand on the road like a wall.
            if far > REACH or depth < 3 or tree.query(points)[0].min() < 4:
                continue
            # its direction is the one of the road beside it, so that a driver sees the front of a stand.
            along = along * (1 if along @ ahead[k] > 0 else -1)
            right = np.array([along[1], -along[0]])
            side = np.sign((middle - road[k]) @ [ahead[k][1], -ahead[k][0]])
            v = (points - middle) @ right * side  # grows away from the road
            steps = [float(np.median(up[near])) if (near := np.abs(v - q * depth) < depth / 8).any() else 0 for q in (-0.375, -0.125, 0.125, 0.375)]
            out.append([(middle[0] - f["east"]) * f["scale"], (f["north"] - middle[1]) * f["scale"], np.arctan2(along[0], along[1]), length * f["scale"], depth * f["scale"], float(len(points) / length / depth), *steps, k * 2, side * far, float(np.nanmedian(floor))])
    return sorted(out, key=lambda r: -r[3] * r[4])


def wing(roof):
    """the line of the long roof beside the pits, every eight metres: its front edge, its ridge and its back edge."""
    tops, f = read("FZ_DSM"), survey.FRAMES[KEY]
    x, z, h, length = roof[:4]
    u, v = np.arange(-length / 2 + 2, length / 2 - 1, 8.0), np.arange(-22, 23, 0.5)
    along, across = np.meshgrid(u, v, indexing="ij")
    east = f["east"] + (x + across * np.cos(h) + along * np.sin(h)) / f["scale"]
    north = f["north"] - (z + across * np.sin(h) - along * np.cos(h)) / f["scale"]
    up = nd.map_coordinates(nd.median_filter(np.nan_to_num(tops), 3), [NORTH - north - 0.5, east - WEST - 0.5], order=1)
    out = []
    for n, row in enumerate(up):
        high = np.nonzero(row > roof[12] + 9)[0]
        if len(high) > 12:
            front, back = high[0] + 2, high[-1] - 2
            out.append([u[n], v[front], row[front], v[front:back][row[front:back].argmax()], row[front:back].max(), v[back], row[back]])
    out = np.array(out)
    # the scan leaves teeth along both edges.
    out[:, [1, 2, 5, 6]] = nd.median_filter(out[:, [1, 2, 5, 6]], (5, 1), mode="nearest")
    # the first profile only grazes the tip, and in the second one the roof is a point.
    out = out[1:]
    out[0, 1::2], out[0, 2::2] = out[0, 3], out[0, 4]
    return out.tolist()


def newer(roofs):
    """buildings that the map of 2026 has and the laser of 2019 has not."""
    import io
    import zipfile

    import shapefile
    from rasterio.features import geometry_mask
    from rasterio.transform import from_origin

    f, road = survey.FRAMES[KEY], survey.centre(KEY)
    tree = cKDTree(road)
    box = (*(road.min(0) - REACH), *(road.max(0) + REACH))
    with zipfile.ZipFile(FOLDER / "os/oml.zip") as pack:
        parts = {end: io.BytesIO(pack.read(next(n for n in pack.namelist() if n.endswith("SP_Building." + end)))) for end in ("shp", "shx", "dbf")}
    tops, ground = read("FZ_DSM"), read("DTM")
    out = []
    for shape in shapefile.Reader(**parts).iterShapes(bbox=box):
        points = np.array(shape.points[: (list(shape.parts) + [len(shape.points)])[1]])
        middle, along, length, depth = rectangle(points)
        far, k = tree.query(middle)
        if far > REACH or length * depth < 90:
            continue
        row, column = (NORTH - points[:, 1]).astype(int), (points[:, 0] - WEST).astype(int)
        spot = slice(row.min(), row.max() + 1), slice(column.min(), column.max() + 1)
        at = from_origin(WEST + column.min(), NORTH - row.min(), 1, 1)
        inside = geometry_mask([shape.__geo_interface__], tops[spot].shape, at, invert=True, all_touched=True)
        if np.nanmedian((tops[spot] - ground[spot])[inside]) > 1.5:
            continue
        out.append([(middle[0] - f["east"]) * f["scale"], (f["north"] - middle[1]) * f["scale"], np.arctan2(along[0], along[1]), length * f["scale"], depth * f["scale"], float(np.nanmedian(ground[spot]))])
    return sorted(out, key=lambda r: -r[3] * r[4])


def table(name, rows):
    line = lambda r: "  [" + ", ".join(f"{v:.3f}" if abs(v) < 4 else f"{v:.1f}" for v in r) + "],"
    return f"export const {name} = [\n" + "\n".join(map(line, rows)) + "\n];\n"


if __name__ == "__main__":
    roofs = measure()
    head = "// generated by uv run tools/silverstone/buildings.py from the laser survey of 2019, environment agency, and from os openmap local\n// of 2026, ordnance survey, both under the open government licence 3.0.\n"
    about = "// x, z, direction, length, depth, how much of the rectangle is roof, four heights from the road to the back, station, distance to the right, ground.\n"
    text = head + about + table("roofs", roofs)
    text += "// along, then across and height of the front edge, of the ridge and of the back edge.\n" + table("wing", wing(roofs[0]))
    text += "// x, z, direction, length, depth, ground. the map gives no heights.\n" + table("newer", newer(roofs))
    (survey.ROOT / "deck/survey/silverstone-roofs.js").write_text(text)
    print(len(roofs), "roofs")
