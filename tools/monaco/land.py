# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pillow", "opencv-python-headless"]
# ///
"""Measure the land, the houses and the trees of Monaco. Run COAST_DATA=<folder> uv run tools/monaco/land.py after road.py.

Everything comes from ign france, licence ouverte 2.0: the ground and the tops from the laser survey, the plans of the
houses from bd topo, the colours from the air photograph. Writes deck/survey/monaco-land.bin and the two pictures of the
ground beside it. The road owns its strip: the ground ends at the foot of the barriers and meets them there."""

import gzip
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, map_coordinates, maximum_filter, minimum_filter
from scipy.spatial import Delaunay, cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/coast"))
import geo  # noqa: E402

DATA = Path(os.environ["COAST_DATA"])
BOX = (1055700, 6302200, 1057100, 6303900)
WIDE = (1050000, 6297000, 1062000, 6309000)  # the mountains behind the town
SEA = 0.25  # metres in the national heights, a calm day in may
ROOM = 0.6
road = np.load(DATA / "road.npz")
rows, scale = road["rows"], float(road["scale"])
origin = rows[0, :2]
count = len(rows)
side = np.roll(rows[:, :2], -2, 0) - np.roll(rows[:, :2], 2, 0)
side = np.c_[side[:, 1], -side[:, 0]] / np.linalg.norm(side, axis=1)[:, None]
tunnel = (rows[:, 5] > 628) & (rows[:, 5] < 984)
tree = cKDTree(rows[:, :2])


def game(xy):
    """from lambert 93 to metres east and south of the timing line."""
    return (np.asarray(xy, float) - origin) * [scale, -scale]


def lambert(xz):
    return np.asarray(xz, float) / [scale, -scale] + origin


# the quays between the streets of the port, in metres of the game.
PORT = [(9, -186), (62, -190), (300, -218), (420, -254), (610, -300), (720, -180), (560, 90), (500, 170), (200, 246), (190, 284), (118, 296), (72, 214), (34, 110), (8, 12), (2, -100)]


def read(grid, step, box, xy, order=1):
    at = [(box[3] - xy[..., 1]) / step - 0.5, (xy[..., 0] - box[0]) / step - 0.5]
    return map_coordinates(grid, at, order=order, mode="nearest")


def beside(xy):
    """the nearest station, and the distance from the middle of the road to the right."""
    k = tree.query(xy)[1]
    return k, ((xy - rows[k, :2]) * side[k]).sum(-1)


def surface():
    ground, top = (geo.fetch(kind, *BOX, 0.5).astype(np.float32) for kind in ("ground", "top"))
    # the survey holds decks of yachts and waves. what belongs to the land is one large piece above the water.
    dry = gaussian_filter(ground, 1.5) > 0.75
    parts, n = label(dry)
    size = np.bincount(parts.ravel())
    size[0] = 0
    land = size[parts] > 6000
    # around the port the laser met tents, stands and cranes as often as the ground. the quays there are flat.
    flat = np.zeros(ground.shape, np.uint8)
    cv2.fillPoly(flat, [np.round((lambert(PORT) - [BOX[0], BOX[3]]) * [2, -2]).astype(np.int32)], 1)
    ground = np.where((flat > 0) & (ground > 2.6), np.minimum(ground, 2.6 + 0.12 * gaussian_filter(ground, 24)), ground)
    return np.where(land, ground, -4), top, land


