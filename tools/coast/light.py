# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "embreex", "shapely"]
# ///
# casts the light of the evening on the ground and on every wall of the near coast.
#   COAST_DATA=<folder> bun tools/coast/dump.mjs && COAST_DATA=<folder> uv run tools/coast/light.py
# lamp.webp: for the walls, red = share of the sun, green = open sky, blue = sunlight that bounced once.
# shade.webp: for the ground, seen from above in the frame of 800 metres that the road
# also reads. red = share of the sun, green = open sky, blue = how green the ground is.
import json, multiprocessing, os, pathlib, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from geo import data
from near import EAST, NORTH, PAN, SOUTH, WEST, beside
from place import SUN

out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"
start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)
sun = np.asarray(SUN, float) / np.linalg.norm(SUN)

def box(x, z, w, d, turn, low, high):
    c, s = np.cos(turn), np.sin(turn)
    p = np.array([(x + u * w / 2 * c - v * d / 2 * s, y, z + u * w / 2 * s + v * d / 2 * c) for y in (low, high) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    quads = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)]
    return p[[i for a, b, c_, d_ in quads for i in (a, b, c_, a, c_, d_)]].reshape(-1, 3, 3)

def solids():
    """everything that stands in the way of the light, with how much each triangle sends back."""
    place = np.fromfile(data / "built-place.bin", np.float32).reshape(-1, 3)
    face = np.fromfile(data / "built-face.bin", np.uint32).reshape(-1, 3)
    net = np.load(data / "ground-net.npz")
    shapes, pale = [place[face], net["points"][net["face"]]], [np.full(len(face), 0.45), np.full(len(net["face"]), 0.22)]
    rock = np.load(data / "cliff-net.npz")
    shapes.append(rock["points"][rock["face"]]); pale.append(np.full(len(rock["face"]), 0.36))
    # houses that nobody sees still throw a shadow.
    shown = {(h[0], h[1]) for h in json.loads((out / "town.json").read_text())["houses"]}
    for x, z, w, d, turn, low, high, kind, *_ in np.load(data / "houses.npy"):
        if (round(float(x), 1), round(float(z), 1)) in shown or z < -640 or z > -290 or x < -220 or x > 760: continue
        shapes.append(box(x, z, w, d, turn, low - 1, high - (0.8 if kind else 0))); pale.append(np.full(10, 0.4))
    return np.concatenate(shapes).astype(np.float32), np.concatenate(pale)

def plants():
    """crowns as rough balls. a quarter of the light finds a way through them."""
    path = data / "plants.json"
    if not path.exists(): return None
    ball = []
    for i in range(5):
        for k in range(8):
            corner = lambda a, b: (np.sin(np.pi * a / 5) * np.cos(np.pi * b / 4), np.cos(np.pi * a / 5), np.sin(np.pi * a / 5) * np.sin(np.pi * b / 4))
            p = [corner(i, k), corner(i + 1, k), corner(i + 1, k + 1), corner(i, k + 1)]
            ball += [(p[0], p[1], p[2]), (p[0], p[2], p[3])]
    ball = np.array(ball)
    return np.concatenate([ball * [r, half, r] + [x, y, z] for x, y, z, r, half in json.loads(path.read_text())]).astype(np.float32)

