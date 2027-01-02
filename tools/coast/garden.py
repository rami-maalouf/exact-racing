# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "scikit-image"]
# ///
# plants the near coast: palms on the promenade, umbrella pines over the road, olives
# on the terraces, and in the old town a tree where the laser saw one.
#   COAST_DATA=<folder> uv run tools/coast/garden.py <folder of tools/flora>
# garden.json: rows of [x, foot, z, height, kind, turn, lit]. light.py fills in `lit`.
import json, pathlib, sys
import numpy as np
from scipy import ndimage as nd
from cliff import LOW, PX, places
from geo import data, fetch
from PIL import Image, ImageDraw
from ground import shore
from near import EAST, LASER, NORTH, SOUTH, STREET, WEST, Views, beside, grid, outline, scanned

out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"
kinds = list(json.loads((out / "flora.json").read_text())["kinds"])
near = np.load(data / "surface.npz")
h, q, away, north, edge, pan, pool = (near[k] for k in ("h", "q", "away", "north", "edge", "pan", "pool"))
dice = np.random.default_rng(12)
slope = np.hypot(*np.gradient(nd.gaussian_filter(h, 0.8)))

at = lambda plane, x, z: float(plane[int(np.clip(z - NORTH, 0, plane.shape[0] - 1)), int(np.clip(x - WEST, 0, plane.shape[1] - 1))])
town = json.loads((out / "town.json").read_text())
pic = Image.new("1", (EAST - WEST, SOUTH - NORTH))
for x, z, w, d, turn, *_ in town["houses"]:
    ImageDraw.Draw(pic).polygon([(a - WEST, b - NORTH) for a, b in outline(x, z, w + 1.2, d + 1.2, turn)], fill=1)
for ring in ([(12, -4), (40, -4), (40, 104), (12, 104)], beside(742, 802, 5, 15) + beside(742, 802, 5, 32)[::-1], beside(1074, 1084, 2, -30) + beside(1074, 1084, 2, 31)[::-1], beside(653, 701, 6, -14) + beside(653, 701, 6, -29)[::-1], beside(973, 1023, 5, 14) + beside(973, 1023, 5, 29)[::-1],
    beside(2084, 2262, 8, 13) + beside(2084, 2262, 8, 15.8)[::-1],
    beside(1752, 2048, 12, 19.5) + [(190, 235), (222, 231), (262, 230), (298, 225)], beside(588, 642, 9, -19) + beside(650, 704, 27, -37) + beside(713, 983, 9, -19) + [(298, -89), (292, -118), (286, -147)]):
    ImageDraw.Draw(pic).polygon([(a - WEST, b - NORTH) for a, b in ring], fill=1)
built = np.asarray(pic)
rows = []

def plant(kind, x, z, height, foot=None, gap=1.0, clear=14.6):
    """one plant, if nothing else stands there."""
    if at(away, x, z) < clear or at(built, x, z) > 0 or at(pan, x, z) > -0.8 or at(pool, x, z) > -1.6: return
    if any((x - r[0]) ** 2 + (z - r[2]) ** 2 < (gap * (height + r[3]) * 0.16) ** 2 for r in rows): return
    y = at(h, x, z) - 0.12 if foot is None else foot
    if foot is None and (at(edge, x, z) < 1.2 or at(slope, x, z) > 1.3): return
    rows.append([x, y, z, height, kinds.index(kind), int(dice.choice([-1, 1])), 0])

def along(kind, first, last, step, side, low, high, loose=1.0, gaps=0.0, **more):
    """a row beside the road, with a plant every `step` metres. a negative side is on the left."""
    for x, z in beside(first, last, step, side):
        if dice.random() < gaps: continue
        plant(kind, x + dice.normal(0, loose), z + dice.normal(0, loose), dice.uniform(low, high), **more)

