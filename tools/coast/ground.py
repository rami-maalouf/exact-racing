# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "scikit-image"]
# ///
# the ground that a driver can see beside the road, as a net of triangles that is
# fine where the lap passes and coarse behind it.
#   COAST_DATA=<folder> uv run tools/coast/ground.py shape    the net and the terrace walls, to deck/aurelia/ground.json
#   COAST_DATA=<folder> uv run tools/coast/ground.py earth    rock, grass and soil from scans, to deck/aurelia/earth.webp
import json, os, pathlib, sys, time
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay
from geo import data
from near import EAST, NORTH, PAN, SOUTH, STREET, WEST, Views, ahead, beach, beside, bluff, eyes, grid, lagoon, land, pans, quay, ring, rise, rocks
from place import SEA, SUN

start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)
out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"

STEP = 1.25  # metres from one terrace to the next
# the low hills between the arms of the road: middle, half width along x and z, terraces.
knolls = [(404, 22, 58, 62, 5), (247, 172, 62, 52, 3), (424, -108, 30, 24, 2)]

def noise(shape, size, seed):
    """soft noise between -1 and 1 with features of about `size` metres."""
    raw = nd.gaussian_filter(np.random.default_rng(seed).standard_normal(shape), size / 2.4, mode="wrap")
    return raw / np.abs(raw).max()

def terraces(away):
    """how many terraces lie under each point, as a smooth number."""
    x, z = grid()
    wave = noise(x.shape, 34, 3) * 0.22 + noise(x.shape, 12, 4) * 0.05
    q = np.zeros(x.shape)
    for cx, cz, rx, rz, count in knolls:
        d = np.hypot((x - cx) / rx, (z - cz) / rz) + wave
        q = np.maximum(q, (count + 0.6) * np.clip((1 - d) / 0.72, 0, 1) ** 0.9)
    return q * np.clip((away - 23) / 11, 0, 1)

def surface():
    h, away, north, edge = land()
    q = np.where((north < -4) & (edge > 6), terraces(away), 0)
    step = np.floor(q) + np.clip((q - np.floor(q)) * 9, 0, 1) * (q > 0.02)
    h = np.where((north < 0) & (edge > 0), np.maximum(h, step * STEP), h)
    h = np.where(north < 0, np.maximum(h, rise(*grid())), h)
    # the street behind the quay is level, and below its arches the ground stays low.
    pic = Image.new("1", (EAST - WEST, SOUTH - NORTH), 1)
    ImageDraw.Draw(pic).line([(x - WEST, z - NORTH) for x, z in quay], fill=0)
    wall = nd.distance_transform_edt(np.asarray(pic))
    h = np.where((north > 0) & (wall < 8), np.minimum(h, STREET), h)
    h = np.where((north > 0) & (wall < 3.4), 0.1, h)
    # the road and its verge lie on top of the land, also where the quay comes close.
    h = np.where(away < 14.8, np.minimum(h, 0), h)
    # the floor of the salt pans lies under their water.
    pan = ahead(pans)
    h = np.where(pan > -0.3, np.minimum(h, np.maximum(-1.5, -0.03 - np.maximum(pan + 0.2, 0) * 1.6)), h)
    # the lagoon has a soft shore. it keeps clear of the walls of the olive hill.
    pool = nd.gaussian_filter(ahead(lagoon), 3) + noise(h.shape, 18, 9) * 2.4 + noise(h.shape, 6, 8) * 0.5
    pool = np.minimum(pool, nd.distance_transform_edt(q <= 0.02) - 5)
    h = np.where(pool > -3, np.minimum(h, np.maximum(-1.7, PAN - 0.15 * pool)), h)
    return h.astype(np.float32), q.astype(np.float32), away, north, edge, pan.astype(np.float32), pool.astype(np.float32)

def shore(pool, inward, step):
    """corners along the shore of the lagoon, some metres out in the water."""
    from skimage.measure import find_contours
    line = max(find_contours(pool, inward), key=len)[:-1]
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    return [(c + WEST + 0.5, r + NORTH + 0.5) for r, c in zip(*(np.interp(np.arange(0, run[-1], step), run, line[:, k]) for k in (0, 1)))]