def mesh(ground, land, coarse):
    """points close together beside the road and far apart in the mountains, in triangles."""
    points, heights = [], []

    def grid(box, step, low, high, inside=None):
        x, y = np.meshgrid(np.arange(box[0] + step / 2, box[2], step), np.arange(box[1] + step / 2, box[3], step))
        xy = np.stack([x, y], -1).reshape(-1, 2)
        away = tree.query(xy)[0]
        xy = xy[(away >= low) & (away < high)]
        if inside is not None:
            xy = xy[~((xy > [inside[0], inside[1]]) & (xy < [inside[2], inside[3]])).all(1)]
        return xy

    for step, low, high in ((3, 0, 45), (6, 45, 130), (12, 130, 330), (25, 330, 9999)):
        xy = grid(BOX, step, low, high)
        k, d = beside(xy)
        xy = xy[(np.abs(d) > rows[k, 3] + ROOM + 1.6) | tunnel[k] | (np.linalg.norm(xy - rows[k, :2], axis=1) > 12)]
        points.append(xy)
        heights.append(read(ground, 0.5, BOX, xy))
    for step, low, high in ((60, 0, 1800), (150, 1800, 4000), (350, 4000, 20000)):
        xy = grid(WIDE, step, low, high, BOX)
        points.append(xy)
        heights.append(read(coarse, 10, WIDE, xy))
    # the foot of each barrier, with the height of the road there. under the roof of the tunnel the town goes on above.
    for way in (-1, 1):
        d = way * (rows[:, 3] + ROOM + 0.45)
        edge = rows[:, :2] + d[:, None] * side
        points.append(edge[~tunnel])
        heights.append((rows[:, 2] + rows[:, 4] * d)[~tunnel])
    points, heights = np.concatenate(points), np.concatenate(heights)
    # the tunnel keeps its room under the town.
    k, d = beside(points)
    over = tunnel[k] & (np.abs(d) < rows[k, 3] + 4) & (np.linalg.norm(points - rows[k, :2], axis=1) < 12)
    heights = np.where(over, np.maximum(heights, rows[k, 2] + 6.6), heights)
    # a slope in the wide survey is under water where the sea begins.
    heights = np.where(heights < 0.4, -4, heights)
    faces = Delaunay(points - origin).simplices
    middle = points[faces].mean(1)
    k, d = beside(middle)
    on_road = (np.abs(d) < rows[k, 3] + ROOM + 0.4) & ~tunnel[k] & (np.linalg.norm(middle - rows[k, :2], axis=1) < 12)
    # at both ends a triangle would hang from the street above down to the road.
    hangs = (np.abs(d) < rows[k, 3] + 3.5) & tunnel[k] & (heights[faces].min(1) < rows[k, 2] + 5.5)
    # nobody looks at the bottom of the sea.
    drowned = (heights[faces] < -3).all(1)
    return points, heights, faces[~on_road & ~drowned & ~hangs]


def simple(ring, slack=0.35):
    """a plan without the corners that nobody sees."""
    ring = np.asarray(ring, np.float32)[:-1, :2]
    out = cv2.approxPolyDP(ring[:, None], slack, True)[:, 0].astype(float)
    return out if len(out) > 2 else None


def houses(ground, top):
    out = []
    for f in geo.buildings(*BOX):
        p, g = f["properties"], f["geometry"]
        for polygon in g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]:
            flat = np.array(polygon[0])[:, :2]
            ring = simple(flat - origin)
            if ring is None:
                continue
            ring += origin
            area = 0.5 * np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])
            if area < 0:
                ring = ring[::-1]
            if abs(area) < 12:
                continue
            # the laser knows the roof better than the map does: the middle of what it met inside the plan.
            low, high = ring.min(0), ring.max(0)
            x, y = np.meshgrid(np.arange(low[0], high[0], 1.0), np.arange(low[1], high[1], 1.0))
            grid = np.stack([x, y], -1).reshape(-1, 2).astype(np.float32)
            within = np.array([cv2.pointPolygonTest((ring - low).astype(np.float32)[:, None], (float(a), float(b)), False) > 0 for a, b in grid - low])
            if within.sum() < 6:
                continue
            roof = np.percentile(read(top, 0.5, BOX, grid[within]), [50, 90])
            walls = np.concatenate([ring, (ring + np.roll(ring, -1, 0)) / 2])
            foot = read(ground, 0.5, BOX, walls)
            foot = foot[foot > 0.3]
            base = float(foot.min()) if len(foot) else 1.0
            k, d = beside(ring)
            if roof[0] - base < 2.6:
                continue
            out.append(dict(ring=ring, base=base, top=float(roof[0]), peak=float(roof[1]), area=abs(area), away=float(tree.query(walls)[0].min()), use=p["usage_1"], kind=p["nature"], d=d, k=k))
    return out


