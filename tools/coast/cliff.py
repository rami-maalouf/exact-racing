# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "embreex", "scikit-image", "shapely"]
# ///
# the golden rock where the road cuts the foot of the hill. three scans of real sea cliffs from poly haven stand
# beside each other and on each other, seen along the way that a driver looks, and become one face of rock.
#   COAST_DATA=<folder> uv run tools/coast/cliff.py shape    the face as a net of triangles, to deck/aurelia/cliff.json
#   COAST_DATA=<folder> uv run tools/coast/cliff.py light    the light of the evening on it, kept in the data folder
#   COAST_DATA=<folder> uv run tools/coast/cliff.py paint    its colour in that light, to deck/aurelia/cliff.webp
import json, os, pathlib, sys, time
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay
from geo import data
from near import NORTH, WEST, land

out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"
scans = pathlib.Path(os.environ.get("CLIFFS", "/Volumes/Exact/cache/realism/coast/cliff"))
start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)

PX = 16                      # points on a metre of the face
LOW, HIGH = -0.6, 28.4       # the rows of the picture, in metres over the road
LONG = 176                   # metres of rock, from the end of the quay to the nose over the sea
# a driver only sees what faces him, so the rays go forward into the rock and not straight.
LEAN = np.radians(38)
# scan, scale, where it begins along the face, mirrored
lower = [("coastal_cliff_02", 1.32, -1.0, False), ("coastal_cliff_01", 1.30, 48.0, False), ("coastal_cliff_02", 1.30, 160.0, True)]
upper = [("coastal_cliff_04", 1.50, -22.0, False), ("coastal_cliff_02", 1.50, 84.0, True), ("coastal_cliff_01", 1.50, 134.0, True)]
BACK = 3.2                   # the upper face stands so many metres behind the lower one
STONE = np.array([1.17, 0.97, 0.72])  # the mean colour of the rock at an even brightness

def scan(name):
    """corners, places in the picture and triangles of a scan."""
    form = json.loads((scans / name / f"{name}.gltf").read_text()); raw = (scans / name / f"{name}.bin").read_bytes()
    def get(i):
        a = form["accessors"][i]; view = form["bufferViews"][a["bufferView"]]
        kind = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a["componentType"]]; wide = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        return np.frombuffer(raw, kind, a["count"] * wide, view.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, wide)
    part = form["meshes"][0]["primitives"][0]
    return get(part["attributes"]["POSITION"]), get(part["attributes"]["TEXCOORD_0"]), get(part["indices"]).reshape(-1, 3).astype(np.int64)