def group(kinds_, x, z, wide, count, low, high, **more):
    for k in range(count):
        a, r = k * 2.399963, wide * np.sqrt((k + 0.5) / count)
        plant(str(dice.choice(kinds_)), x + r * np.cos(a) + dice.normal(0, 0.6), z + r * np.sin(a) + dice.normal(0, 0.6), dice.uniform(low, high), **more)

# --- the promenade: a row of palms between the road and the sea, with a gap where the start lights hang.
for z in np.arange(128, -240, -16.0):
    if -2 < z < 14: continue
    plant("palm", -16.8, z, dice.uniform(8.6, 10.6), foot=-0.05)
    # the other side of the road has its own row, from the pits to the first corner.
    if z < -20: plant("palm", 18.2, z + 8, dice.uniform(8.0, 9.8), foot=-0.05)
for x, z in beside(2100, 2256, 17, 16.6): plant("palm", x, z, dice.uniform(6.2, 7.4), foot=0.0)
# palms and oleander on the street above the quay wall.
quay = np.array(town["quay"])
run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(quay, axis=0).T))])
for k, s in enumerate(np.arange(6, run[-1] - 8, 9.0)):
    x, z = np.interp(s, run, quay[:, 0]), np.interp(s, run, quay[:, 1])
    ahead = np.array([np.interp(s + 1, run, quay[:, 0]) - x, np.interp(s + 1, run, quay[:, 1]) - z]); ahead /= np.hypot(*ahead)
    inward = np.array([ahead[1], -ahead[0]])
    for deep in ((3.2,) if k % 3 == 0 else (1.5,)):
        px, pz = np.array([x, z]) + inward * deep
        if k % 3 == 0: plant("palm", px, pz, dice.uniform(6.5, 8.5), foot=STREET - 0.05)
        elif dice.random() < 0.55: plant(str(dice.choice(["oleander", "oleander-white"])), px, pz, dice.uniform(1.4, 2.0), foot=STREET - 0.05, gap=0.5)

# --- the pines: over the road from the bay to the lighthouse, and around the hairpin. the sea shows between the trunks.
# they stand on the noses of rock, and between two groups the driver sees the open water.
for first, last in ((1482, 1506), (1562, 1580), (1634, 1672), (1711, 1722)): along("umbrella", first, last, 11, -16.3, 10.5, 13.5, loose=0.4)
along("umbrella-tall", 1478, 1690, 15, 17.0, 12, 15, loose=1.2, gaps=0.15)
along("umbrella", 1470, 1700, 14, 25.0, 9, 13, loose=2.5, gaps=0.2)
# behind the cafe, so that their crowns stand over its roof.
for x, z in beside(738, 806, 9, 35): plant(str(dice.choice(["umbrella", "umbrella-tall"])), x + dice.normal(0, 1.5), z + dice.normal(0, 1.5), dice.uniform(12, 15.5))
for x, z in beside(730, 742, 6, 20): plant("cypress", x, z, dice.uniform(8, 11), gap=0.4)
group(["umbrella", "umbrella-tall"], 404, 22, 34, 12, 9, 13)
plant("umbrella", 285.4, 385.5, 7.2, gap=0.4)
plant("umbrella", 303.2, 396.5, 6.0, gap=0.4)
along("umbrella-tall", 930, 1010, 16, 18.0, 11, 14, gaps=0.15)
along("umbrella", 1185, 1290, 18, 19, 9, 12, gaps=0.2)
# a few lean over the water of the salt pans.
for s in (290, 352, 361, 424): along("umbrella", s, s, 1, 15.6, 9, 12, loose=0.2)

# --- the terraces: olives in rows along the walls, and a line of cypresses on top.
zz, xx = np.nonzero((q > 0.25) & (np.abs(q - np.floor(q) - 0.55) < 0.05))
order = dice.permutation(len(zz))
taken = []
for i in order:
    x, z = xx[i] + WEST + 0.5, zz[i] + NORTH + 0.5
    if taken and min((x - a) ** 2 + (z - b) ** 2 for a, b in taken) < 5.6**2: continue
    taken.append((x, z))
    level = q[zz[i], xx[i]]
    if level > 2.2 and dice.random() < 0.3: plant("cypress", x, z, dice.uniform(8, 12), gap=0.4)
    else: plant("olive", x, z, dice.uniform(3.6, 5.2), gap=0.6)