def fixed(north, pool):
    """corners along the road and along the foot and the edge of the street, so that no long triangle cuts through them."""
    spots = [(x - WEST, z - NORTH) for side in (-13.6, 15.0) for x, z in beside(0, 2396, 9, side)]
    spots += [(x - WEST, z - NORTH) for deep in (-0.6, 1.5) for x, z in beach(deep)]
    spots += [(x - WEST - 0.5, z - NORTH - 0.5) for deep, step in ((-3.0, 6), (0.0, 5), (4.0, 9)) for x, z in shore(pool, deep, step)]
    spots += [(x - WEST, z - NORTH) for grow in (5.2, 2.6, 0.4, -2.6, -6) for x, z in ring(grow)[:: 1 if grow > 0 else 2]]
    for deep in (2.4, 4.4):
        r, c = np.nonzero((np.abs(north - deep) < 0.5) & (north > 0))
        order = np.random.default_rng(4).permutation(len(r)); kept = []
        for i in order:
            if all((c[i] - a) ** 2 + (r[i] - b) ** 2 > 22 for a, b in kept): kept.append((c[i], r[i]))
        spots += kept
    return np.array(spots).round().astype(int)

def net(h, want, spots, tries=24, most=4200):
    """put corners where the plain triangles miss the ground by more than `want` metres."""
    rows, cols = h.shape
    r, c = np.meshgrid(np.r_[np.arange(0, rows, 60), rows - 1], np.r_[np.arange(0, cols, 60), cols - 1], indexing="ij")
    points = np.unique(np.concatenate([np.column_stack([c.ravel(), r.ravel()]), spots]), axis=0)
    yy, xx = np.mgrid[0:rows, 0:cols]
    # on a steep face the height is wrong by metres when the face stands a little too far left or right. nobody sees that.
    want = want * np.sqrt(1 + nd.maximum_filter(np.hypot(*np.gradient(h)), 3) ** 2)
    for k in range(tries):
        fit = LinearNDInterpolator(Delaunay(points), h[points[:, 1], points[:, 0]])
        miss = np.abs(fit(xx, yy) - h) / want
        # the worst place of each patch, with smaller patches in later rounds.
        size = max(5, 40 // (k + 1))
        peak = (miss == nd.maximum_filter(miss, size=size)) & (miss > 1)
        found = np.column_stack(np.nonzero(peak)[::-1])
        if not len(found) or len(points) > most: break
        points = np.unique(np.concatenate([points, found]), axis=0)
        say("round", k, len(points), "corners, worst", round(float(miss.max()), 1))
    return points

def walls(q):
    """the edge of each terrace as a line of dry stone."""
    from skimage.measure import approximate_polygon, find_contours
    lines = []
    for k in range(int(q.max()) + 1):
        for line in find_contours(q, k + 0.03):
            if len(line) < 14: continue
            line = approximate_polygon(line, 0.45)
            # the open side lies on the right hand: east of a line that runs north.
            (r0, c0), (r1, c1) = line[0], line[1]
            long = max(np.hypot(r1 - r0, c1 - c0), 1e-6)
            r, c = (r0 + r1) / 2 + (c1 - c0) / long * 2, (c0 + c1) / 2 - (r1 - r0) / long * 2
            if q[int(np.clip(r, 0, q.shape[0] - 1)), int(np.clip(c, 0, q.shape[1] - 1))] > k + 0.03: line = line[::-1]
            points = [(round(float(c + WEST + 0.5), 1), round(float(r + NORTH + 0.5), 1)) for r, c in line]
            lines.append([k, *(v for p in points for v in p)])
    return lines

def blocks(h, views):
    """blocks of rock along the edge of the land, around the rock of the lighthouse and along the mole: x, y, z and size in decimetres."""
    dice, rows = np.random.default_rng(31), []
    def lay(x, z, y, size):
        rows.append([x + dice.normal(0, 0.35), y, z + dice.normal(0, 0.35), size])
    line = np.array(rocks(1296, 2074, 1))
    out = np.gradient(line, axis=0); out = np.column_stack([-out[:, 1], out[:, 0]]) / np.hypot(*out.T)[:, None]
    middle = np.array([(261.0, 36.0)])
    out *= np.sign(((line - middle) * out).sum(1, keepdims=True))
    for deep, y, step, small, large in ((1.6, -0.75, 3.1, 0.6, 1.1), (3.2, -1.75, 3.1, 0.7, 1.4), (5.2, -2.75, 2.6, 0.7, 1.7)):
        for k in np.arange(dice.uniform(0, step), len(line) - 1, step * 0.9): lay(*(line[int(k)] + out[int(k)] * (deep + dice.uniform(-0.6, 0.6))), y + dice.uniform(-0.3, 0.2), dice.uniform(small, large))
    for grow, y, step, small, large in ((-0.6, 0.0, 1, 0.8, 1.5), (1.4, -1.2, 1, 0.9, 1.9), (3.4, -2.6, 1, 0.9, 2.1)):
        for x, z in ring(grow + dice.uniform(-0.3, 0.3))[::step]: lay(x + dice.normal(0, 0.5), z + dice.normal(0, 0.5), y + dice.uniform(-0.3, 0.2), dice.uniform(small, large))
    mole = np.array([(146, 296), (92, 276), (30, 262), (-34, 236)], float)
    for (ax, az), (bx, bz) in zip(mole, mole[1:]):
        long = np.hypot(bx - ax, bz - az); tx, tz = (bx - ax) / long, (bz - az) / long
        for side, y in ((2.9, -2.1), (4.3, -2.9)):
            for u in np.arange(0, long, 2.3): lay(ax + tx * u + tz * side, az + tz * u - tx * side, y + dice.uniform(-0.2, 0.3), dice.uniform(0.9, 1.7))
    # rubble at the foot of the golden rock.
    foot = bluff(land(cut=False)[0])[4:168]
    along = np.gradient(foot, axis=0); along /= np.hypot(*along.T)[:, None]
    for k in range(len(foot)):
        if dice.random() < 0.42: continue
        out_, size = dice.uniform(-0.2, 1.5) ** 1.0, dice.uniform(0.22, 1.0) ** 1.4
        lay(*(foot[k] + np.array([-along[k, 1], along[k, 0]]) * out_), 0.25 - out_ * 0.15, size * (1.1 - out_ * 0.4))
    rows = np.array(rows)
    seen, close = views.sees(rows[:, 0], rows[:, 1] + rows[:, 3] * 0.7, rows[:, 2])
    rows = rows[(seen > 1) & (rows[:, 1] + rows[:, 3] < 1.4)]
    say(len(seen), "blocks,", len(rows), "of them seen")
    return np.round(rows * 10).astype(int).ravel().tolist()

def shape():
    h, q, away, north, edge, pan, pool = surface()
    np.savez(data / "surface.npz", h=h, q=q, away=away, north=north, edge=edge, pan=pan, pool=pool)
    x, z = grid()
    rows = np.load(data / "houses.npy")
    views = Views(nd.maximum_filter(h, 3))
    seen_far = nd.zoom(views.sees(x[::4, ::4].ravel(), h[::4, ::4].ravel() + 0.5, z[::4, ::4].ravel())[0].reshape(x[::4, ::4].shape).astype(np.float32), 4, order=0)[: h.shape[0], : h.shape[1]]
    seen = nd.maximum_filter(seen_far > 0, 13)
    say("seen", int(seen.sum()), "square metres")
    # an error of one unit is about a pixel and a half for the nearest eye.
    want = np.clip(away * 0.008, 0.14, 3)
    want = np.where(seen, want, want * 6 + 2)
    want = np.where((edge < -3) | (z < -540) | (pan > 2) | (pool > 5), 60, want)
    points = net(h, want, fixed(np.where(z > -480, north, -1), pool))
    tri = Delaunay(points).simplices
    # drop what lies under the sea or far behind the hills.
    keep = (edge[points[:, 1], points[:, 0]] > -5) & (z[points[:, 1], 0] > -620) & (x[0, points[:, 0]] > -240)
    tri = tri[keep[tri].all(1)]
    # counter-clockwise from above: x east, z south.
    p = points[tri]
    turn = (p[:, 1, 0] - p[:, 0, 0]) * (p[:, 2, 1] - p[:, 0, 1]) - (p[:, 1, 1] - p[:, 0, 1]) * (p[:, 2, 0] - p[:, 0, 0])
    tri[turn > 0] = tri[turn > 0][:, ::-1]
    # corners in the order of their first use, so the steps between two numbers stay small.
    order, index = np.unique(tri[np.lexsort((points[tri[:, 0]][:, 0] // 40, points[tri[:, 0]][:, 1] // 40))].ravel(), return_inverse=True)
    points = points[order]
    y = h[points[:, 1], points[:, 0]]
    y = np.where(np.abs(y) < 0.03, -0.074, y)
    steps = lambda v: np.diff(np.concatenate([[0], np.asarray(v)])).astype(int).tolist()
    lines = walls(q)
    shape = {"x": steps(points[:, 0]), "z": steps(points[:, 1]), "y": steps(np.round(y * 20)), "face": steps(index.ravel()), "origin": [WEST + 0.5, NORTH + 0.5], "terraces": lines, "rocks": blocks(h, views), "lagoon": [[round(v, 1) for v in p] for p in shore(pool, -1.8, 4)], "pans": np.round(pans, 1).tolist()}
    path = out / "ground.json"
    path.write_text(json.dumps(shape, separators=(",", ":")))
    say(len(points), "corners", len(tri), "triangles", len(lines), "walls", sum(len(l) // 2 for l in lines), "corners in walls", path.stat().st_size, "bytes")
    np.savez(data / "ground-net.npz", points=np.column_stack([points[:, 0] + WEST + 0.5, y, points[:, 1] + NORTH + 0.5]), face=index.reshape(-1, 3))

def earth():
    """three scans as tone, sun share and tint, so the game owns the colours."""
    folder = pathlib.Path(os.environ.get("SCANS", "/Volumes/Exact/cache/realism/coast/polyhaven"))
    side, strips = 256, []
    linear = lambda v: np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    # name, size of the scan in metres, depth of its relief, where the sun stands over the picture: right, up, out of it.
    low = np.array([SUN[0], -SUN[2], SUN[1]])  # the ground seen from above, north on top
    steep = np.array([-0.80, 0.27, 0.53])  # a wall with the sun from the left
    for name, size, depth, sun in (("marble_cliff_06", 8.0, 0.9, steep), ("aerial_grass_rock", 15.0, 0.5, low), ("dry_ground_rocks", 4.0, 0.16, low)):
        read = lambda kind, mode: np.asarray(Image.open(folder / name / f"{kind}.jpg").convert(mode).resize((side * 2, side * 2), Image.LANCZOS), np.float32) / 255
        colour, height = linear(read("colour", "RGB")), read("height", "L") * depth
        tone = colour @ [0.2126, 0.7152, 0.0722]
        # even out large patches, or the repeat shows.
        tone /= nd.gaussian_filter(tone, side / 3, mode="wrap") * 1.0
        warm = colour[..., 0] / np.maximum(colour[..., 2], 1e-3)
        warm = np.clip((np.log(warm) - np.log(np.median(warm))) / 1.6 + 0.5, 0, 1)
        px = size / (side * 2)
        gy, gx = np.gradient(np.pad(height, 1, mode="wrap"), px)
        gx, gy = gx[1:-1, 1:-1], gy[1:-1, 1:-1]
        n = np.stack([-gx, gy, np.ones_like(gx)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        lit = np.clip(n @ sun, 0, None) / sun[2]
        # walk towards the sun over the relief and see if something stands in the way.
        flat, clear = np.hypot(sun[0], sun[1]), np.ones_like(height)
        for k in np.unique(np.round(np.geomspace(1, depth / sun[2] * flat / px, 48))).astype(int):
            dx, dy = round(-sun[0] / flat * k), round(sun[1] / flat * k)
            over = np.roll(height, (dy, dx), (0, 1)) - height - k * px * sun[2] / flat
            clear = np.minimum(clear, np.clip(1 - over / 0.03, 0, 1))
        cell = np.stack([np.clip(tone / 2, 0, 1), np.clip(lit * clear / 2, 0, 1), warm], -1)
        cell = cell.reshape(side, 2, side, 2, 3).mean((1, 3))
        cell[..., 1] *= 0.5 / cell[..., 1].mean()
        strips.append(cell)
        say(name, "tone", cell[..., 0].mean().round(2), "share", cell[..., 1].std().round(2), "colour", colour.mean((0, 1)).round(3))
    path = out / "earth.webp"
    Image.fromarray((np.clip(np.concatenate(strips), 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=70, method=6, use_sharp_yuv=True)
    say("earth", path.stat().st_size, "bytes")

if __name__ == "__main__":
    {"shape": shape, "earth": earth}[sys.argv[1]]()