def cast(name, scale, begin, mirror, wide, tall):
    """how deep each point of the face lies in one scan, and its colour. rows count from the foot of the scan."""
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    Image.MAX_IMAGE_PIXELS = None
    p, uv, f = scan(name); lo, hi = p.min(0), p.max(0)
    picture = np.asarray(Image.open(scans / name / "colour.jpg").convert("RGB"), np.float32) / 255
    picture = np.where(picture <= 0.04045, picture / 12.92, ((picture + 0.055) / 1.055) ** 2.4)
    world = rtcore_scene.EmbreeScene(); TriangleMesh(world, p[f].astype(np.float32))
    u, y = np.meshgrid((np.arange(wide) + 0.5) / PX, (np.arange(tall) + 0.5) / PX)
    sign = -1 if mirror else 1
    way = np.array([np.sin(LEAN) * sign, 0, -np.cos(LEAN)], np.float32)
    ahead = hi[2] + 1.0
    depth, colour, count = np.full(u.shape, np.nan, np.float32), np.zeros((*u.shape, 3), np.float32), np.zeros(u.shape, np.float32)
    for k, (du, dy) in enumerate(((0, 0), (-0.25, 0.25), (0.25, 0.25), (-0.25, -0.25), (0.25, -0.25))):
        x = (u + du / PX - begin) / scale
        x = hi[0] - x if mirror else lo[0] + x
        origin = np.stack([x, lo[1] + 0.35 + (y + dy / PX) / scale, np.zeros_like(x)], -1).reshape(-1, 3).astype(np.float32)
        away = ahead / np.cos(LEAN)
        origin -= way * away
        hit = world.run(origin, np.tile(way, (len(origin), 1)), query="INTERSECT", output=True)
        ok = hit["primID"] >= 0
        if k == 0: depth = np.where(ok, (hit["tfar"] - away) * scale, np.nan).reshape(u.shape).astype(np.float32); continue
        tri = f[np.maximum(hit["primID"], 0)]; a, b = hit["u"][:, None], hit["v"][:, None]
        t = uv[tri[:, 0]] * (1 - a - b) + uv[tri[:, 1]] * a + uv[tri[:, 2]] * b
        c = picture[np.clip((t[:, 1] % 1 * picture.shape[0]).astype(int), 0, picture.shape[0] - 1), np.clip((t[:, 0] % 1 * picture.shape[1]).astype(int), 0, picture.shape[1] - 1)]
        colour += np.where(ok[:, None], c, 0).reshape(colour.shape); count += ok.reshape(u.shape)
    colour /= np.maximum(count, 1)[..., None]
    known = ~np.isnan(depth) & (count > 0)
    # the long waves of the coast would reach over the road, so most of them goes.
    soft = lambda a, size: nd.gaussian_filter(np.where(known, a, 0), size) / np.maximum(nd.gaussian_filter(known.astype(np.float32), size), 1e-3)
    wave = soft(depth, (PX * 9, PX * 13))
    depth = depth - wave * 0.8 - np.nanmedian((depth - wave * 0.8)[known])
    # three coasts, one kind of stone: each scan keeps its spots, but its mean colour moves to that of the others.
    tone = np.maximum(colour @ [0.2126, 0.7152, 0.0722], 1e-4)
    bare = known & (colour[..., 1] < colour[..., 0])
    mean = np.median(colour[bare] / tone[bare][:, None], axis=0)
    colour = np.where(colour[..., 1:2] < colour[..., :1] * 1.04, colour * (STONE / mean) ** 0.75, colour) / np.median(tone[bare]) * 0.2
    say(name, "covers", round(float(known.any(0).sum() / PX)), "m, depth", np.round(np.nanpercentile(depth[known], [1, 25, 75, 99]), 1))
    return np.where(known, depth, np.nan), colour

def beside(parts, wide, tall):
    """some scans in one row. the seam runs where both faces lie at the same depth, like a crack."""
    depth, colour = cast(*parts[0], wide, tall)
    for part in parts[1:]:
        d, c = cast(*part, wide, tall)
        both = ~np.isnan(depth) & ~np.isnan(d)
        cols = np.nonzero(both.sum(0) > tall * 0.25)[0]
        first, last = cols.min(), cols.max()
        cost = np.where(both, np.abs(depth - d) + 2 * np.abs(colour - c).sum(-1), 1.5)[:, first:last + 1]
        total = cost.copy()
        for r in range(1, tall): total[r] += nd.minimum_filter1d(total[r - 1], 5)
        seam = np.zeros(tall, int); seam[-1] = total[-1].argmin()
        for r in range(tall - 2, -1, -1):
            a = max(seam[r + 1] - 2, 0); seam[r] = a + total[r, a:seam[r + 1] + 3].argmin()
        share = np.clip((np.arange(wide)[None] - (seam + first)[:, None]) / (PX * 0.5) + 0.5, 0, 1)
        old, new = np.isnan(depth), np.isnan(d)
        share = np.where(old, 1, np.where(new, 0, share))
        depth = np.where(old & new, np.nan, np.nan_to_num(depth) * (1 - share) + np.nan_to_num(d) * share).astype(np.float32)
        colour = colour * (1 - share[..., None]) + c * share[..., None]
    return depth, colour

def tops(depth):
    """the highest row of each column that has rock."""
    known = ~np.isnan(depth)
    return np.where(known.any(0), depth.shape[0] - known[::-1].argmax(0), 0)

def line():
    """the foot of the rock with its way forward and into the hill, for each metre, and the height of the land above."""
    from near import bluff, land
    h, away, north, edge = land(cut=False)
    foot = bluff(h)[: LONG + 1]
    along = np.gradient(foot, axis=0); along /= np.hypot(*along.T)[:, None]
    into = np.column_stack([along[:, 1], -along[:, 0]])
    read = lambda grid, p: nd.map_coordinates(grid, [p[:, 1] - NORTH - 0.5, p[:, 0] - WEST - 0.5], order=1)
    above = np.maximum.reduce([read(h, foot + into * k) for k in (9, 10, 11)])
    return foot, along, into, nd.gaussian_filter1d(above, 4), read(away, foot)

