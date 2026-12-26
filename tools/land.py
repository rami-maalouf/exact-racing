# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numba>=0.61", "numpy>=2.1,<2.4", "pillow>=11,<12", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""Build the land around Spa and the Red Bull Ring from the open survey.

Run uv run tools/survey.py first, then uv run tools/land.py [spa|spielberg]. The land is one
surface from the barrier to the horizon. Inside a forest it climbs to the height where the
crowns close, so nothing below or behind them has to be drawn. It has fine triangles
where a driver comes close and coarse ones where nobody on the lap can see.
"""

import gzip
import json
import subprocess
import sys

import numpy as np
import rasterio
from numba import njit, prange
from PIL import Image
from pyproj import Transformer
from scipy import ndimage as nd
from scipy.spatial import cKDTree

import survey

sys.path.insert(0, str(survey.ROOT / "tools/flora"))
import forest  # the kinds of trees, in the order that the game knows them

CELL = 2  # metres between the finest corners
NEAR = 2048  # cells along one side of the square with fine data
STEP = 16  # fine cells between two coarse samples outside it
REACH = {"spa": 13, "spielberg": 15, "silverstone": 13, "suzuka": 15, "interlagos": 13, "montreal": 13, "austin": 13, "monza": 13, "miami": 13}  # the whole square is 2 ** n cells wide
STATION = 50  # metres of road that share one list of visible land
BLOCK = 1500  # triangles that are drawn or left out together
GAIN = 4  # the pictures store reflectance times this
SITTING = {"spa": 330, "spielberg": 420, "silverstone": 380, "suzuka": 330, "interlagos": 420, "montreal": 330, "austin": 330, "monza": 340, "miami": 330}  # metres around the circuit in the near picture
PIXEL = {"spa": 1.75, "spielberg": 1.25, "silverstone": 1.25, "suzuka": 1.25, "interlagos": 1.25, "montreal": 1.25, "austin": 1.25, "monza": 1.25, "miami": 1.25}
YOUNG = 6  # metres that a forest has grown since the laser survey
NARROW = {"interlagos": 4, "suzuka": 6, "monza": 6}  # a forest roof under twice as many cells wide stays flat here, because it looks like a spike
OPEN = {"monza": 24}  # metres behind the barrier that stay free of the closed forest. in the park people stand there between the trees
# bare ground in the picture: over how many metres its tone runs, and how dark and bright it can be. the bowl of interlagos
# holds old asphalt with clear edges, and the car parks of both are pale.
BARE = {"interlagos": (1.2, 0.07, 0.2), "austin": (5, 0.13, 0.33), "miami": (3, 0.1, 0.36)}
FLIGHT = {"spa": (120, 55), "spielberg": (135, 55), "silverstone": (180, 90), "suzuka": (207, 40), "interlagos": (359, 36), "montreal": (246, 51), "austin": (116, 56), "monza": (99, 46), "miami": (159, 42)}  # bearing and height of the sun over the survey plane. a laser makes no shade
SUN = {"spa": (248, 27), "spielberg": (218, 48), "silverstone": (257, 39), "suzuka": (236, 43), "interlagos": (267, 38), "montreal": (271, 29), "austin": (233.5, 28), "monza": (230, 40), "miami": (267.1, 44.3)}  # the same for the sun of the game, from deck/light.js
THICK = {"montreal"}  # the survey saw these woods without leaves. trees between the tops close them again
KINDS = {name: k for k, name in enumerate(forest.sets["forest"]["kinds"])}
SMALL = {"austin": 0.006, "miami": 0.012}  # the least height of a free tree as a share of its distance. low bushes dot the open country of austin. at most places 0.012
GROVE = {name: k for k, name in enumerate(forest.sets["aurelia"]["kinds"])}  # the plants of a warm country, for austin
SMOOTH = {"suzuka"}  # here a map of the canopy gives the trees. it holds no roofs, and it does not part one crown from the next
STANDS_FOR = {"suzuka": {"birch": "maple", "larch": "spruce-wide"}}  # what grows there in place of a tree of the north
LAWN, STRAW = (0.91, 1.36, 0.27), (1.21, 1.03, 0.45)  # the hue of fresh and of dry grass in a photograph, at a brightness of one
# in march the grass of japan is still the straw of the winter, with some green at its roots, and the heat of the summer has
# dried the grass of texas. its hue in photographs of that month, greyer than the dry grass of a summer in europe.
DRY = {"suzuka": (1.16, 0.99, 0.6), "austin": (1.12, 1.03, 0.5)}
WINTER = {"suzuka"}  # here the ferns lie brown on the ground, the bushes on the banks stay green, and the asphalt between the straw is the bluest ground
BRIDGES = {"suzuka": (4897, 4969)}  # where the lap runs on a bridge above itself, in metres. the land goes on below it
LOW = {"austin": (1.2, 8)}  # how high the plants of a closed wood are, and how far apart. low scrub covers the country of austin. at most places (2.2, 4)
# whoever looks along a land with bushes sees their sides and not the grass between them. the colour of such scrub in reflectance.
SCRUB = {"austin": (0.04, 0.051, 0.02)}
INFRARED = {"spa": ("infrared.jpg", 0.12), "austin": ("infrared.tif", 0.05), "miami": ("infrared.tif", 0.05)}  # infrared and red of the same flight, and from which share on something is alive
FRESH = {"austin": (0.45, 0.998, 0.3)}  # which grass counts as dry, which as fresh, and how fresh the mown strip is. at most places (0.05, 0.7, 0.9)
BIRCHES = {"spa": [(1480, 2360, -1)], "spielberg": [], "silverstone": [], "suzuka": [], "interlagos": [], "montreal": [], "austin": [], "monza": [], "miami": []}  # white stems beside the road: from, to, side
# the slope left of kemmel, from the survey picture and from photographs. the service road runs at the foot of the trees,
# so many metres along the circuit and so many away from it. the shoulder below it is mown, and nobody mows the rest.
KEMMEL = [(1690, 22), (1725, 31), (1760, 35), (1800, 36), (1830, 37.5), (1870, 39), (1910, 40), (1945, 37.5), (2000, 37.5), (2060, 38.5),
          (2080, 36), (2110, 30), (2150, 27), (2180, 25), (2205, 22.5), (2235, 22), (2285, 25), (2325, 27), (2360, 28)]

# how far from the road the grass is mown all summer, in metres. an airfield is a lawn from one side to the other.
MOWN = {"silverstone": 320}

# the lanes of the pits as deck/circuits/paddock.js builds them: from, to, and how far the asphalt reaches from the middle of the road.
# a lane that leads in or out is six metres wide, with a taper over a third of its length. less than nothing is left of the road.
LANES = {
    "spa": [(-194, -92, "in"), (-92, 310, 32), (310, 362, "out"), (436, 644, "in"), (644, 1000, 25), (1000, 1240, "out")],
    "spielberg": [(-422, -176, "in"), (-176, 352, 26), (352, 430, "out")],
    "austin": [],
    "miami": [],
    "silverstone": [(0, 384, 34, 146.5), (2700, 2992, 21)],
    "suzuka": [(-237, -173, "in"), (-173, 396, 28.5), (396, 485, "out")],
    "interlagos": [],
    "montreal": [(-303, 62, -23.4)],  # on the left
    "monza": [(-95, 350, 25)],
}


def circuit(key):
    """the road as the game builds it: x, z, y, heading, bank, grade and both edges of its mesh."""
    code = """
      const { circuit } = await import(process.cwd() + "/tools/courses.js");
      const { sites, stand, stands } = await import(process.cwd() + "/deck/circuits/sites.js");
      const key = process.argv[1], track = circuit(key), edge = (side) => side.wall + 0.7;
      const own = await import(process.cwd() + "/deck/circuits/" + key + "/stands.js").catch(() => ({ stands: [] }));
      const road = track.points.map((p) => [p.x, p.z, p.y, p.h, p.bank, p.grade, edge(p.left), edge(p.right)]);
      console.log(JSON.stringify({ road, site: sites[key] ?? null, stands: (stands[key] ?? own.stands).map((s) => stand(track, s)), slabs: own.slabs ?? [] }));"""
    done = subprocess.run(["bun", "-e", code, key], cwd=survey.ROOT, check=True, capture_output=True, text=True)
    data = json.loads(done.stdout)
    return np.array(data["road"]), data["site"], data["stands"], data["slabs"]


def sample(raster, key, x, z, blur=0):
    values, east, north, step = raster
    f = survey.FRAMES[key]
    column = (x / f["scale"] + f["east"] - east) / step
    row = (north - f["north"] + z / f["scale"]) / step
    if blur:
        holes = np.isnan(values)
        weight = nd.gaussian_filter((~holes).astype(np.float32), blur)
        values = nd.gaussian_filter(np.where(holes, 0, values), blur) / np.maximum(weight, 1e-3)
        values[holes] = np.nan
    return nd.map_coordinates(values, [row, column], order=1, cval=np.nan, prefilter=False, output=np.float32)


def feather(fine, wide, cells):
    """the fine survey where it exists, with a soft change to the wide one at its border."""
    there = ~np.isnan(fine)
    share = np.clip(nd.distance_transform_edt(there) / cells, 0, 1)
    return np.where(there, np.nan_to_num(fine) * share + wide * (1 - share), wide).astype(np.float32)


@njit(cache=True)
def pave(road, x0, z0, size, cell):
    """the lowest road surface over every sample that the road mesh covers."""
    out = np.full((size, size), np.inf, np.float32)
    for x, z, y, h, bank, grade, left, right in road:
        cs, sn = np.cos(h), np.sin(h)
        reach = max(left, right) + 3
        for j in range(max(0, int((z - reach - z0) / cell)), min(size, int((z + reach - z0) / cell) + 2)):
            for i in range(max(0, int((x - reach - x0) / cell)), min(size, int((x + reach - x0) / cell) + 2)):
                dx, dz = x0 + i * cell - x, z0 + j * cell - z
                side, ahead = dx * cs + dz * sn, dx * sn - dz * cs
                if abs(ahead) < 1.6 and -left < side < right:
                    out[j, i] = min(out[j, i], y + bank * side + grade * ahead)
    return out


def settle(ground, road, x0, z0, bridge):
    """bring the ground to the edge of the road mesh, and below it underneath. below a bridge it keeps its own slope."""
    lid = pave(road[bridge], x0, z0, len(ground), CELL)
    bed = pave(np.delete(road, bridge, 0), x0, z0, len(ground), CELL)
    under = np.isfinite(bed)
    away, (row, column) = nd.distance_transform_edt(~under, return_indices=True)
    # keep the shape of the banks. only the step at the barrier fades out over a few metres.
    away *= CELL
    step = np.where(under, bed - ground, 0)[row, column]
    ground = ground + step * np.exp(-((away / 9) ** 2)) - 0.12 * np.exp(-((away / 3) ** 2))
    # a steep bank starts behind the first corner of the mesh, so that it does not cut through the barrier.
    ground = np.minimum(ground, np.where(under, bed, 0)[row, column] + 1.6 * np.maximum(away - 2.9, 0))
    ground = np.minimum(ground, lid - 0.5)
    # the banks beside a bridge, where nobody mows.
    bank = nd.binary_dilation(np.isfinite(lid), iterations=5) & (away < 14) & ~nd.binary_dilation(np.isfinite(lid) | under)
    away = nd.distance_transform_edt(~under & np.isinf(lid)) * CELL
    return np.where(under, bed - 0.4, ground).astype(np.float32), under, away, bank


def excavate(ground, site, stands, x0, z0, spa):
    """some ground was measured before the terraces were cut into the slope, and other stands are temporary."""
    def around(p):
        z, x = np.mgrid[: len(ground), : len(ground)] * CELL + np.array([z0 - p["z"], x0 - p["x"]])[:, None, None]
        return np.sin(p["h"]) * x - np.cos(p["h"]) * z, np.cos(p["h"]) * x + np.sin(p["h"]) * z

    if site:
        along, side = around(site)
        inside = (abs(along - site["mid"]) < site["length"] / 2 + 3) & (side < 6) & (side > -site["width"])
        cut = np.clip(along * 0.104 + 2.87, -2.3, 2.6) - 0.31 * side if spa else 1.57 - 0.27 * side
        ground = np.where(inside, np.minimum(ground, site["y"] + cut), ground)
    for p in stands:
        along, side = around(p)
        # under the rows, then a steep bank around them.
        beyond = np.hypot(np.maximum(abs(along) - p["length"] / 2 - 2, 0), np.maximum(np.maximum(side - 3, -side - p["depth"] - 1), 0))
        cut = p["y"] + p["first"] - 1.6 + p.get("rise", 0.3888) / 0.81 * np.clip(-side, 0, p["depth"]) + 1.2 * beyond
        ground = np.where(beyond < 25, np.minimum(ground, cut), ground)
    return ground


def bed(ground, slabs, x0, z0, below=0.45, rim=3.0):
    """an old road of concrete lies on the ground, and the ground stays under it and an arm beyond both edges. it is a list of rows
    across that road, and each row is a list of places: x, z and the height."""
    wide = np.zeros(ground.shape, bool)
    for rows in slabs:
        rows = np.array(rows)
        out = rows[:, -1, :2] - rows[:, 0, :2]
        out *= rim / np.linalg.norm(out, axis=1)[:, None]
        first, last = rows[:, 0].copy(), rows[:, -1].copy()
        first[:, :2] -= out
        last[:, :2] += out
        rows = np.concatenate([first[:, None], rows, last[:, None]], 1)
        low, high = ((f(rows[..., :2], (0, 1)) - [x0, z0]) / CELL for f in (np.min, np.max))
        at = tuple(slice(max(int(a) - 1, 0), int(b) + 2) for a, b in zip(low[::-1], high[::-1]))
        z, x = np.mgrid[at] * CELL + np.array([z0, x0])[:, None, None]
        # each quad between two rows is two triangles.
        n, m = rows.shape[:2]
        corner = np.arange(n * m).reshape(n, m)
        a, b, c, d = corner[:-1, :-1].ravel(), corner[:-1, 1:].ravel(), corner[1:, :-1].ravel(), corner[1:, 1:].ravel()
        flat = rows.reshape(-1, 3)
        for one, two, three in np.concatenate([np.stack([a, b, c], 1), np.stack([b, d, c], 1)]):
            p, q, r = flat[one], flat[two], flat[three]
            whole = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
            if abs(whole) < 1e-6:
                continue
            box = [(np.array([p, q, r])[:, k]) for k in (1, 0)]
            part = tuple(slice(max(int((v.min() - o) / CELL) - s.start, 0), int((v.max() - o) / CELL) + 2 - s.start) for v, o, s in zip(box, (z0, x0), at))
            u = ((x[part] - p[0]) * (r[1] - p[1]) - (z[part] - p[1]) * (r[0] - p[0])) / whole
            v = ((q[0] - p[0]) * (z[part] - p[1]) - (q[1] - p[1]) * (x[part] - p[0])) / whole
            inside = (u >= -0.01) & (v >= -0.01) & (u + v <= 1.01)
            level = p[2] + u * (q[2] - p[2]) + v * (r[2] - p[2]) - below
            here = ground[at][part]
            ground[at][part] = np.where(inside, np.minimum(here, level), here)
            wide[at][part] |= inside
    return ground, wide


def sink(ground, road, lanes, x0, z0):
    """in many places the survey is higher than the lanes of the pits. the ground stays under them, and a bank rises behind."""
    for first, last, reach, *level in lanes:
        n = np.arange(first // 2, last // 2 + 1)
        line = road[n % len(road)]
        low, high = ((f(line[:, :2], 0) - [x0, z0] + rim) / CELL for f, rim in ((np.min, -60), (np.max, 60)))
        at = tuple(slice(max(int(a), 0), int(b)) for a, b in zip(low[::-1], high[::-1]))
        z, x = np.mgrid[at] * CELL + np.array([z0, x0])[:, None, None]
        met = cKDTree(line[:, :2]).query(np.stack([x, z], -1))[1]
        px, pz, y, h, bank, grade, left, right = np.moveaxis(line[met], -1, 0)
        side, ahead = (x - px) * np.cos(h) + (z - pz) * np.sin(h), (x - px) * np.sin(h) - (z - pz) * np.cos(h)
        if reach not in ("in", "out") and reach < 0:
            side, bank, right, reach = -side, -bank, left, -reach
        foot, way = right - 0.36, (n[met] * 2 - first) / (last - first)
        edge = reach if reach not in ("in", "out") else foot + 6.1 * np.minimum(1, 3 * (way if reach == "in" else 1 - way))
        past = np.where((met == 0) | (met == len(n) - 1), np.maximum(np.abs(ahead) - 1, 0), 0)
        beyond = np.hypot(np.maximum(side - edge, 0), past)
        lane = y + bank * foot + grade * np.clip(ahead, -1, 1) - 0.07
        if level:
            lane = np.full_like(lane, level[0])
        ground[at] = np.where((side > foot - 1) & (beyond < 25), np.minimum(ground[at], lane - 0.4 + 0.7 * beyond), ground[at])
    return ground


def woods(canopy, cell, inset, low=2.2, apart=4):
    """the closed forest without its edge, the whole of it, and the height of its crowns."""
    tall = canopy > low
    ring = nd.generate_binary_structure(2, 2)
    dense = nd.binary_closing(tall, ring, iterations=max(1, round(apart / cell)))
    dense = nd.binary_opening(dense, ring, iterations=max(1, round(5 / cell)))
    label, count = nd.label(dense)
    size = nd.sum_labels(dense, label, np.arange(count + 1)) * cell * cell
    dense &= size[label] > 900
    weight = nd.gaussian_filter(tall.astype(np.float32), 7 / cell)
    crowns = nd.gaussian_filter(np.where(tall, canopy, 0), 7 / cell) / np.maximum(weight, 0.05)
    return dense & (nd.distance_transform_edt(dense) * cell > inset), dense, crowns


@njit(parallel=True, cache=True)
def look(eyes, near, far, x, z, x0, z0):
    """how much the surface may move at every sample before somebody on the lap sees it.

    on a skyline that is one pixel at its distance, in sight below it three pixels. behind
    a hill or a forest it is half of the way up to the line of sight that passes over it."""
    parts, ways = 12, 2880
    size, wide = len(near), len(far)
    loose, broad = np.full((parts, size, size), 1e3, np.float32), np.full((parts, wide, wide), 1e3, np.float32)
    seen, far_seen = np.zeros((parts, size, size), np.bool_), np.zeros((parts, wide, wide), np.bool_)
    for part in prange(parts):
        for n in range(part, len(eyes), parts):
            ex, ez, ey = eyes[n, 0], eyes[n, 1], eyes[n, 2]
            for way in range(ways):
                a = (way + n * 0.618) * 2 * np.pi / ways
                dx, dz, r, top = np.sin(a), -np.cos(a), 3.0, -9.0
                crest = (False, 0, 0, 0.0)
                while r < 40000:
                    px, pz = ex + dx * r, ez + dz * r
                    i, j = int((px - x) / CELL + 0.5), int((pz - z) / CELL + 0.5)
                    fine = 0 <= i < size and 0 <= j < size
                    if fine:
                        h = near[j, i]
                    else:
                        i, j = int((px - x0) / (STEP * CELL / 2) + 0.5), int((pz - z0) / (STEP * CELL / 2) + 0.5)
                        if not (0 <= i < wide and 0 <= j < wide):
                            break
                        h = far[j, i]
                    over = top * r + ey - h
                    out = loose[part] if fine else broad[part]
                    out[j, i] = min(out[j, i], max(0.003 * r, over / 2))
                    if over <= 0:
                        crest = (fine, j, i, r)
                        if fine:
                            seen[part, j, i] = True
                        else:
                            far_seen[part, j, i] = True
                    elif crest[3] > 0 and over > 0.004 * r:
                        # the last sample in sight before a hidden stretch stands on the skyline.
                        out = loose[part] if crest[0] else broad[part]
                        out[crest[1], crest[2]] = min(out[crest[1], crest[2]], 0.001 * crest[3])
                        crest = (False, 0, 0, 0.0)
                    top = max(top, (h - ey) / r)
                    r += max(1.5, r * 0.006)
    for part in range(1, parts):
        loose[0], broad[0] = np.minimum(loose[0], loose[part]), np.minimum(broad[0], broad[part])
        seen[0], far_seen[0] = seen[0] | seen[part], far_seen[0] | far_seen[part]
    return loose[0], broad[0], seen[0], far_seen[0]


# the mesh halves right triangles at the middle of their longest side. a corner is kept when
# the surface would move too much without it, and it keeps the corners that it stands on.
@njit(cache=True)
def pick(near, near_slack, far, far_slack, rim, mixed, offset, size):
    window, half = len(near) - 1, STEP // 2
    keep, keep_far = np.zeros(near.shape, np.bool_), np.zeros(far.shape, np.bool_)

    def inside(x, z):
        return offset <= x <= offset + window and offset <= z <= offset + window

    def height(x, z):
        return near[z - offset, x - offset] if inside(x, z) else far[z // half, x // half]

    def kept(x, z):
        return keep[z - offset, x - offset] if inside(x, z) else keep_far[z // half, x // half]

    def hold(x, z):
        if inside(x, z):
            keep[z - offset, x - offset] = True
        else:
            keep_far[z // half, x // half] = True

    def wrong(x, z, dx, dz):
        # the edge of a forest roof hides behind trees, so it does without the smallest triangles.
        if abs(dx) + abs(dz) < 5 and inside(x, z) and rim[z - offset, x - offset]:
            return False
        error = abs(height(x, z) - (height(x - dx, z - dz) + height(x + dx, z + dz)) / 2)
        return error > (near_slack[z - offset, x - offset] if inside(x, z) else far_slack[z // half, x // half])

    c = 2
    while c <= size:
        fine, h = c < STEP, c // 2
        first, last = (offset // c + 64 // c, (offset + window) // c - 64 // c) if fine else (0, size // c)
        for j in range(first, last + 1):
            for i in range(first, last + 1):
                x, z = i * c, j * c
                if i < last and wrong(x + h, z, h, 0):
                    hold(x + h, z)
                if j < last and wrong(x, z + h, 0, h):
                    hold(x, z + h)
        first, last = (offset // c, (offset + window) // c) if fine else (0, size // c)
        for j in range(first, last):
            for i in range(first, last):
                x, z = i * c + h, j * c + h
                slant = -h if (i + j) % 2 else h
                rests = kept(x, z) or kept(x - h, z) or kept(x + h, z) or kept(x, z - h) or kept(x, z + h)
                edge = c == 8 and mixed[(z - offset) // 8, (x - offset) // 8]
                if rests or edge or wrong(x, z, h, slant):
                    hold(x, z)
                    if c < size:
                        # the two corners off the diagonal.
                        hold(x + h, z - slant)
                        hold(x - h, z + slant)
        c *= 2
    return keep, keep_far


@njit(cache=True)
def grain(x, z, size):
    """the height step in metres: a sixteenth around the circuit, and coarser with the distance."""
    return max(1, max(abs(x - size // 2), abs(z - size // 2)) >> 8) / 16


@njit(cache=True)
def walk(near, near_kind, far, far_kind, keep, keep_far, offset, size):
    """the mesh as the game reads it: one bit per triangle, then a height and a kind for each new corner."""
    window, half = len(near) - 1, STEP // 2
    index, index_far = np.full(near.shape, -1, np.int32), np.full(far.shape, -1, np.int32)
    room = int(keep.sum() + keep_far.sum()) + 16
    bits, steps, levels = np.zeros(4 * room, np.uint8), np.zeros(room, np.int32), np.zeros(room, np.uint8)
    kinds, spots = np.zeros(room, np.uint8), np.zeros((room, 3), np.float64)
    corners, tree = np.zeros((4 * room, 3), np.int32), np.zeros(8 * room, np.bool_)
    count = [0, 0, 0, 0]

    def place(x, z):
        return offset <= x <= offset + window and offset <= z <= offset + window

    def corner(x, z, guess, level):
        close = place(x, z)
        k = index[z - offset, x - offset] if close else index_far[z // half, x // half]
        if k >= 0:
            return k
        h, kind = (near[z - offset, x - offset], near_kind[z - offset, x - offset]) if close else (far[z // half, x // half], far_kind[z // half, x // half])
        k = count[0]
        count[0] += 1
        if close:
            index[z - offset, x - offset] = k
        else:
            index_far[z // half, x // half] = k
        step = grain(x, z, size)
        steps[k] = int(np.round((h - guess) / step))
        levels[k], kinds[k] = level, kind
        spots[k, 0], spots[k, 1], spots[k, 2] = x, guess + steps[k] * step, z
        return k

    a, b, c, d = corner(0, 0, 0.0, 0), corner(size, 0, 0.0, 0), corner(0, size, 0.0, 0), corner(size, size, 0.0, 0)
    # the two ends of the longest side, then the corner at the right angle.
    stack = [(d, a, b, 1), (a, d, c, 1)]
    while stack:
        a, b, c, level = stack.pop()
        x, z = (spots[a, 0] + spots[b, 0]) / 2, (spots[a, 2] + spots[b, 2]) / 2
        split = False
        if x == int(x) and z == int(z):
            xi, zi = int(x), int(z)
            if place(xi, zi):
                split = keep[zi - offset, xi - offset]
            elif xi % half == 0 and zi % half == 0:
                split = keep_far[zi // half, xi // half]
            bits[count[1]] = split
            count[1] += 1
        tree[count[3]] = split
        count[3] += 1
        if split:
            m = corner(xi, zi, (spots[a, 1] + spots[b, 1]) / 2, level)
            stack.append((b, c, m, level + 1))
            stack.append((c, a, m, level + 1))
        else:
            corners[count[2], 0], corners[count[2], 1], corners[count[2], 2] = a, b, c
            count[2] += 1
    v, n, f, nodes = count
    return bits[:n], steps[:v], levels[:v], kinds[:v], spots[:v], corners[:f], tree[:nodes]


@njit(cache=True)
def cut(tree, most):
    """the largest branches with no more triangles than that. each is one run of the index."""
    total, stack = np.ones(len(tree), np.int64), [0]
    for k in range(len(tree) - 1, -1, -1):
        if tree[k]:
            total[k] = stack.pop() + stack.pop()
        stack.append(total[k])
    runs, k = [], 0
    while k < len(tree):
        if total[k] <= most:
            runs.append(total[k])
            k += 2 * total[k] - 1
        else:
            k += 1
    return np.array(runs)


@njit(cache=True)
def cover(spots, corners, block, offset, near, far):
    """which block covers each sample. the whole surface is a height field, so there is one."""
    half = STEP // 2
    for t in range(len(corners)):
        a, b, c = corners[t]
        xs, zs = np.array([spots[a, 0], spots[b, 0], spots[c, 0]]), np.array([spots[a, 2], spots[b, 2], spots[c, 2]])
        for layer, step, shift in ((near, 1, offset), (far, half, 0)):
            lo, hi = np.ceil((xs.min() - shift) / step), np.floor((xs.max() - shift) / step)
            top, low = np.ceil((zs.min() - shift) / step), np.floor((zs.max() - shift) / step)
            for j in range(max(0, int(top)), min(len(layer) - 1, int(low)) + 1):
                for i in range(max(0, int(lo)), min(len(layer) - 1, int(hi)) + 1):
                    x, z = i * step + shift, j * step + shift
                    p = (xs[1] - xs[0]) * (z - zs[0]) - (zs[1] - zs[0]) * (x - xs[0])
                    q = (xs[2] - xs[1]) * (z - zs[1]) - (zs[2] - zs[1]) * (x - xs[1])
                    r = (xs[0] - xs[2]) * (z - zs[2]) - (zs[0] - zs[2]) * (x - xs[2])
                    if (p >= 0 and q >= 0 and r >= 0) or (p <= 0 and q <= 0 and r <= 0):
                        layer[j, i] = block[t]


@njit(parallel=True, cache=True)
def views(eyes, station, stations, near, far, near_block, far_block, blocks, x, z, x0, z0):
    """the blocks that can be in sight from each stretch of the road."""
    out = np.zeros((stations, blocks), np.uint8)
    for s in prange(stations):
        for n in range(len(eyes)):
            if station[n] != s:
                continue
            ex, ez, ey = eyes[n, 0], eyes[n, 1], eyes[n, 2]
            for way in range(1440):
                a = (way + n * 0.618) * 2 * np.pi / 1440
                dx, dz, r, top = np.sin(a), -np.cos(a), 1.0, -9.0
                while r < 40000:
                    px, pz = ex + dx * r, ez + dz * r
                    i, j = int((px - x) / CELL + 0.5), int((pz - z) / CELL + 0.5)
                    if 0 <= i < len(near) and 0 <= j < len(near):
                        h, b = near[j, i], near_block[j, i]
                    else:
                        i, j = int((px - x0) / (STEP * CELL / 2) + 0.5), int((pz - z0) / (STEP * CELL / 2) + 0.5)
                        if not (0 <= i < len(far) and 0 <= j < len(far)):
                            break
                        h, b = far[j, i], far_block[j, i]
                    # half a metre and a few pixels more than the line of sight, for heights that the mesh rounds.
                    if b >= 0 and top * r + ey - h < 0.5 + 0.003 * r:
                        out[s, b] = 1
                    top = max(top, (h - ey) / r)
                    r += max(1.5, r * 0.006)
    return out


def shaded(surface, sun, first=0, reach=60):
    """up to which height the air is in the shade of what stands at least so many metres away."""
    bearing, height = np.radians(sun)
    shade = surface - first * 100
    for r in np.arange(max(first, CELL), reach, CELL):
        shade = np.maximum(shade, nd.shift(surface, (np.cos(bearing) * r / CELL, -np.sin(bearing) * r / CELL), order=0, mode="nearest") - r * np.tan(height))
    return shade


@njit(parallel=True, cache=True)
def regard(eyes, station, stations, trees, near, forest, x, z):
    """from how near each tree is seen on each stretch of the road above what stands in front of it: the land, and the
    tops of the forest from afar."""
    ways, steps = 2880, 700
    nearest, ranges, r = np.full((stations, len(trees)), 1e9, np.float32), np.zeros(steps), 3.0
    for k in range(steps):
        ranges[k] = r
        r += max(1.5, r * 0.006)
    for s in prange(stations):
        tops = np.zeros((ways, steps), np.float32)
        for n in range(len(eyes)):
            if station[n] != s:
                continue
            ex, ez, ey = eyes[n, 0], eyes[n, 1], eyes[n, 2]
            for way in range(ways):
                a = way * 2 * np.pi / ways
                dx, dz, top = np.sin(a), -np.cos(a), -9.0
                for k in range(steps):
                    i, j = int((ex + dx * ranges[k] - x) / CELL + 0.5), int((ez + dz * ranges[k] - z) / CELL + 0.5)
                    tops[way, k] = top
                    if 0 <= i < len(near) and 0 <= j < len(near):
                        top = max(top, ((forest if ranges[k] > 90 else near)[j, i] - ey) / ranges[k])
            for t in range(len(trees)):
                dx, dz = trees[t, 0] - ex, trees[t, 2] - ez
                r = np.hypot(dx, dz)
                if 3 < r < min(3000, nearest[s, t]):
                    way = int(np.arctan2(dx, -dz) / (2 * np.pi) * ways + ways + 0.5) % ways
                    line = tops[way, max(0, np.searchsorted(ranges, r - 3) - 1)] * r + ey
                    if trees[t, 1] + trees[t, 3] * 0.92 > line:
                        nearest[s, t] = r
    return nearest


class Photograph:
    """a survey picture, read at places of the game with the average colour of what lies between them."""

    def __init__(self, file, key):
        self.f = survey.FRAMES[key]
        with rasterio.open(file) as source:
            self.crs, self.grid, level = source.crs, source.transform, source.read().astype(np.float32)
        self.levels = [level]
        while min(level.shape[1:]) > 64:
            level = level[:, : level.shape[1] // 2 * 2, : level.shape[2] // 2 * 2]
            level = (level[:, ::2, ::2] + level[:, 1::2, ::2] + level[:, ::2, 1::2] + level[:, 1::2, 1::2]) / 4
            self.levels.append(level)

    def at(self, x, z, pace):
        """pace is the distance between the samples in metres, one number or one for each row."""
        east, north = self.f["east"] + x / self.f["scale"], self.f["north"] - z / self.f["scale"]
        metres = self.grid.a
        if self.crs and self.crs.to_epsg() != self.f["crs"]:
            # the change of map is smooth, so a lattice of exact points is enough.
            rows, columns = (np.unique(np.r_[np.arange(0, n, 16), n - 1]) for n in x.shape)
            mesh = np.ix_(rows, columns)
            exact = Transformer.from_crs(self.f["crs"], self.crs, always_xy=True).transform(east[mesh], north[mesh])
            at = np.meshgrid(*(np.interp(np.arange(n), k, np.arange(len(k))) for n, k in zip(x.shape, (rows, columns))), indexing="ij")
            east, north = (nd.map_coordinates(np.asarray(v), at, order=1) for v in exact)
            metres *= 111000 * 0.7 if self.crs.is_geographic else 0.68
        column, row = (east - self.grid.c) / self.grid.a - 0.5, (north - self.grid.f) / self.grid.e - 0.5
        height, width = self.levels[0].shape[1:]
        inside = (row > 0) & (column > 0) & (row < height - 1) & (column < width - 1)
        level = np.broadcast_to(np.clip(np.round(np.log2(np.maximum(pace / metres, 1))), 0, len(self.levels) - 1).astype(int), x.shape)
        out = np.zeros((*x.shape, len(self.levels[0])), np.float32)
        for n in np.unique(level):
            use, by = level == n, 2.0**n
            for k, band in enumerate(self.levels[n]):
                out[use, k] = nd.map_coordinates(band, [(row[use] + 0.5) / by - 0.5, (column[use] + 0.5) / by - 0.5], order=1, mode="nearest")
        return out, inside


def linear(c):
    c = c / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def blurred(colour, use, size):
    """the average colour of the good samples around each one, and how many there are."""
    weight = nd.gaussian_filter(use.astype(np.float32), size)
    total = np.stack([nd.gaussian_filter(np.where(use, band, 0), size) for band in np.moveaxis(colour, -1, 0)], -1)
    return total / np.maximum(weight, 1e-5)[..., None], weight


def heal(colour, good):
    """fill what stood on the ground with the ground around it."""
    out, left = np.where(good[..., None], colour, 0), good.astype(np.float32)
    for size in (1, 2, 4, 8, 16, 32, 64, 128):
        around, weight = blurred(colour, good, size)
        use = np.clip(weight * 6, 0, 1) * (1 - left)
        out += around * use[..., None]
        left += use
    # what lies farther from every known place than that has the mean colour of the picture.
    return np.where(left[..., None] > 1e-3, out / np.maximum(left, 1e-3)[..., None], colour[good].mean(0))


def lively(reflectance, leaf, fresh):
    """a camera shows leaves warmer than the narrow bands of the satellite do. all lawns of a photograph share one hue, and so does all dry grass."""
    hue = np.array(STRAW) + (np.array(LAWN) - STRAW) * fresh[..., None]
    return reflectance + 0.75 * leaf[..., None] * ((reflectance @ [0.21, 0.72, 0.07])[..., None] * hue - reflectance)


def withered(ground, hue):
    """grass before its first weeks of growth. forests are darker than grass, and they stay as they are."""
    light = ground @ [0.21, 0.72, 0.07]
    share = np.interp(ground[..., 1] / np.maximum(ground[..., 0], 1e-4), (0.95, 1.2), (0, 0.8)) * np.interp(light, (0.03, 0.055), (0, 1))
    return ground + share[..., None] * (1.12 * light[..., None] * np.array(hue) - ground)


def brushed(ground, cover, hue):
    """a land with bushes as somebody sees it who does not stand above it. some light and dark of the picture stays."""
    light = ground @ [0.21, 0.72, 0.07]
    tone = np.array(hue) * np.clip(light / 0.08, 0.6, 1.4)[..., None] ** 0.5
    return ground + (1 - (1 - np.clip(cover, 0, 1)) ** 3)[..., None] * (tone - ground)


def store(file, reflectance, quality):
    c = reflectance * GAIN
    c = np.where(c <= 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
    Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).save(file, quality=quality, method=6)
    print(" ", file.name, c.shape[1], "x", c.shape[0], file.stat().st_size, flush=True)


class Land:
    def __init__(self, key):
        self.key, spa = key, key == "spa"
        self.photo = Photograph(survey.CACHE / key / ("summer.jpg" if spa else "summer.tif"), key)
        if key in INFRARED:
            self.infrared = Photograph(survey.CACHE / key / INFRARED[key][0], key)
        if spa:
            self.spring = Photograph(survey.CACHE / key / "spring.jpg", key)
        self.dark = np.percentile(linear(self.photo.levels[0].reshape(3, -1)[:, ::7]), 0.1, axis=1) * 0.9
        self.sky = Photograph(survey.CACHE / key / "satellite.tif", key)
        self.road, site, stands, slabs = circuit(key)
        self.size = 1 << REACH[key]
        self.low, self.high = self.road[:, :2].min(0), self.road[:, :2].max(0)
        self.middle = (self.low + self.high) / 2
        pace = STEP * CELL
        self.x, self.z = np.round(self.middle / pace) * pace - NEAR * CELL / 2
        # the coarse samples lie on the same lattice as the fine ones.
        self.offset = (self.size - NEAR) // 2 // STEP * STEP
        self.x0, self.z0 = self.x - self.offset * CELL, self.z - self.offset * CELL

        wide = {name: survey.grid(key, "wide-" + name) for name in ("ground", "tops")}
        z, x = np.mgrid[: NEAR + 1, : NEAR + 1].astype(np.float32) * CELL
        x, z = x + self.x, z + self.z
        ground = feather(sample(survey.grid(key, "ground"), key, x, z, 0.7), sample(wide["ground"], key, x, z), 30)
        tops = feather(sample(survey.grid(key, "tops"), key, x, z, 0.6), sample(wide["tops"], key, x, z), 30)
        self.above = np.clip(tops - ground, 0, 48)
        dz, dx = np.gradient(nd.gaussian_filter(ground, 1), CELL)
        bearing, height = np.radians(FLIGHT[key])
        facing = np.sin(height) - np.cos(height) * (dx * np.sin(bearing) - dz * np.cos(bearing))
        if key in SCRUB:
            self.brush = nd.gaussian_filter((self.above > 0.9).astype(np.float32), 9 / CELL)
        self.lit = (nd.maximum_filter(shaded(self.above, FLIGHT[key]), 3) < 1.6) & (facing > 0.5)
        self.tones()
        alive, _ = self.life(x, z)
        self.canopy = np.where(nd.uniform_filter(alive.astype(np.float32), 3) > 0.4, self.above, 0)
        bridge = slice(*(v // 2 for v in BRIDGES.get(key, (0, 0))))
        ground, self.under, self.away, self.bank = settle(ground, self.road, self.x, self.z, bridge)
        self.young = self.grown(x, z, alive)
        self.canopy = np.maximum(self.canopy, self.young * YOUNG)
        ground = excavate(ground, site, stands, self.x, self.z, spa).astype(np.float32)
        if key == "miami":
            # flat land lies so close below the wide asphalt that large triangles of it came through. at the edge only a place
            # with higher ground behind the barrier goes deeper, because elsewhere it would leave a gap there.
            within = nd.binary_closing(self.under, iterations=6)
            deeper = np.where(nd.binary_erosion(within), 0.35, np.clip(2 * (nd.maximum_filter(ground, 5) - ground) - 0.6, 0, 1))
            ground = np.where(within, ground - deeper, ground).astype(np.float32)
        if key in THICK:
            self.fell(stands, x, z)
        if slabs:
            ground, old = bed(ground, slabs, self.x, self.z)
            self.canopy[old] = 0
        ground = sink(ground, self.road, LANES[key], self.x, self.z)
        self.canopy[self.away < 2.5] = 0
        # inside a forest the surface is a roof below the tops. it starts so far behind the edge that the first rows of
        # trees stand free, because its side is made of large triangles.
        roof, self.dense, crowns = woods(self.canopy, CELL, 14, *LOW.get(key, ()))
        self.wood = roof & (self.away > OPEN.get(key, 9))
        if key in NARROW:
            self.wood = nd.binary_opening(self.wood, iterations=NARROW[key])
        if key in THICK:
            # a grove in a park is too small for a roof, it would stand as a dark block between its trees.
            core = nd.distance_transform_edt(self.wood) * CELL > 26
            self.wood &= nd.distance_transform_edt(~core) * CELL <= 26
        # metres from the edge of the forest, less than nothing outside of it.
        self.inside = (nd.distance_transform_edt(self.dense) - nd.distance_transform_edt(~self.dense)).astype(np.float32) * CELL
        self.ground, self.near = ground, (ground + np.where(self.wood, crowns * 0.72, 0)).astype(np.float32)
        self.near_kind = np.where(self.under, 2, self.wood).astype(np.uint8)

        z, x = np.mgrid[: self.size // STEP * 2 + 1, : self.size // STEP * 2 + 1].astype(np.float32) * pace / 2
        x, z = x + self.x0, z + self.z0
        far, high = (sample(wide[name], key, x, z) for name in ("ground", "tops"))
        beyond = np.isnan(far)
        row, column = nd.distance_transform_edt(beyond, return_distances=False, return_indices=True)
        # the earth falls away by forty metres before the last ridge.
        drop = ((x - self.middle[0]) ** 2 + (z - self.middle[1]) ** 2) * 0.87 / 2 / 6371000
        forest, _, crowns = woods(np.nan_to_num(np.clip(high - far, 0, 45)), pace / 2, 0, *LOW.get(key, ()))
        self.far = (far[row, column] - drop + nd.gaussian_filter(np.where(forest, crowns * 0.9, 0), 1)).astype(np.float32)
        self.far_kind = np.where(beyond, 3, forest).astype(np.uint8)

    def fell(self, stands, x, z):
        """no tree stands where a stand is built for the race, and none behind its last row."""
        for p in stands:
            along, side = np.sin(p["h"]) * (x - p["x"]) - np.cos(p["h"]) * (z - p["z"]), np.cos(p["h"]) * (x - p["x"]) + np.sin(p["h"]) * (z - p["z"])
            self.canopy[(np.abs(along) < p["length"] / 2 + 4) & (side < 8) & (side > -p["depth"] - 6)] = 0

    def grown(self, x, z, alive):
        """ground that is dark and alive under the open sky is a forest that is younger than the laser survey."""
        if self.key in ("austin", "miami"):
            return np.zeros(x.shape, bool)  # tools/austin/country.py found these bushes one by one
        seen, _, inside = self.seen_by_plane(x, z, CELL)
        dark = nd.gaussian_filter(seen.mean(-1), 1.5) < 0.8 * self.gloom
        free = shaded(np.where(self.above > 5, self.above, 0), FLIGHT[self.key]) < 2
        close = ~np.isnan(sample(survey.grid(self.key, "tops"), self.key, x, z)) & (self.key != "interlagos")
        young = nd.binary_opening(dark & alive & free & close & inside & (self.away > 6), iterations=2)
        label, _ = nd.label(nd.binary_closing(young, iterations=3))
        return (np.bincount(label.ravel()) * CELL * CELL > 600)[label] & (label > 0) & (self.above < 2.5)

    def life(self, x, z):
        """what is alive at places of the game, and above zero has leaves and not needles."""
        red, infrared = np.moveaxis(self.sky.at(x, z, 1.0)[0][..., [0, 3]], -1, 0) / 10000
        if self.key == "spa":
            # leaves shine in the infrared in summer, and they are not there yet in april.
            infrared, red = np.moveaxis(linear(self.infrared.at(x, z, 1.5)[0])[..., :2], -1, 0)
            r, g = np.moveaxis(linear(self.spring.at(x, z, 1.5)[0])[..., :2], -1, 0)
            leafy = (infrared - 0.31) / 0.1 + ((r - g) / (r + g) + 0.23) / 0.08
            return infrared - red > 0.2 * (infrared + red), leafy
        if self.key == "miami":
            return np.ones(x.shape, bool), np.ones(x.shape, np.float32)  # tools/miami/country.py has asked that already
        if self.key == "austin":
            # the grass of august is dry, and the trees are not. hardly one of them has needles.
            near, inside = self.infrared.at(x, z, 1.5)
            infrared, red = (np.where(inside, seen, sky) for seen, sky in zip(np.moveaxis(linear(near), -1, 0), (infrared, red)))
            return infrared - red > 0.25 * (infrared + red), np.ones(x.shape, np.float32)
        if self.key in ("silverstone", "montreal", "monza"):
            # hardly a needle tree grows there. the island of montreal has maples, poplars and willows, the park of monza oaks and hornbeams.
            return infrared - red > 0.2 * (infrared + red), np.ones(x.shape, np.float32)
        if self.key == "interlagos":
            # the laser survey of the city names its plants, so the crowns in the file hold no roofs. no needle tree grows there.
            return np.ones(x.shape, bool), np.ones(x.shape, np.float32)
        light = np.maximum(linear(self.photo.at(x, z, 1.5)[0]) - self.dark, 0.001).mean(-1)
        return infrared - red > 0.4 * (infrared + red), (np.log(light) + 3.2) / 0.4 + (infrared - 0.225) / 0.03

    def eyes(self, pace=10, up=3.2):
        """where a camera can be on the lap, and the stretch of road under it."""
        out, station = [], []
        for n in range(0, len(self.road), pace // 2):
            x, z, y, h, bank, _, left, right = self.road[n]
            for side in (-min(left - 3, 7), 0, min(right - 3, 7)):
                out.append((x + np.cos(h) * side, z + np.sin(h) * side, y + bank * side + up))
                station.append(n * 2 // STATION)
        return np.array(out), np.array(station)

    def mesh(self):
        eyes, station = self.eyes()
        near_slack, far_slack, self.seen, self.far_seen = look(eyes, self.near, self.far, self.x, self.z, self.x0, self.z0)
        near_slack = np.maximum(nd.minimum_filter(near_slack, 3), 0.2)
        near_slack[self.wood] = np.maximum(near_slack[self.wood], 2.5)
        near_slack[self.under] = 9
        rim = nd.binary_dilation(self.wood, iterations=3) & ~nd.binary_erosion(self.wood, iterations=3)
        cells = self.under[:-1, :-1].reshape(NEAR // 8, 8, NEAR // 8, 8).mean((1, 3))
        keep = pick(self.near, near_slack, self.far, far_slack, rim, (cells > 0) & (cells < 1), self.offset, self.size)
        bits, steps, levels, kinds, spots, corners, tree = walk(self.near, self.near_kind, self.far, self.far_kind, *keep, self.offset, self.size)
        runs = cut(tree, BLOCK)
        drawn = ~((kinds[corners] == 2).all(1) | (kinds[corners] == 3).any(1))
        close, far = np.full(self.near.shape, -1, np.int32), np.full(self.far.shape, -1, np.int32)
        cover(spots, corners, np.where(drawn, np.repeat(np.arange(len(runs)), runs), -1), self.offset, close, far)
        stations = (len(self.road) * 2 + STATION - 1) // STATION
        view = views(eyes, station, stations, self.near, self.far, close, far, len(runs), self.x, self.z, self.x0, self.z0)
        view = view | np.roll(view, 1, 0) | np.roll(view, -1, 0)
        print("  corners", len(spots), "triangles", drawn.sum(), "blocks", len(runs), "in view", (view @ np.bincount(np.repeat(np.arange(len(runs)), runs), drawn)).mean().round(), flush=True)

        # small numbers of one kind next to each other pack best, so heights go level by level.
        order = np.argsort(levels, kind="stable")
        steps = np.where(steps < 0, -2 * steps - 1, 2 * steps)[order]
        parts = {
            "splits": np.packbits(bits, bitorder="little"),
            "kinds": kinds,
            "low": (steps & 255).astype(np.uint8),
            "high": (steps >> 8).astype(np.uint8),
            "views": np.packbits(view, axis=1, bitorder="little"),
        }
        head = {"x": self.x0, "z": self.z0, "cell": CELL, "size": self.size, "station": STATION, "levels": np.bincount(levels).tolist(), "runs": runs.tolist()}
        return head, parts

    def trees(self):
        """every crown of the one metre survey that the lap can see: x, foot, z, height and kind."""
        z, x = np.mgrid[: NEAR * CELL, : NEAR * CELL].astype(np.float32)
        x, z = x + self.x, z + self.z
        ground, tops = (sample(survey.grid(self.key, name), self.key, x, z, blur) for name, blur in (("ground", 0.7), ("tops", 0)))
        height = np.nan_to_num(np.clip(tops - ground, 0, 48))
        soft, top = nd.gaussian_filter(height, 0.8), np.zeros(height.shape, bool)
        for low, high, reach in ((2.5, 18, 2), (18, 60, 2.6)):
            far = np.mgrid[-3:4, -3:4]
            most = nd.maximum_filter(soft, footprint=(far**2).sum(0) <= reach * reach + 0.1)
            top |= (soft == most) & (soft > low) & (soft <= high)
        # a roof is smooth and grey, a crown is rough and alive.
        rough = np.sqrt(np.maximum(nd.uniform_filter((height - nd.uniform_filter(height, 3)) ** 2, 5), 0))
        alive, leafy = self.life(x, z)
        away = nd.zoom(self.away[:-1, :-1], CELL, order=1, grid_mode=True, mode="nearest")
        crown = top if self.key in SMOOTH else top & (rough > 0.4)
        j, i = np.nonzero(crown & alive & (away > 3))
        foot = nd.map_coordinates(self.ground, [j / CELL, i / CELL], order=1)
        kind = nd.gaussian_filter(leafy, 1.5)[j, i] > 0
        trees = np.stack([x[j, i], foot, z[j, i], soft[j, i], kind], 1).astype(np.float64)
        # a young forest is a close and even one. the survey has no crowns for it.
        random = np.random.default_rng(6)
        if self.key in THICK:
            trees = np.concatenate([trees, self.between(trees, np.where(alive & (away > 3), height, 0), leafy, random)])
            trees = trees[self.at(self.canopy, trees[:, 0], trees[:, 2]) > 0.5]
        row, column = (np.mgrid[: NEAR * CELL : 3, : NEAR * CELL : 3] + random.uniform(-1, 1, (2, NEAR * CELL // 3 + 1, NEAR * CELL // 3 + 1))).reshape(2, -1).clip(0, NEAR * CELL - 1)
        there = self.young[(row / CELL).astype(int), (column / CELL).astype(int)]
        row, column = row[there], column[there]
        foot = nd.map_coordinates(self.ground, [row / CELL, column / CELL], order=1)
        kind = nd.map_coordinates(leafy, [row, column], order=0) > 0
        trees = np.concatenate([trees, np.stack([column + self.x, foot, row + self.z, YOUNG * random.uniform(0.8, 1.4, len(row)), kind], 1)])
        print("  young", len(row), flush=True)
        if self.key in SMOOTH:
            trees = np.concatenate([trees, self.between(trees, np.where(alive & (away > 3), height, 0), leafy, random)])
        print("  leafy", kind.mean().round(2), flush=True)
        wild = [self.thicket(random)] if self.key in WINTER else []
        trees = np.concatenate([trees, self.hidden(trees, leafy, random), self.undergrowth(random), *wild])
        inside = self.at(self.inside, trees[:, 0], trees[:, 2])
        tops = self.ground + np.where(self.inside > 5, nd.gaussian_filter(self.canopy, 1) * 0.85, 0)
        eyes, station = self.eyes()
        looks = regard(eyes, station, station.max() + 1, trees, self.near, np.maximum(self.near, tops).astype(np.float32), self.x, self.z)
        near = looks.min(0)
        # from far away the roof of the forest is enough, first for the trees behind its edge.
        seen = near * np.where(inside < 10, SMALL.get(self.key, 0.012), 0.028) < trees[:, 3]
        trees, near, looks, inside = trees[seen], near[seen], looks[:, seen], inside[seen]
        away, met = cKDTree(self.road[:, :2]).query(trees[:, [0, 2]])
        trees[:, 4] = self.species(trees, near, met, random)
        # below this share of its height a tree stands in the shade of its neighbours.
        shade = shaded(self.ground + self.canopy * 0.85, SUN[self.key], 6, 240)
        lit = (self.at(shade, trees[:, 0], trees[:, 2]) - trees[:, 1]) / trees[:, 3]
        trees = np.concatenate([trees, np.clip(lit, 0, 1.2)[:, None] * 200], 1)
        # flora.js draws them in blocks. in each they come in the order in which a driver meets them, so that
        # the first ones hide the others before those cost anything.
        order = np.lexsort((away, met // 4, trees[:, 2] // 160, trees[:, 0] // 160))
        # the game draws only the trees that its stretch of road can see. on the way to the next stretch it has some time
        # to change them, because each stretch also knows what its neighbours see.
        sights = looks * np.where(inside < 10, 0.004, 0.01) < trees[:, 3]
        sights |= np.roll(sights, 1, 0) | np.roll(sights, -1, 0)
        print("  trees", len(trees), "in sight of a stretch of road", sights.sum(1).mean().round(), flush=True)
        return trees[order], np.packbits(sights[:, order].T, axis=1, bitorder="little")

    def between(self, trees, height, leafy, random):
        """the trees that a smooth canopy hides between its tops, as close as they grow."""
        pace = 3.4
        x, z = np.mgrid[: NEAR * CELL : pace, : NEAR * CELL : pace].reshape(2, -1)
        x, z = ((v + random.uniform(-0.4, 0.4, len(v)) * pace).clip(0, NEAR * CELL - 1) for v in (x, z))
        high = nd.map_coordinates(height, [z, x], order=1)
        there = (high > 2.5) & (cKDTree(trees[:, [0, 2]]).query(np.stack([x + self.x, z + self.z], 1))[0] > 2.7)
        x, z, high = x[there], z[there], high[there]
        kind = nd.map_coordinates(nd.gaussian_filter(leafy, 1.5), [z, x], order=0) > 0
        print("  between the tops", len(x), flush=True)
        return np.stack([x + self.x, self.at(self.ground, x + self.x, z + self.z), z + self.z, high * random.uniform(0.8, 1.1, len(x)), kind], 1)

    def beside(self, x, z):
        """how far along the circuit a place is, and how far to the right of the middle of the road."""
        met = cKDTree(self.road[:, :2]).query(np.stack([x, z], -1))[1]
        a, b, _, heading = np.moveaxis(self.road[met, :4], -1, 0)
        return met * 2, (x - a) * np.cos(heading) + (z - b) * np.sin(heading)

    def open_edge(self, x, z):
        """where the white stems stand free, without bushes before them."""
        along, right = self.beside(x, z)
        return np.any([(along > first) & (along < last) & (np.sign(right) == side) & (np.abs(right) < 70) for first, last, side in BIRCHES[self.key]] or [np.zeros(len(x), bool)], 0)

    def at(self, layer, x, z):
        return nd.map_coordinates(layer.astype(np.float32), [(z - self.z) / CELL, (x - self.x) / CELL], order=1)

    def along(self, pace, first, last, random):
        """places along the edge of every forest, from so many metres outside of it to so many inside."""
        x, z = np.mgrid[: NEAR * CELL : pace, : NEAR * CELL : pace].reshape(2, -1)
        x, z = (v + o + random.uniform(-0.45, 0.45, len(v)) * pace for v, o in ((x, self.x), (z, self.z)))
        depth = self.at(self.inside, x, z)
        there = (depth > first) & (depth < last) & (self.at(self.away, x, z) > 3.5)
        return x[there], z[there]

    def hidden(self, trees, leafy, random):
        """the survey finds no crown under a taller one, but at the edge of a forest everybody sees the small trees."""
        x, z = self.along(3, 0.5, 7, random)
        room = cKDTree(trees[:, [0, 2]]).query(np.stack([x, z], 1))[0]
        there = (room > 2.7) & (self.at(self.away, x, z) < 100) & (self.at(self.canopy, x, z) > 6)
        there &= ~self.open_edge(x, z) | (random.random(len(x)) < 0.35)
        x, z = x[there], z[there]
        print("  under the edge", len(x), flush=True)
        kind = nd.map_coordinates(leafy, [z - self.z, x - self.x], order=0) > 0
        return np.stack([x, self.at(self.ground, x, z), z, self.at(self.canopy, x, z) * random.uniform(0.4, 0.85, len(x)), kind], 1)

    def undergrowth(self, random):
        """bushes and ferns along the edge of the forest, where its light is."""
        x, z = self.along(2.6, -1.6, 3.2, random)
        # in march the ferns of japan are brown and lie on the ground.
        fern = random.random(len(x)) < (0 if self.key in WINTER else 0.5)
        high = np.where(fern, random.uniform(0.8, 1.5, len(x)), random.uniform(1.6, 5.0, len(x)))
        stay = ~self.open_edge(x, z) | (random.random(len(x)) < np.where(fern, 0.5, 0.12))
        return np.stack([x, self.at(self.ground, x, z), z, high, np.where(fern, 2, 1)], 1)[stay]

    def thicket(self, random):
        """bushes on the steep banks that nobody mows. they stand in groups where the picture from the air is green, and the
        banks beside a bridge are full of them."""
        def spread(pace):
            x, z = np.mgrid[: NEAR * CELL : pace, : NEAR * CELL : pace].reshape(2, -1)
            return (v + o + random.uniform(-0.45, 0.45, len(v)) * pace for v, o in ((x, self.x), (z, self.z)))
        x, z = spread(2.2)
        steep, away = self.at(np.hypot(*np.gradient(nd.gaussian_filter(self.ground, 1), CELL)), x, z), self.at(self.away, x, z)
        there = (steep > 0.2) & (away > 4) & (away < 100) & (self.at(self.inside, x, z) < -1.5)
        x, z = x[there], z[there]
        leaf = self.seen_by_plane(x[None], z[None], np.full((1, len(x)), 1.0))[1][0]
        group = nd.gaussian_filter(random.standard_normal(self.away.shape).astype(np.float32), 4)
        stay = random.random(len(x)) < leaf * np.clip(0.7 + 0.9 * self.at(group / group.std(), x, z), 0.05, 1.5)
        u, v = spread(1.5)
        full = (self.at(self.bank.astype(np.float32), u, v) > 0.5) & (self.at(self.away, u, v) > 1.3)
        x, z = np.r_[x[stay], u[full]], np.r_[z[stay], v[full]]
        print("  thicket", stay.sum(), "beside a bridge", full.sum(), flush=True)
        return np.stack([x, self.at(self.ground, x, z), z, random.uniform(0.6, 2.6, len(x)), np.ones(len(x))], 1)

    def species(self, trees, near, met, random):
        """twice the kind of each tree, and one more for a tree that no driver sees from close by."""
        depth = self.at(self.inside, trees[:, 0], trees[:, 2])
        def patch():
            """woods of one kind are some eighty metres wide."""
            field = nd.gaussian_filter(random.standard_normal(self.dense.shape).astype(np.float32), 18)
            return self.at(field / field.std(), trees[:, 0], trees[:, 2])
        high, leafy, dice = trees[:, 3], trees[:, 4] > 0, random.random(len(trees))
        front = (near < 54) & (depth < 6)
        if self.key == "austin":
            # round oaks, mesquites with thin grey leaves, and bushes under both.
            thorn = np.where(patch() > 0.3, 0.7, 0.2)
            kind = np.where(high < 2.6, GROVE["bush"], np.where(dice < np.where(high < 6.5, thorn, thorn / 3), GROVE["olive"], GROVE["oak"]))
            print("  beside the road", front.sum(), {name: int((kind == k).sum()) for name, k in GROVE.items()}, flush=True)
            return kind * 2 + ~front
        if self.key == "miami":
            # live oaks and mahoganies along the streets, palms between them, and hedges.
            # a palm is a small star on a thin stem: four metres from it there are no leaves.
            ring = np.mean([self.at(self.canopy, trees[:, 0] + 4.2 * np.sin(a), trees[:, 2] + 4.2 * np.cos(a)) for a in np.arange(8) * np.pi / 4], 0) / high
            kind = np.where(high < 2.8, GROVE["bush"], np.where((ring < 0.22) & (high > 4) | (dice < 0.12) & (high > 6), GROVE["palm"], GROVE["oak"]))
            print("  beside the road", front.sum(), {name: int((kind == k).sum()) for name, k in GROVE.items()}, flush=True)
            return kind * 2 + ~front
        edge, larch, bare, white = depth < 5, patch() > (1.25 if self.key == "spa" else 0.95), patch() > 0.5, patch() > 0.8
        white |= self.open_edge(trees[:, 0], trees[:, 2]) & (dice < 0.85)
        kinds = KINDS | {name: KINDS[other] for name, other in STANDS_FOR.get(self.key, {}).items()}
        pick = lambda *shares: np.select([dice < share for share, _ in shares], [kinds[name] for _, name in shares])
        kind = np.select(
            [trees[:, 4] == 2, leafy & (high < 5.5), leafy & (high < 9), leafy & white, leafy & edge & (high < 17), leafy & edge, leafy, high < 8, larch, edge & bare, edge],
            [kinds["fern"], kinds["hazel"], pick((0.4, "birch"), (0.7, "maple"), (1, "hazel")), kinds["birch"], pick((0.25, "birch"), (0.8, "maple"), (1, "beech")), pick((0.15, "birch"), (0.6, "beech"), (1, "beech-tall")),
             pick((0.8, "beech-tall"), (1, "beech")), kinds["spruce-young"], kinds["larch"], pick((0.65, "pole"), (1, "pole-thin")), pick((0.6, "spruce"), (1, "spruce-wide"))],
            pick((0.55, "pole"), (0.8, "pole-thin"), (1, "spruce")),
        )
        if self.key == "interlagos":
            kind[kind == KINDS["birch"]] = KINDS["maple"]  # no birch grows in são paulo
        print("  beside the road", front.sum(), {name: int((kind == k).sum()) for name, k in KINDS.items()}, flush=True)
        return kind * 2 + ~front

    def tones(self):
        """what the survey camera made of the reflectance that the satellite measures, for bare ground and for leaves."""
        z, x = np.mgrid[: NEAR // 5, : NEAR // 5].astype(np.float32) * 10
        x, z = x + self.x, z + self.z
        seen, leaf, inside = self.seen_by_plane(x, z, 10)
        true = self.sky.at(x, z, 10)[0][..., :3] / 10000
        light, calm = seen.mean(-1), inside
        for v in (light, true.mean(-1)):
            mean = nd.uniform_filter(v, 5)
            calm = calm & (nd.uniform_filter(v * v, 5) - mean * mean < (0.3 * mean) ** 2)
        self.curves = []
        for use in (calm & (leaf < 0.1), calm & (leaf > 0.9)):
            part = np.digitize(light, np.quantile(light[use], np.linspace(0, 1, 9))[1:-1])
            bins = [use & (part == k) for k in range(8)]
            self.curves.append((np.log([np.median(light[k]) for k in bins]), np.log([np.median(true[k] / seen[k], 0) for k in bins])))
        # open grass that is darker than this lies in the shade. then how green the driest and the freshest grass is.
        grass = calm & (leaf > 0.5) & (self.above[::5, ::5][: len(x), : len(x)] < 0.5)
        self.gloom = 0.55 * np.median(light[grass])
        self.fresh = np.quantile((seen[..., 1] / seen[..., 0])[grass & (light > self.gloom)], FRESH.get(self.key, (0.05, 0.7))[:2])
        print("  gloom", self.gloom.round(3), flush=True)

    def seen_by_plane(self, x, z, pace):
        """the linear light in the survey picture and the share of leaves in it."""
        photo, inside = self.photo.at(x, z, pace)
        seen = np.maximum(linear(photo) - self.dark, 0.002)
        if self.key in INFRARED:
            # dry meadows are as grey as a road there, but only leaves shine in the infrared.
            infrared, red = np.moveaxis(linear(self.infrared.at(x, z, pace)[0])[..., :2], -1, 0)
            leaf = ((infrared - red) / np.maximum(infrared + red, 1e-3) - INFRARED[self.key][1]) / 0.15
        else:
            leaf = ((3 * seen[..., 1] / seen.sum(-1) - 1) - 0.03) / 0.1
        return seen, np.clip(leaf, 0, 1), inside

    def ground_colour(self, x, z, pace):
        """the reflectance of the ground at places of the game, free of what stands on it."""
        seen, leaf, inside = self.seen_by_plane(x, z, pace)
        near = lambda layer, order=1: nd.map_coordinates(layer.astype(np.float32), [(z - self.z) / CELL, (x - self.x) / CELL], order=order, mode="nearest", output=np.float32)
        scale = np.broadcast_to(pace, x.shape).mean()
        around = np.stack([nd.gaussian_filter(seen[..., k], 6 / scale) for k in range(3)], -1)
        bare, green = (np.stack([np.interp(np.log(around.mean(-1)), light, band) for band in gain.T], -1) for light, gain in self.curves)
        # grass that is as red as green is dry. needles and leaves are not.
        fresh = np.maximum(np.interp(around[..., 1] / around[..., 0], self.fresh, (0, 1)), near(self.inside) > -1)
        # the strip beside the road is mown all summer.
        reach = MOWN.get(self.key, 8)
        fresh = np.maximum(fresh, FRESH.get(self.key, (0.9,))[-1] * np.clip((reach - near(self.away)) / reach * 4, 0, 1))
        colour = seen * np.exp(bare + (green - bare) * leaf[..., None])
        painted = colour[..., 0] > 1.3 * colour[..., 1]
        colour = lively(colour, leaf, fresh)
        # what stands on the ground hides it, and so does its shade.
        close = nd.gaussian_filter(seen.mean(-1), 1.5 / scale)
        good, away = (near(self.lit) > 0.99) & inside & (np.minimum(around.mean(-1), close) > self.gloom), near(self.away)
        # what the grass of this place looks like, also where something hides it.
        red, green, blue = np.moveaxis(colour, -1, 0)
        living = good & (leaf > 0.7) & (green > 1.15 * red) & (red > 1.1 * blue)
        living &= seen.mean(-1) < 1.6 * np.median(seen.mean(-1)[living])
        lawn = heal(colour, living)
        # the road of the game brings its own tarmac, gravel and paint, and the paint of the real one reaches farther.
        kept = good & (away > 0.01) & ~painted
        ground = heal(colour, kept)
        hidden = 1 - np.clip(3 * nd.gaussian_filter(kept.astype(np.float32), 2), 0, 1)
        if self.key != "miami":  # there most of it is a car park, and the ground around a hidden place knows better
            ground += (lawn - ground) * np.maximum(hidden, np.clip(2 - away, 0, 1))[..., None]
        # roofs, cars and paint lie flat in a picture from the air. bare ground keeps only its soft tones, without them.
        bare = np.clip((ground[..., 2] / ground[..., 1] - 0.5) / 0.15, 0, 1)
        wide, dark, bright = BARE.get(self.key, (5, 0.075, 0.12))
        stone, _ = blurred(ground, bare > 0.5, wide / scale)
        light = np.maximum(stone @ [0.21, 0.72, 0.07], 1e-4)
        stone *= (np.clip(light, dark, bright) / light)[..., None]
        ground += (stone - ground) * bare[..., None]
        if self.key == "interlagos":
            # the picture is from the dry winter, and the race is in the rains of november: soil and straw are grass then.
            light = ground @ [0.21, 0.72, 0.07]
            wet = 0.85 * np.clip((0.8 - ground[..., 2] / ground[..., 1]) / 0.12, 0, 1)[..., None]
            # nobody mows between the paddock and the back straight, and long grass lies in its own shade.
            edge = np.minimum(np.minimum(x - 185, 560 - x), np.minimum(z + 330, 300 - z))
            wild = np.clip(away / 6, 0, 1) * np.clip(edge / 45, 0, 1)
            # where the winter was dry, the new grass is thin and pale.
            ground += (np.interp(light, (0.035, 0.13), (0.034, 0.066))[..., None] * (1 - 0.38 * wild[..., None]) * LAWN - ground) * wet
            # old asphalt and dry soil have one hue there, but the laser survey knows them apart.
            tarmac = nd.gaussian_filter(np.nan_to_num(sample(survey.grid(self.key, "tarmac"), self.key, x, z)), 0.6)[..., None]
            light = nd.gaussian_filter(ground @ [0.21, 0.72, 0.07], 1.5)
            ground += (np.clip(light, 0.08, 0.13)[..., None] * [1.03, 1, 0.94] - ground) * tarmac
        if self.key in ("montreal", "monza"):
            # grass filled the places that a roof, a shade or a car hides. the open picture knows what is asphalt.
            tarmac = nd.gaussian_filter(np.nan_to_num(sample(survey.grid(self.key, "tarmac"), self.key, x, z)), 0.6)[..., None]
            light = nd.gaussian_filter(ground @ [0.21, 0.72, 0.07], 1.5)
            # the old banking is pale concrete.
            ground += (np.clip(light, 0.075, 0.22 if self.key == "monza" else 0.12)[..., None] * [1.03, 1, 0.94] - ground) * tarmac
        if self.key == "miami":
            # most of the place is asphalt and gravel, and the infrared band knows them. the grass between is dull and short.
            hard = np.nan_to_num(sample(survey.grid(self.key, "tarmac"), self.key, x, z))
            light = heal(colour, kept & (hard > 0.6)) @ [0.21, 0.72, 0.07]
            grass = heal(colour, kept & (hard < 0.3)) @ [0.21, 0.72, 0.07]
            tone = np.interp(nd.gaussian_filter(leaf, 5 / scale), (0.3, 1), (0, 1))[..., None]
            ground = 0.86 * np.clip(grass, 0.055, 0.105)[..., None] * (np.array([1.02, 1.04, 0.52]) * (1 - tone) + np.array([0.87, 1.1, 0.42]) * tone)
            share = np.clip((nd.gaussian_filter(hard, 0.8) - 0.35) / 0.3, 0, 1)[..., None]
            ground += (0.62 * np.clip(nd.gaussian_filter(light, 1), 0.085, 0.21)[..., None] * [1.03, 1, 0.95] - ground) * share
        # needles, moss and shade near the edge of the forest, then the mean colour of its crowns.
        within = near(np.maximum(self.inside, 0))[..., None]
        ground += (np.array([0.03, 0.031, 0.013]) - ground) * np.clip(within / 5, 0, 1)
        crowns = np.stack([nd.gaussian_filter(colour[..., k], 6 / scale) for k in range(3)], -1)
        ground += (crowns - ground) * np.clip((within - 6) / 3, 0, 1)
        if self.key == "spa":
            self.kemmel(ground, seen.mean(-1), fresh, scale, x, z)
        if self.key in DRY:
            ground = withered(ground, DRY[self.key])
        if self.key in SCRUB:
            # near the road the bushes stand there themselves.
            ground = brushed(ground, near(self.brush) * np.clip((away - 50) / 120, 0, 1), SCRUB[self.key])
        if self.key not in WINTER:
            return ground, inside
        # asphalt is bluer than soil and straw, and it never lies on a steep bank. deck/circuits/land.js knows it by a blue
        # above its green.
        asphalt = (seen[..., 2] > 0.97 * seen[..., 0]) & (leaf < 0.3) & (seen.mean(-1) < 0.5)
        share = blurred(np.repeat(asphalt[..., None], 3, -1).astype(np.float32), good, 2.5 / scale)[0][..., :1]
        steep = near(np.hypot(*np.gradient(nd.gaussian_filter(self.ground, 1), CELL)))[..., None]
        share = np.clip((share - 0.35) / 0.3, 0, 1) * (within < 1) * np.clip(away - 1, 0, 1)[..., None] * np.clip((0.3 - steep) / 0.12, 0, 1)
        light = np.clip(0.85 * ground @ [0.21, 0.72, 0.07], 0.05, 0.1)[..., None]
        return ground + (light * [0.95, 1, 1.08] - ground) * share, inside

    def kemmel(self, ground, light, fresh, scale, x, z):
        """the survey camera flew over the slope beside kemmel in its brown week. here it gets the tones that a driver sees."""
        stretch = self.road[KEMMEL[0][0] // 2 : KEMMEL[-1][0] // 2, :2]
        low, high = stretch.min(0) - 60, stretch.max(0) + 60
        close = (x > low[0]) & (x < high[0]) & (z > low[1]) & (z < high[1])
        along, right = self.beside(x[close], z[close])
        way, out = np.array(KEMMEL).T
        below = np.interp(along, way, out) + right  # metres from the service road down the slope
        ends = np.clip(np.minimum(along - way[0], way[-1] - along) / 25, 0, 1)
        # the patches of the survey picture: bare ground is bright, and bushes are dark and green.
        patch = np.clip((light / nd.gaussian_filter(light, 14 / scale)) ** 1.4, 0.5, 1.6)[close]
        green = np.clip(fresh[close] * 1.5 - 0.5, 0, 1)
        dry = (0.115 - 0.055 * green)[:, None] * patch[:, None] * (np.array(STRAW) + (np.array(LAWN) - STRAW) * green[:, None])
        lawn = 0.08 * np.array(LAWN)
        stone = np.array([0.125, 0.12, 0.1])
        step = lambda v, low, high: np.clip((v - low) / (high - low), 0, 1)
        colour, share = ground[close], ends * step(-right, 11.5, 14)
        for tone, part in ((dry, step(below, 1, 3)), (lawn, step(below, 1, 2.5) * step(below, np.interp(along, (1840, 1900, 2080, 2130), (9, 3.5, 3.5, 8)), np.interp(along, (1840, 1900, 2080, 2130), (5, 2.5, 2.5, 5)))), (stone, step(np.abs(below), 3, 1.8))):
            colour += (tone - colour) * (share * part)[:, None]
        ground[close] = colour

    def pictures(self, folder):
        key = self.key
        visible = nd.binary_dilation(self.seen, iterations=4)
        far_visible = nd.binary_dilation(self.far_seen, iterations=2)

        # the circuit and what lies around it, in metres.
        pixel = PIXEL[key]
        sitting = (self.low - SITTING[key]).round()
        wide, high = np.round((self.high - self.low + 2 * SITTING[key]) / pixel / 16).astype(int) * 16
        z, x = (np.mgrid[:high, :wide] + 0.5) * pixel
        x, z = x + sitting[0], z + sitting[1]
        colour, _ = self.ground_colour(x, z, pixel)
        at = lambda layer: nd.map_coordinates(layer.astype(np.float32), [(z - self.z) / CELL, (x - self.x) / CELL], order=0, mode="nearest") > 0.5
        store(folder / f"{key}-near.webp", heal(colour, at(visible)), 62)

        # the country beyond: once around the horizon, with rows that grow with the distance.
        wide, high = 4096, 1024
        inner, outer = 0.8 * min(self.high - self.low + 2 * SITTING[key]) / 2, 7900 if key == "spa" else 27000
        turn = (np.arange(wide) + 0.5) / wide * 2 * np.pi
        r = (inner * (outer / inner) ** ((np.arange(high) + 0.5) / high))[:, None]
        x, z = self.middle[0] + np.sin(turn) * r, self.middle[1] - np.cos(turn) * r
        pace = r * 2 * np.pi / wide
        bands = self.sky.at(x, z, pace * 1.3)[0] / 10000
        alive = (bands[..., 3] - bands[..., 0]) / np.maximum(bands[..., 3] + bands[..., 0], 0.01)
        fresh = np.maximum(np.interp(bands[..., 1] / np.maximum(bands[..., 0], 1e-4), (0.9, 1.35), (0, 1)), bands[..., 1] < 0.055)
        colour = lively(bands[..., :3], np.clip((alive - 0.35) / 0.25, 0, 1), fresh)
        # take the slopes out of the picture: the satellite came in the morning, and here the sun stands elsewhere.
        spot = [(z - self.z0) / (STEP * CELL / 2), (x - self.x0) / (STEP * CELL / 2)]
        land = nd.gaussian_filter(self.far, 1.5)
        dz, dx = (nd.map_coordinates(g, spot, order=1, mode="nearest") for g in np.gradient(land, STEP * CELL / 2))
        sun = np.array([np.sin(np.radians(160)), -np.cos(np.radians(160))]) * np.cos(np.radians(47))
        lit = (np.sin(np.radians(47)) - dx * sun[0] - dz * sun[1]) / np.sqrt(1 + dx * dx + dz * dz)
        colour /= np.clip((lit + 0.45) / (np.sin(np.radians(47)) + 0.45), 0.55, 1.35)[..., None]
        if key in SCRUB:
            plants = sample(survey.grid(key, "wide-tops"), key, x, z) - sample(survey.grid(key, "wide-ground"), key, x, z)
            colour = brushed(colour, np.nan_to_num(plants / 1.6, nan=0.35), SCRUB[key])
        rows = int((r[:, 0] < 1900).sum())
        close, inside = self.ground_colour(x[:rows], z[:rows], pace[:rows])
        share = np.clip(nd.distance_transform_edt(np.pad(inside, ((0, 1), (0, 0))))[:rows] / 24, 0, 1)[..., None]
        colour[:rows] += (close - colour[:rows]) * share
        i, j = (np.clip(np.rint(v), 0, len(self.far) - 1).astype(int) for v in spot[::-1])
        inner_i, inner_j = (np.rint((v - o) / CELL).astype(int) for v, o in ((x, self.x), (z, self.z)))
        close = (inner_i >= 0) & (inner_j >= 0) & (inner_i <= NEAR) & (inner_j <= NEAR)
        shown = np.where(close, visible[np.clip(inner_j, 0, NEAR), np.clip(inner_i, 0, NEAR)], far_visible[j, i])
        # the satellite left some places out, and they are black.
        known = nd.binary_erosion(bands[..., :3].max(-1) > 0.004, iterations=3, border_value=1)
        store(folder / f"{key}-far.webp", heal(colour, shown & known), 60)
        return {"near": [*sitting, pixel], "far": [*self.middle.round(3), inner, outer]}


def pack(file, head, parts):
    """a line of json that names the parts, then their bytes, all of it compressed."""
    head = head | {"parts": {name: len(part.tobytes()) for name, part in parts.items()}}
    file.write_bytes(gzip.compress(json.dumps(head, separators=(",", ":")).encode() + b"\n" + b"".join(p.tobytes() for p in parts.values()), 9, mtime=0))
    print(" ", file.name, file.stat().st_size, flush=True)


if __name__ == "__main__":
    for key in sys.argv[1:] or survey.FRAMES:
        print(key, flush=True)
        land = Land(key)
        head, parts = land.mesh()
        folder = survey.ROOT / "deck/survey"
        trees, parts["sights"] = land.trees()
        # a quarter of a metre for the place, an eighth for the foot, a fifth for the height.
        low = np.array([land.x, land.ground.min(), land.z])
        spots = np.round((trees[:, :3] - low) * [4, 8, 4]).astype(np.uint16)
        turns = np.diff(spots, axis=0, prepend=0).astype(np.uint16)
        parts["trees"] = np.concatenate([(turns & 255).T, (turns >> 8).T, np.round(trees[:, 3:4] * 5).T, trees[:, 4:].T]).astype(np.uint8)
        head |= land.pictures(folder) | {"grove": low.round(3).tolist()}
        pack(folder / f"{key}-land.bin", head, parts)