def dress(town, top):
    """what kind of house each one is. only the plans and the heights are measured, the rest is a choice by its size."""
    square = np.array([1056330.0, 6303130.0])  # the middle of the square of the casino
    out = []
    for n, h in enumerate(town):
        ring, tall, luck = h["ring"], h["top"] - h["base"], n * 7919 % 101 / 101
        center = ring.mean(0)
        # a plan of the map is right to 2.5 m, so a corner can stand on the road. it goes back behind the barrier.
        over = under(ring)
        if over is not None:
            h["base"] = min(over + 6.4, h["top"] - 2.5)
        else:
            k, d = beside(ring)
            near = np.linalg.norm(ring - rows[k, :2], axis=1) < 14
            limit = rows[k, 3] + ROOM + 0.9
            move = near & (np.abs(d) < limit) & ~tunnel[k]
            ring = ring + (np.where(d < 0, -limit, limit) - d)[:, None] * side[k] * move[:, None]
        if h["use"] == "Religieux":
            style = "bare"
        elif tall < 5:
            style = "bare" if h["area"] < 60 else "office"
        elif np.linalg.norm(center - square) < 190 and tall < 40:
            style = "palace"
        elif tall > 34:
            style = ("terrace", "garden", "terrace", "glass")[int(luck * 4)]
        elif h["area"] > 2500 and tall < 16:
            style = "office"
        elif tall > 21:
            style = ("terrace", "garden", "epoque")[int(luck * 3)]
        else:
            style = ("epoque", "epoque", "plain", "garden", "epoque")[int(luck * 5)]
        sells = h["away"] < 26 and tall > 6 and over is None and style != "bare"
        out.append((STYLES.index(style), n * 31 % 97, int(sells) + 2 * int(h["away"] < 60 and tall > 4), h["base"], h["top"], game(ring)))
    return out


STYLES = ["epoque", "palace", "plain", "terrace", "garden", "office", "glass", "wall", "bare"]


def under(ring):
    """the height of the road that runs through this plan, or none."""
    low = ring.min(0)
    shape = (ring - low).astype(np.float32)[:, None]
    hit = [y for (x, z), y in zip(rows[:, :2] - low, rows[:, 2]) if cv2.pointPolygonTest(shape, (float(x), float(z)), True) > 1]
    return max(hit) if len(hit) > 2 else None


def trees(ground, top, land, town, photo, box):
    """the top of each crown that the laser met between the houses, where the photograph is green."""
    high = np.where(land, top - ground, 0)
    mask = np.zeros(high.shape, np.uint8)
    for h in town:
        cv2.fillPoly(mask, [np.round((h["ring"] - [BOX[0], BOX[3]]) * [2, -2]).astype(np.int32)], 1)
    high[cv2.dilate(mask, np.ones((3, 3), np.uint8)) > 0] = 0
    smooth = gaussian_filter(high, 1.6)
    peaks = np.argwhere((smooth == maximum_filter(smooth, 9)) & (smooth > 2.6) & (smooth < 24))
    xy = np.c_[BOX[0] + (peaks[:, 1] + 0.5) / 2, BOX[3] - (peaks[:, 0] + 0.5) / 2]
    tall = high[peaks[:, 0], peaks[:, 1]].clip(3, 22)
    green = photo.astype(np.float32)
    colour = np.stack([read(gaussian_filter(green[..., c], 2), 0.5, BOX, xy) for c in range(3)], -1)
    leafy = colour[:, 1] > colour[:, 0] * 1.03
    k, d = beside(xy)
    away = np.linalg.norm(xy - rows[k, :2], axis=1)
    clear = (np.abs(d) > rows[k, 3] + ROOM + 1.2) | (away > 14)
    # in the port a mast looks like a tree. the real ones there stand beside the road.
    port = np.array([cv2.pointPolygonTest(np.float32(lambert(PORT)), (float(x), float(y)), False) > 0 for x, y in xy])
    keep = leafy & clear & (away < 700) & (~port | (away < 20))
    xy, tall = xy[keep], tall[keep]
    return np.c_[game(xy), read(ground, 0.5, BOX, xy), tall, tree.query(xy)[0]]