def face():
    """depth and colour of the whole face."""
    wide, tall = LONG * PX, int((HIGH - LOW) * PX)
    foot, along, into, above, away = line()
    say("foot line", len(foot), "m, nearest to the road", round(float(away.min()), 1), "land above", np.round(above[::20], 1))
    low, paint = beside(lower, wide, tall)
    high, paint2 = beside(upper, wide, tall)
    # the upper face ends where the land above it begins. its foot hides behind the lower one.
    goal = np.interp((np.arange(wide) + 0.5) / PX, np.arange(len(above)), above) - LOW
    own = np.maximum(nd.gaussian_filter1d(tops(high) / PX, PX * 2), 1)
    begin = nd.gaussian_filter1d(np.minimum(goal - own, nd.minimum_filter1d(tops(low) / PX, PX * 3) - 1.0), PX * 3)
    say("upper face begins at", np.round(np.percentile(begin + LOW, [0, 50, 100]), 1), "and is stretched by", np.round(((goal - begin) / own).max(), 2))
    row = np.round(((np.arange(tall)[:, None] + 0.5) / PX - begin) / (goal - begin) * own * PX).astype(int)
    inside = (row >= 0) & (row < tall) & (np.arange(tall)[:, None] / PX < goal + 0.4)
    take = lambda a: np.where(inside.reshape(inside.shape + (1,) * (a.ndim - 2)), np.take_along_axis(a, np.clip(row, 0, tall - 1).reshape(row.shape + (1,) * (a.ndim - 2)), 0), np.nan)
    # blocks that lie before the upper face would hang in the air, so its depth stays within some metres.
    high, paint2 = 3.0 * np.tanh(take(high) / 3.0) + BACK, take(paint2)
    edge = nd.minimum_filter1d(tops(low), PX)
    use = np.isnan(low) | ((np.arange(tall)[:, None] > edge[None] - PX * 0.6) & (np.nan_to_num(high, nan=99) < np.nan_to_num(low, nan=99)))
    depth = np.where(use, high, low); colour = np.where(use[..., None], np.nan_to_num(paint2), paint)
    # it leans back a little, and no nose comes nearer to the road than two metres before the foot line.
    depth = depth + (np.arange(tall)[:, None] / PX) * 0.05
    depth = np.where(depth < -1, -1 - 1.3 * np.tanh((-1 - depth) / 1.3), depth)
    depth = np.where(depth > 6, 6 + 3 * np.tanh((depth - 6) / 3), depth)
    # rows below the foot of a scan go on straight down into the ground, and small holes close.
    known = ~np.isnan(depth)
    top = tops(depth)
    r, c = nd.distance_transform_edt(~known, return_distances=False, return_indices=True)
    solid = known | (np.arange(tall)[:, None] < top[None])
    depth, colour = np.where(solid, depth[r, c], np.nan), colour[r, c]
    say("depth", np.round(np.nanpercentile(depth, [0, 1, 25, 50, 75, 99, 100]), 1), "top", np.round(np.percentile(top / PX + LOW, [0, 25, 50, 75, 100]), 1))
    return depth.astype(np.float32), colour.astype(np.float32), foot, along, into

def places(depth, u, y, foot, along, into):
    """points in the world for some metres along the face, over the road and into the rock."""
    read = lambda a: np.stack([np.interp(u, np.arange(len(foot)), a[:, k]) for k in (0, 1)], -1)
    flat = read(foot) + (read(into) * np.cos(LEAN) + read(along) * np.sin(LEAN)) * depth[..., None]
    return np.stack([flat[..., 0], y, flat[..., 1]], -1)