# --- the old town: a tree where the laser saw one between the houses.
x, z = grid()
tall = fetch("top", *LASER) - fetch("ground", *LASER)
crown = nd.map_coordinates(nd.maximum_filter(tall, 3), scanned(x, z), order=1, mode="constant")
crown = np.where((north > 7) & ~nd.binary_dilation(built, iterations=2) & (edge > 5) & (away > 19), crown, 0)
crown = nd.gaussian_filter(crown, 0.8)
peak = (crown == nd.maximum_filter(crown, 9)) & (crown > 2.2)
found = np.column_stack(np.nonzero(peak))
views = Views(h)
seen, close = views.sees(found[:, 1] + WEST + 0.5, h[peak] + crown[peak] * 0.9, found[:, 0] + NORTH + 0.5)
for (r, c), n, far in sorted(zip(found.tolist(), seen, close), key=lambda v: v[2]):
    size = float(np.clip(crown[r, c], 2.4, 15))
    if n < 3 or far > 460: continue
    x0, z0 = c + WEST + 0.5, r + NORTH + 0.5
    if size < 3.4: plant(str(dice.choice(["bush", "oleander", "olive", "oleander-white"], p=[0.45, 0.2, 0.25, 0.1])), x0, z0, size * 0.8, gap=0.5)
    else: plant(str(dice.choice(["umbrella", "cypress", "olive", "oak", "palm", "cypress-young"], p=[0.2, 0.26, 0.1, 0.26, 0.08, 0.1])), x0, z0, size if size > 5 else size + 1.5, gap=0.7)

# --- scrub on slopes that face the road, agaves on the rocks above the sea, oleander along the walls.
slope = np.hypot(*np.gradient(nd.gaussian_filter(h, 1.5)))
wild = (north > 6) & (away > 17) & (slope > 0.35) & (slope < 1.5) & ~nd.binary_dilation(built, iterations=3)
spots = np.column_stack(np.nonzero(wild)); spots = spots[dice.permutation(len(spots))[:6000]]
seen, close = views.sees(spots[:, 1] + WEST + 0.5, h[spots[:, 0], spots[:, 1]] + 0.8, spots[:, 0] + NORTH + 0.5)
left = 420
for (r, c), n, far in zip(spots.tolist(), seen, close):
    if n < 2 or far > 220 or left == 0: continue
    before = len(rows)
    plant(str(dice.choice(["bush", "agave", "olive"], p=[0.8, 0.12, 0.08])), c + WEST + 0.5, r + NORTH + 0.5, dice.uniform(1.0, 2.6), gap=0.9)
    left -= len(rows) - before
for first, last, side in ((1300, 1470, -15.6), (1712, 1800, -15.4), (1905, 2075, -15.6)):
    along("agave", first, last, 7, side, 0.9, 1.5, loose=0.8, gaps=0.3, gap=0.6)
for first, last, side in ((62, 100, 15.6), (446, 500, 15.8), (854, 861, 15.8), (936, 960, 15.8), (1190, 1300, 15.8), (1960, 2060, 15.8)):
    along("oleander", first, last, 3, side, 1.7, 2.5, loose=0.3, gaps=0.12, gap=0.5)
for first, last, side in ((1010, 1090, 15.8), (1400, 1470, 15.8)):
    along("oleander-white", first, last, 3, side, 1.6, 2.4, loose=0.3, gaps=0.15, gap=0.5)