def picture(name, kind, box, step, quality, soft=0.0):
    image = geo.fetch(kind, *box, step).astype(np.float32)
    if soft:
        # the shadows of the photograph belong to another hour, so most of their depth goes.
        light = image @ np.array([0.3, 0.6, 0.1], np.float32) + 1
        around = np.maximum(cv2.GaussianBlur(light, (0, 0), 14), 55)
        image *= (np.clip(light, 1, None) ** -soft * around**soft)[..., None].clip(0.6, 2.6)
    Image.fromarray(image.clip(0, 255).astype(np.uint8)).save(ROOT / "deck/survey" / name, quality=quality, method=6)
    west, north = game([box[0], box[3]])
    east, south = game([box[2], box[1]])
    print(name, image.shape, (ROOT / "deck/survey" / name).stat().st_size // 1024, "KB")
    return [round(float(v), 9) for v in (west, north, 1 / (east - west), 1 / (south - north))]


def planes(values, width):
    """whole numbers as steps from one to the next, one plane for each byte, so that they pack well."""
    values = np.asarray(values, np.int64)
    steps = np.diff(values, axis=0, prepend=np.zeros((1,) + values.shape[1:], np.int64)).astype(np.int32)
    raw = steps.T.astype("<i4").tobytes()
    return np.frombuffer(raw, np.uint8).reshape(-1, 4)[:, :width].T.tobytes()


def main():
    ground, top, land = surface()
    points, heights, faces = mesh(ground, land, geo.fetch("coarse", *WIDE, 10))
    town = houses(ground, top)
    grove = trees(ground, top, land, town, geo.fetch("photo", *BOX, 0.5), BOX)
    flat = game(points)
    # corners and triangles in the order of a walk over squares, so that each square is one part of the index.
    cell = lambda xy: np.floor(xy / np.where(np.abs(xy).max(-1, keepdims=True) < 1500, 170, 2400)).astype(int)
    order = np.lexsort((flat[:, 0], *cell(flat).T))
    place = np.empty(len(order), int)
    place[order] = np.arange(len(order))
    faces, flat, heights = place[faces], flat[order], heights[order]
    middle = flat[faces].mean(1)
    spot = cell(middle) + np.where(np.abs(middle).max(1) < 1500, 0, 1000)[:, None]
    order = np.lexsort((faces.min(1), *spot.T))
    faces, spot = faces[order], spot[order]
    cuts = np.flatnonzero(np.r_[True, (np.diff(spot, axis=0) != 0).any(1), True])
    # each triangle turns its face up.
    a, b, c = (flat[faces[:, k]] for k in range(3))
    wrong = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) > 0
    faces[wrong] = faces[wrong][:, ::-1]
    near = [rows[:, 0].min() - 150, rows[:, 1].min() - 150, rows[:, 0].max() + 150, rows[:, 1].max() + 150]
    near = [round(v / 10) * 10 for v in near]
    plans = [[style, tone, flags, round(base * 10), round(high * 10), *np.round(ring * 10).astype(int).ravel().tolist()] for style, tone, flags, base, high, ring in dress(town, top)]
    parts = {
        "corners": planes(np.round(np.c_[flat, heights] * 100), 4),
        "faces": planes(faces, 3),
        "trees": np.round(grove * [10, 10, 10, 10, 1]).astype("<i2").tobytes(),
        "houses": json.dumps(plans, separators=(",", ":")).encode(),
    }
    head = {
        "corners": len(flat), "faces": len(faces), "cuts": (np.r_[cuts] * 3).tolist(), "styles": STYLES, "sea": SEA,
        "near": picture("monaco-near.webp", "photo", near, 0.5, 74, 0.45), "far": picture("monaco-far.webp", "photo", WIDE, 6, 70),
        "parts": {name: len(raw) for name, raw in parts.items()},
    }
    packed = gzip.compress(json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(parts.values()), 9, mtime=0)
    (ROOT / "deck/survey/monaco-land.bin").write_bytes(packed)
    print(len(flat), "corners", len(faces), "triangles", len(cuts) - 1, "squares", len(plans), "houses", len(grove), "trees", len(packed) // 1024, "KB")


if __name__ == "__main__":
    main()