def shape():
    depth, colour, foot, along, into = face()
    tall, wide = depth.shape
    np.savez(data / "cliff.npz", depth=depth, colour=colour, foot=foot, along=along, into=into)
    # the net has its corners on a grid of a quarter metre.
    step = PX // 4
    d = depth[step // 2::step, step // 2::step]
    rows, cols = d.shape
    known = ~np.isnan(d)
    r, c = nd.distance_transform_edt(~known, return_distances=False, return_indices=True)
    full = d[r, c]
    top = tops(d) - 1
    y = LOW + (np.arange(rows) + 0.5) / 4
    want = np.where(y < 11, 0.26, 0.48)[:, None] * np.sqrt(1 + (nd.maximum_filter(np.hypot(*np.gradient(full)), 3) * 1.6) ** 2)
    a, b = np.meshgrid(np.r_[np.arange(0, cols, 16), cols - 1], np.r_[np.arange(0, rows, 16), rows - 1])
    points = np.unique(np.concatenate([np.column_stack([a.ravel(), b.ravel()]), [(k, top[k]) for k in range(0, cols, 3)], [(k, min(top[k] + 1, rows - 1)) for k in range(0, cols, 3)]]), axis=0)
    yy, xx = np.mgrid[0:rows, 0:cols]
    for k in range(30):
        miss = np.where(known, np.abs(LinearNDInterpolator(Delaunay(points), full[points[:, 1], points[:, 0]])(xx, yy) - full) / want, 0)
        peak = (miss == nd.maximum_filter(miss, size=max(3, 18 // (k + 1)))) & (miss > 1)
        found = np.column_stack(np.nonzero(peak)[::-1])
        if not len(found) or len(points) > 3400: break
        points = np.unique(np.concatenate([points, found]), axis=0)
    say("net", len(points), "corners after", k, "rounds, worst", round(float(miss.max()), 1))
    tri = Delaunay(points).simplices
    mid = points[tri].mean(1)
    tri = tri[mid[:, 1] <= top[np.clip(mid[:, 0].round().astype(int), 0, cols - 1)] + 0.4]
    # the outside looks to the road: along the face and up are counter-clockwise from there.
    p = points[tri]
    turn = (p[:, 1, 0] - p[:, 0, 0]) * (p[:, 2, 1] - p[:, 0, 1]) - (p[:, 1, 1] - p[:, 0, 1]) * (p[:, 2, 0] - p[:, 0, 0])
    tri[turn < 0] = tri[turn < 0][:, ::-1]
    order, index = np.unique(tri[np.argsort(points[tri[:, 0]][:, 0])].ravel(), return_inverse=True)
    points = points[order]; deep = np.round(full[points[:, 1], points[:, 0]] * 20).astype(int)
    steps = lambda v: np.diff(np.concatenate([[0], np.asarray(v)])).astype(int).tolist()
    shape = {"foot": np.round(foot * 10).astype(int).ravel().tolist(), "lean": round(float(LEAN), 4), "low": LOW, "high": HIGH, "long": LONG,
        "u": steps(points[:, 0]), "y": steps(points[:, 1]), "deep": steps(deep), "face": steps(index.ravel())}
    path = out / "cliff.json"; path.write_text(json.dumps(shape, separators=(",", ":")))
    say(len(points), "corners", len(tri), "triangles", path.stat().st_size, "bytes")
    # the same rock twice as fine, for everything that casts light.
    fine = PX // 4
    d = depth[fine // 2::fine, fine // 2::fine]; rows, cols = d.shape
    uu, yy = np.meshgrid((np.arange(cols) + 0.5) * fine / PX, LOW + (np.arange(rows) + 0.5) * fine / PX)
    place = places(np.nan_to_num(d), uu, yy, foot, along, into).reshape(-1, 3)
    ok = ~np.isnan(d); at = np.arange(rows * cols).reshape(rows, cols)
    cell = ok[1:, 1:] & ok[:-1, 1:] & ok[1:, :-1] & ok[:-1, :-1]
    quad = np.stack([at[:-1, :-1], at[:-1, 1:], at[1:, 1:], at[1:, :-1]], -1)[cell]
    np.savez(data / "cliff-net.npz", points=place.astype(np.float32), face=np.concatenate([quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]))
    say(len(quad) * 2, "triangles for the light")

def light_():
    import light as caster
    with np.load(data / "cliff.npz") as c: depth, foot, along, into = (c[k] for k in ("depth", "foot", "along", "into"))
    tall, wide = depth.shape
    u, y = np.meshgrid((np.arange(wide) + 0.5) / PX, LOW + (np.arange(tall) + 0.5) / PX)
    known = ~np.isnan(depth)
    r, c = nd.distance_transform_edt(~known, return_distances=False, return_indices=True)
    place = places(depth[r, c], u, y, foot, along, into)
    soft = np.stack([nd.gaussian_filter(place[..., k], 0.8) for k in range(3)], -1)
    normal = np.cross(np.gradient(soft, axis=1), np.gradient(soft, axis=0)); normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-9)
    # every second point, because the rays cost more than the picture shows.
    say(int(known.sum()), "points on the rock")
    reach, sky, glow = caster.light(place[known] + normal[known] * 0.05, normal[known].astype(float), 32, 6)
    planes = {}
    for name, value in (("reach", reach), ("sky", sky), ("glow", glow)): planes[name] = np.zeros(depth.shape, np.float32); planes[name][known] = value
    np.savez(data / "cliff-light.npz", normal=normal.astype(np.float32), **planes)
    say("light ready: sun", round(float(reach.mean()), 2), "sky", round(float(sky.mean()), 2), "glow", round(float(glow.mean()), 3))

def paint():
    from place import SUN
    with np.load(data / "cliff.npz") as c, np.load(data / "cliff-light.npz") as l:
        depth, colour, normal, reach, sky, glow = c["depth"], c["colour"], l["normal"], l["reach"], l["sky"], l["glow"]
    known = ~np.isnan(depth)
    tone = colour @ [0.2126, 0.7152, 0.0722]
    grass = nd.gaussian_filter(np.clip((colour[..., 1] / np.maximum(colour[..., 0], 1e-4) - 1.0) * 6, 0, 1), 2)
    # dry limestone in the last sun: paler than the wet rocks of the scans, and warmer.
    level = nd.gaussian_filter(np.where(known, tone, 0), PX * 6) / np.maximum(nd.gaussian_filter(known.astype(float), PX * 6), 1e-3)
    bright = 0.35 * np.clip(tone / np.maximum(level, 1e-3), 0.15, 2.6) ** 0.8
    tint = colour / np.maximum(tone, 1e-4)[..., None]
    tint = np.clip(tint, 0.3, 2.2) ** 1.1 * [1.13, 0.94, 0.92]
    stone = bright[..., None] * tint / np.maximum((tint @ [0.2126, 0.7152, 0.0722])[..., None], 1e-3)
    green = colour * 2.0 * [1.15, 1.0, 0.8]
    albedo = np.clip(stone * (1 - grass[..., None]) + green * grass[..., None], 0.02, 0.8)
    sunlight, above = np.array([1.3, 0.94, 0.56]), np.array([0.22, 0.245, 0.30])
    beam = np.clip(normal @ (np.asarray(SUN) / np.linalg.norm(SUN)), 0, None) * reach
    direct = albedo * sunlight * beam[..., None]
    rest = albedo * (above * (0.75 + 0.25 * normal[..., 1:2]) * sky[..., None] + sunlight * [1, 0.86, 0.66] * glow[..., None] * 1.1)
    total = direct + rest
    share = (direct.sum(-1) / np.maximum(total.sum(-1), 1e-5))
    r, c = nd.distance_transform_edt(~known, return_distances=False, return_indices=True)
    # an empty alpha would let the picture lose its colour, so the share begins at a tenth.
    total, share = total[r, c], 0.1 + 0.9 * share[r, c]
    encoded = np.clip(np.where(total <= 0.0031308, total * 12.92, 1.055 * np.maximum(total, 1e-6) ** (1 / 2.4) - 0.055), 0, 1)
    size = tuple(json.loads(os.environ.get("SIZE", "[2112, 320]")))
    image = Image.fromarray((np.dstack([encoded, share])[::-1] * 255 + 0.5).astype(np.uint8), "RGBA").resize(size, Image.LANCZOS)
    path = out / "cliff.webp"; image.save(path, quality=int(os.environ.get("QUALITY", "72")), alpha_quality=60, method=6)
    say("cliff.webp", image.size, path.stat().st_size, "bytes, mean", np.round(total[known].mean(0), 3))

if __name__ == "__main__":
    {"shape": shape, "light": light_, "paint": paint}[sys.argv[1]]()