worlds = None
def ready():
    global worlds
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    shape, pale = solids()
    solid = rtcore_scene.EmbreeScene(); TriangleMesh(solid, shape)
    crowns = plants(); soft = None
    if crowns is not None: soft = rtcore_scene.EmbreeScene(); TriangleMesh(soft, crowns)
    n = np.cross(shape[:, 1] - shape[:, 0], shape[:, 2] - shape[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    worlds = solid, soft, n, pale

def hits(scene, origin, way):
    return scene.run(origin.astype(np.float32), way.astype(np.float32), query="INTERSECT", output=True)

def clear(origin, way):
    """the share of the light that passes, for rays towards the sky."""
    solid, soft, *_ = worlds
    pass_ = (solid.run(origin.astype(np.float32), way.astype(np.float32), query="OCCLUDED") == -1).astype(np.float32)
    if soft is not None: pass_ *= np.where(soft.run(origin.astype(np.float32), way.astype(np.float32), query="OCCLUDED") == -1, 1, 0.22)
    return pass_

def cast(job):
    """sun, open sky and bounced sun for some points."""
    place, normal, seed, rays, beams = job
    dice = np.random.default_rng(seed)
    count = len(place)
    side = np.cross(normal, np.where(np.abs(normal[:, 1:2]) > 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])); side /= np.linalg.norm(side, axis=1, keepdims=True)
    other = np.cross(normal, side)
    origin = place + normal * 0.04
    reach = np.zeros(count, np.float32)
    across = np.cross(sun, [0, 1.0, 0]); across /= np.linalg.norm(across); upward = np.cross(across, sun)
    for k in range(beams):
        a, r = 2.399963 * k + dice.random(count) * 0.6, np.sqrt((k + 0.5) / beams) * 0.011
        reach += clear(origin, sun + across * (r * np.cos(a))[:, None] + upward * (r * np.sin(a))[:, None])
    sky, glow = np.zeros(count, np.float32), np.zeros(count, np.float32)
    solid, soft, facing, pale = worlds
    spin = dice.random(count) * 2 * np.pi
    for k in range(rays):
        a, r2 = spin + 2.399963 * k, (k + dice.random(count)) / rays
        r = np.sqrt(r2)
        way = side * (r * np.cos(a))[:, None] + other * (r * np.sin(a))[:, None] + normal * np.sqrt(1 - r2)[:, None]
        hit = hits(solid, origin, way)
        found = hit["primID"] >= 0
        through = np.ones(count, np.float32)
        if soft is not None: through = np.where(soft.run(origin.astype(np.float32), way.astype(np.float32), query="OCCLUDED") == -1, 1, 0.22)
        sky += np.where(~found & (way[:, 1] > 0), through, 0.0)
        # what a wall or the ground sends on. its own open sky counts as a small part.
        i = np.nonzero(found)[0]
        if len(i):
            prim = hit["primID"][i]
            back = facing[prim] * np.sign(-(facing[prim] * way[i]).sum(1, keepdims=True))
            cosine = np.maximum(back @ sun, 0)
            lit = np.zeros(len(i), np.float32); j = np.nonzero(cosine > 0.02)[0]
            if len(j): lit[j] = clear(origin[i[j]] + way[i[j]] * hit["tfar"][i[j], None] + back[j] * 0.05, np.repeat(sun[None], len(j), 0)) * cosine[j]
            glow[i] += lit * pale[prim] * through[i]
            sky[i] += pale[prim] * 0.32 * through[i]
        glow[~found & (way[:, 1] <= 0)] += 0.03
    return reach / beams, sky / rays, glow / rays

def light(place, normal, rays, beams):
    size = 20000
    jobs = [(place[i:i + size], normal[i:i + size], i, rays, beams) for i in range(0, len(place), size)]
    with multiprocessing.get_context("spawn").Pool(int(os.environ.get("WORKERS", "7")), ready) as pool:
        parts = pool.map(cast, jobs, chunksize=1)
    return [np.concatenate(p) for p in zip(*parts)]

def stand():
    """the share of the height of each plant that stands in the shade of the hill and the houses."""
    path = out / "garden.json"
    rows = json.loads(path.read_text())
    solid, *_ = worlds
    tall = np.array([r[:4] for r in rows], float)
    steps = np.array([0.08, 0.25, 0.42, 0.6, 0.78, 0.95])
    place = np.repeat(tall[:, None, :3], len(steps), 1); place[..., 1] += tall[:, 3:4] * steps
    free = solid.run(place.reshape(-1, 3).astype(np.float32), np.tile(sun, (place.shape[0] * len(steps), 1)).astype(np.float32), query="OCCLUDED") == -1
    dark = np.cumprod(~free.reshape(-1, len(steps)), 1).sum(1) / len(steps)
    path.write_text(json.dumps([r[:6] + [round(float(d), 2)] for r, d in zip(rows, dark)], separators=(",", ":")))
    say("garden.json", len(rows), "plants,", int((dark > 0.9).sum()), "in the shade")

def save(name, planes, quality):
    path = out / name
    Image.fromarray((np.clip(np.stack(planes, -1), 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=quality, method=6, use_sharp_yuv=True)
    say(name, planes[0].shape, path.stat().st_size, "bytes")

def walls():
    wide, rows = json.loads((data / "built.json").read_text())["size"]
    charts = np.fromfile(data / "built-chart.bin", np.float32).reshape(-1, 17)
    w, h = charts[:, 14].astype(int), charts[:, 15].astype(int)
    owner = np.repeat(np.arange(len(charts)), w * h)
    step = np.arange(len(owner)) - np.repeat(np.concatenate([[0], np.cumsum(w * h)[:-1]]), w * h)
    i, j = step % w[owner], step // w[owner]
    c = charts[owner]
    place, normal = c[:, 0:3] + c[:, 3:6] * i[:, None] + c[:, 6:9] * j[:, None], c[:, 9:12].astype(float)
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-6)
    say(len(place), "points on walls")
    reach, sky, glow = light(place, normal, 48, 8)
    planes = [np.zeros((rows, wide), np.float32) for _ in range(3)]
    at = (c[:, 13].astype(int) + j, c[:, 12].astype(int) + i)
    for plane, value in zip(planes, (reach, np.sqrt(np.clip(sky, 0, 1)), np.sqrt(np.clip(glow * 2, 0, 1)))): plane[at] = value
    save("lamp.webp", planes, 82)

def ground():
    side, frame = 1024, 800.0
    near = np.load(data / "surface.npz")
    x, z = np.meshgrid((np.arange(side) + 0.5) / side * frame - 100, (np.arange(side) + 0.5) / side * frame - 400)
    at = [z - NORTH - 0.5, x - WEST - 0.5]
    read = lambda grid: nd.map_coordinates(grid, at, order=1, mode="nearest")
    h, edge, away, north, q, pan, pool = (read(near[k]) for k in ("h", "edge", "away", "north", "q", "pan", "pool"))
    gz, gx = np.gradient(nd.gaussian_filter(h, 1.0), frame / side)
    normal = np.stack([-gx, np.ones_like(gx), -gz], -1); normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    # steep ground is lit like the flat ground beside it. the shader knows its slope.
    normal = np.where(normal[..., 1:2] < 0.75, [0.0, 1.0, 0.0], normal)
    water = np.maximum(pan, pool)
    normal = np.where(water[..., None] > 0, [0.0, 1.0, 0.0], normal)
    dry = edge > -4
    reach, sky = np.ones_like(h), np.ones_like(h)
    place = np.stack([x, np.where(water > 0.4, PAN + 0.05, np.maximum(h, 0) + 0.06), z], -1)
    a, b, _ = light(place[dry], normal[dry], 32, 8)
    reach[dry], sky[dry] = a, b
    soft = lambda size, seed: (lambda n: n / n.std())(nd.gaussian_filter(np.random.default_rng(seed).standard_normal(h.shape), size, mode="wrap"))
    lush = 0.46 + soft(9, 1) * 0.11 + soft(3, 2) * 0.08 + soft(28, 5) * 0.12
    lush = np.where(q > 0.05, lush - 0.16, lush)  # tilled earth under the olives
    lush = np.where(north > 0, 0.55 + soft(5, 3) * 0.2, lush)
    # stony earth lies between the rows of lavender and under the vines, and dust on the yard of the farm.
    for ring, green in ((beside(588, 642, 9, -19.5) + beside(650, 704, 27, -37) + beside(713, 983, 9, -19.5) + [(297, -90), (291, -118), (285, -146)], 0.13), (beside(1752, 2048, 12, 20) + [(190, 236), (222, 232), (262, 231), (298, 226)], 0.27)):
        pic = Image.new("L", (side, side)); ImageDraw.Draw(pic).polygon([((a + 100) / frame * side, (b + 400) / frame * side) for a, b in ring], fill=255)
        share = nd.gaussian_filter(np.asarray(pic) / 255.0, 1.6)
        lush = lush * (1 - share) + (green + soft(2, 7) * 0.05) * share
    lush = np.where(edge < 7, lush * np.clip(edge / 7, 0, 1), lush)
    # salt keeps the ground bare beside the pans.
    lush = np.where(pan > -5, lush * np.clip(-pan / 5, 0, 1), lush)
    # reeds and wet grass around the lagoon, and a hand of sand at the water.
    lush = np.maximum(lush, 1.05 * np.exp(-(((pool + 5) / 3.4) ** 2)) * (1 + soft(4, 6) * 0.12))
    lush = np.where(pool > -1.6, 0.16, lush)
    lush = np.where(pool > 0, np.exp(-np.maximum(pool, 0) / 9), lush)
    # over the sea the same number tells how near the shore is: 1 there, and a third of it every fourteen metres.
    lush = np.where(edge < 0, np.exp(np.minimum(edge, 0) / 14), lush)
    if "--plain" in sys.argv: reach[:] = 1
    save("shade.webp", [0.42 + 0.58 * reach, np.sqrt(np.clip(sky, 0, 1)), np.clip(lush, 0, 1)], 78)

if __name__ == "__main__":
    # `light.py stand` is enough when only a few plants have moved.
    steps = {"stand": stand, "walls": walls, "ground": ground}
    ready()
    for name in [name for name in steps if name in sys.argv] or steps: steps[name]()