# --- the lagoon: pines that lean over the far shore, and scrub behind the reeds. the shore at the road stays open.
for x, z, height in ((371, 134, 10.5), (383, 131, 12.0), (341, 138, 11.0), (296, 142, 12.5), (175, 128, 9.5), (166, 124, 11.0)): plant("umbrella", x, z, height)
for x, z in ((321, 139), (324, 141), (152, 96), (150, 101)): plant("cypress", x, z, dice.uniform(8, 11), gap=0.3)
for x, z in shore(pool, -3.4, 3.2):
    if (z > 92 or x > 330) and dice.random() < 0.5: plant(str(dice.choice(["bush", "oleander", "olive"], p=[0.72, 0.2, 0.08])), x + dice.normal(0, 1), z + dice.normal(0, 1), dice.uniform(0.8, 1.7), gap=0.4)
# flowers in long boxes on the terrace of the pits.
for z in np.arange(6.2, 66, 2.8): rows.append([23.35, 4.9, float(z), float(dice.uniform(0.8, 1.15)), kinds.index("oleander"), int(dice.choice([-1, 1])), 0])

# --- the golden rock: scrub on every step of it, small pines and cypresses along its edge, and what grows in the rubble.
with np.load(data / "cliff.npz") as c: deep, line = c["depth"], [c[k] for k in ("foot", "along", "into")]
step = PX // 4
d = nd.gaussian_filter(np.where(np.isnan(deep), 12, deep), 1)[step // 2::step, step // 2::step]
on = lambda r, c_: places(np.array(d[r, c_]), np.array((c_ + 0.5) / 4), np.array(LOW + (r + 0.5) / 4), *line)
# how far the rock steps back within one metre. a plant finds earth where that is much, and light where nothing hangs over it.
back = np.zeros_like(d); back[:-4] = d[4:] - d[:-4]
over = np.stack([d[np.minimum(np.arange(d.shape[0]) + k, d.shape[0] - 1)] for k in (6, 10, 16, 22)]).min(0) < d - 0.4
steps = np.column_stack(np.nonzero((back > 0.75) & ~over & (np.arange(d.shape[0])[:, None] > 6) & (np.arange(d.shape[1])[None] > 10)))
taken = []
for r, c_ in steps[dice.permutation(len(steps))]:
    wide = back[r, c_]
    if len(taken) == 130 or any(abs(r - a) < 5 and abs(c_ - b) < 6 for a, b in taken): continue
    taken.append((r, c_))
    x, y, z = on(r, c_)
    size = min(0.55 + 0.45 * wide, 2.3) * dice.uniform(0.75, 1.15)
    if at(away, x, z) > 14.4: rows.append([float(x), float(y) - 0.12, float(z), float(size), kinds.index(str(dice.choice(["bush", "agave", "olive"], p=[0.84, 0.1, 0.06]))), int(dice.choice([-1, 1])), 0])
# the farm in the lavender: cypresses at its corners, a plane and a pine that shade the yard, and a few olives. see FARM in lavender.js.
for kind, u, v, tall in (("cypress", -13.6, -11.4, 11.0), ("cypress", 14.8, -10.4, 9.5), ("cypress", 16.4, -12.4, 12.0), ("umbrella", 9.6, 9.8, 9.0), ("oak", -12.6, 9.4, 7.2), ("olive", 14.6, -3.6, 4.2), ("olive", -16.0, -6.0, 4.4),
    ("oleander", -8.4, 0.1, 1.9), ("oleander-white", 1.2, 0.0, 1.8), ("bush", 16.6, 12.0, 1.4), ("bush", -15.8, 11.8, 1.6), ("agave", 6.6, 5.0, 0.8), ("cypress-young", 23.0, 1.4, 5.2), ("cypress-young", 23.0, 9.6, 5.6), ("cypress-young", 30.0, 1.4, 5.4),
    ("cypress-young", 30.0, 9.6, 5.0), ("cypress-young", 37.0, 1.4, 5.6), ("cypress-young", 37.0, 9.6, 5.3)):
    x, z = 247 + u * np.cos(0.42) - v * np.sin(0.42), -58 + u * np.sin(0.42) + v * np.cos(0.42)
    rows.append([x, at(h, x, z) - 0.12, z, tall, kinds.index(kind), int(dice.choice([-1, 1])), 0])
# where the rock comes out of the slope beside the last arches, a small dark wood closes the gap.
for kind, x, z, tall in (("cypress", 405.6, -213.4, 10.5), ("cypress", 408.2, -215.6, 12.0), ("cypress-young", 403.4, -215.2, 6.4), ("umbrella", 399.0, -218.6, 7.5), ("oak", 395.2, -217.2, 4.6),
    ("bush", 401.6, -212.6, 1.7), ("bush", 407.6, -212.2, 1.5), ("bush", 410.0, -213.4, 1.9), ("bush", 397.8, -214.4, 1.6), ("bush", 393.4, -214.6, 1.8), ("olive", 391.5, -219.5, 4.2), ("olive", 396.5, -221.8, 4.6), ("bush", 398.6, -220.4, 1.9), ("bush", 402.0, -218.4, 1.8), ("cypress-young", 389.2, -217.6, 5.5), ("agave", 404.4, -211.4, 1.0), ("agave", 399.6, -212.6, 0.9)):
    rows.append([x, at(h, x, z) - 0.2, z, tall, kinds.index(kind), 1, 0])
foot, along_, into = line
for k in np.arange(6, len(foot) - 6, 3.1):
    x, z = foot[int(k)] + into[int(k)] * dice.uniform(9.5, 13)
    kind = str(dice.choice(["umbrella", "cypress", "bush", "oak", "olive"], p=[0.26, 0.2, 0.3, 0.12, 0.12]))
    plant(kind, x, z, dice.uniform(1.2, 2.2) if kind == "bush" else dice.uniform(4.5, 8.5), gap=0.6)
    if dice.random() < 0.6:
        x, z = foot[int(k)] - into[int(k)] * dice.uniform(0.3, 1.6)
        plant(str(dice.choice(["bush", "agave"], p=[0.75, 0.25])), x, z, dice.uniform(0.6, 1.3), foot=0.15, gap=0.5, clear=14.6)

# scrub and young olives break the bare bank over the last arches. they come last, so that no other plant moves.
for kind, x, z, tall in (("olive", 400.8, -227.6, 3.4), ("bush", 403.0, -224.6, 2.1), ("oleander", 405.6, -224.2, 2.0), ("olive", 408.4, -225.4, 3.6), ("bush", 410.6, -222.2, 2.0), ("agave", 412.4, -220.9, 1.1), ("bush", 414.8, -221.6, 1.8),
    ("olive", 413.6, -225.6, 3.2), ("bush", 398.0, -226.4, 2.2), ("agave", 401.6, -223.4, 1.0), ("agave", 407.0, -221.4, 1.0), ("bush", 395.6, -228.4, 2.0), ("bush", 399.6, -224.2, 1.6), ("bush", 405.4, -221.6, 1.5)):
    if at(built, x, z) == 0: rows.append([x, at(h, x, z) - 0.2, z, tall, kinds.index(kind), 1, 0])

crowns = json.loads((pathlib.Path(sys.argv[1]) / "crowns.json").read_text())
balls = []
for x, y, z, tall, kind, turn, _ in rows:
    for cx, cy, cz, wide, half in crowns[kinds[kind]]:
        balls.append([round(v, 2) for v in (x + cx * tall, y + cz * tall, z - cy * tall, wide * tall, half * tall)])
(data / "plants.json").write_text(json.dumps(balls, separators=(",", ":")))
rows = [[round(r[0], 1), round(r[1], 1), round(r[2], 1), round(r[3], 1), *r[4:]] for r in rows]
(out / "garden.json").write_text(json.dumps(rows, separators=(",", ":")))
names = np.array([kinds[r[4]] for r in rows])
print(len(rows), "plants", {str(k): int(n) for k, n in zip(*np.unique(names, return_counts=True))}, len(balls), "balls", (out / "garden.json").stat().st_size, "bytes")
