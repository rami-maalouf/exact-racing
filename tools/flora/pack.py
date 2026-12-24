# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "OpenEXR", "embreex"]
# ///
# packs the pictures of draw.py for the game:
#   uv run tools/flora/pack.py <folder> <set>
# flora.webp: each plant from all sides under an open sky, with its outline in alpha.
# flora-sun.webp: how much more light the sun of this circuit brings to each point.
# leaves.webp: the clumps for the plants beside the road, one square under the other.
# flora.bin and flora.json: those plants as cards with their light, and a table of the kinds.
import itertools, json, pathlib, sys
import numpy as np, OpenEXR
from PIL import Image
from scipy import ndimage as nd
from scipy.optimize import linprog
import grow, forest

folder, name = pathlib.Path(sys.argv[1]), sys.argv[2]
spec = grow.sets[name]
gain = spec.get("gain", 1)  # a circuit whose ground is brighter than in nature needs brighter plants. one number, or one for each kind.
gains = lambda kind: gain.get(kind, 1) if isinstance(gain, dict) else gain
deck = pathlib.Path(__file__).resolve().parents[2] / "deck" / spec["deck"]
bearing, height = np.radians(spec["sun"])
sun = np.array([np.sin(bearing) * np.cos(height), np.cos(bearing) * np.cos(height), np.sin(height)])
luma = np.array([0.2126, 0.7152, 0.0722])
encode = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - 0.055)

def read(path):
    pixels = OpenEXR.File(str(path)).channels()["RGBA"].pixels.astype(np.float32)
    return pixels[..., :3] / np.maximum(pixels[..., 3:], 1e-4), pixels[..., 3]

def bleed(colour, alpha):
    """carry the colour of the edge outwards, so a soft edge never mixes with black."""
    near = nd.distance_transform_edt(alpha < 0.5, return_distances=False, return_indices=True)
    return colour[tuple(near)]

def waxed(colour):
    """leaves with a skin that shines a little, so that their green is softer. flowers and wood stay as they are."""
    if "wax" not in spec: return colour
    wax = spec["wax"] * (colour[..., 1:2] > colour[..., :1] * 0.9)
    return colour * (1 - wax) + (colour @ luma)[..., None] * [0.96, 1.0, 0.94] * wax

# --- the plants from all sides
PAD, WIDE = 3, 1024

def rim(alpha):
    """the first and the last leaf in each row of a picture, from the ground up."""
    shown = ((alpha > 0.5) | (nd.gaussian_filter(alpha, 2) > 0.3))[::-1]
    rows = np.nonzero(shown.any(1))[0]
    return rows, shown[rows].argmax(1), shown.shape[1] - shown[rows, ::-1].argmax(1)

def core(alpha):
    """the longest part of each row that is full of leaves."""
    full = nd.gaussian_filter(alpha, 5)[::-1] > 0.36
    rows = np.nonzero(full.any(1))[0]
    runs = [max(np.split(x, np.nonzero(np.diff(x) > 1)[0] + 1), key=len) for x in (np.nonzero(full[y])[0] for y in rows)]
    return rows, nd.maximum_filter1d([r[0] for r in runs], 3), nd.minimum_filter1d([r[-1] + 1 for r in runs], 3)

CUT = 12  # a leaf that sticks out of the rim costs as much as this many empty points inside.

def shape(views, inside):
    """a shape for each view of a plant, from four levels with a left and a right end. the core is the largest one inside
    of the leaves, and the rim is the smallest one around them. all views have the same levels, so that two of them can mix."""
    size, best = views[0].shape, (-np.inf, np.zeros(4), np.zeros((len(views), 8)))
    parts = [(core if inside else rim)(alpha) for alpha in views]
    if min(len(rows) for rows, *_ in parts) > 5:
        low, top = (f(rows[k] for rows, *_ in parts) for f, k in (((max, 0), (min, -1)) if inside else ((min, 0), (max, -1))))
        for levels in itertools.combinations(np.unique(np.linspace(low, top, 9 if inside else 13).astype(int)), 4):
            if not inside and (levels[0], levels[3]) != (low, top): continue
            area, ends = 0, []
            for rows, left, right in parts:
                mine = (rows >= levels[0]) & (rows <= levels[3])
                share = np.stack([np.interp(rows[mine], levels, one) for one in np.eye(4)], 1)
                none, wide, over = np.zeros_like(share), np.concatenate([-share.sum(0), share.sum(0)]), -np.eye(len(share))
                if inside: found = linprog(-wide, np.block([[-share, none], [none, share], [np.eye(4), -np.eye(4)]]), np.concatenate([-left[mine], right[mine], np.zeros(4)]), bounds=(None, None))
                else: found = linprog(np.concatenate([wide, np.full(2 * len(share), CUT)]), np.block([[share, none, over, 0 * over], [none, -share, 0 * over, over]]), np.concatenate([left[mine], -right[mine]]), bounds=[(None, None)] * 8 + [(0, None)] * (2 * len(share)))
                if not found.success: break
                area -= found.fun; ends.append(found.x[:8])
            if len(ends) == len(parts) and area > best[0]: best = area, np.array(levels) + 0.5, np.array(ends)
    return np.round(best[1] / size[0], 3).tolist(), np.round(best[2].reshape(-1, 2, 4) / size[1] * 2 - 1, 3).tolist()

cells, table, mean, outline = [], {}, {}, {}
for kind, (views, tall) in spec["kinds"].items():
    half, high, _ = np.load(folder / f"{kind}.npy")
    shots, bounds = [], []
    for view in range(views):
        (sky, alpha), (lit, _) = (read(folder / f"{kind}-{view}-{light}.exr") for light in ("sky", "sun"))
        across = np.nonzero(alpha.max(0) > 0.05)[0]
        bounds.append((across[0], across[-1] + 1)); shots.append((waxed(sky) * gains(kind), lit * gains(kind), alpha))
    scale = shots[0][0].shape[0] / high  # pixels to a metre
    middle = shots[0][0].shape[1] / 2
    reach = max(b - a for a, b in bounds) / 2 / scale
    outline[kind] = []
    for tint, _, alpha in shots:
        # only the leaves. the limbs below them are not a part of the crown.
        row, column = np.nonzero((alpha > 0.5) & (tint[..., 1] > tint[..., 0]))
        outline[kind].append(np.stack([(column + 0.5 - middle) / scale, high - (row + 0.5) / scale], 1))
    size = (round(reach * 2 * tall / high) + 2 * PAD, tall + 2 * PAD)
    rows = []
    total = [np.zeros(3), np.zeros(3), 0]
    for view, (sky, lit, alpha) in enumerate(shots):
        shift = (sum(bounds[view]) / 2 - middle) / scale
        # sample the picture so that its middle is the middle of the plant in this view.
        x = middle + (shift + ((np.arange(size[0]) + 0.5) / size[0] - 0.5) * 2 * reach * size[0] / (size[0] - 2 * PAD)) * scale - 0.5
        y = (np.arange(size[1]) + 0.5 - PAD) / tall * shots[0][0].shape[0] - 0.5
        blur = max(shots[0][0].shape[0] / tall / 2.2, 0.01)
        soft = lambda plane: nd.map_coordinates(nd.gaussian_filter(plane, blur), np.meshgrid(y, x, indexing="ij"), order=1, mode="constant")
        a = np.clip(soft(alpha), 0, 1)
        flat = np.maximum(a, 1e-3)[..., None]
        colour, shine = (np.stack([soft(p[..., c] * alpha) for c in range(3)], -1) / flat for p in (sky, lit))
        solid = a > 0.5
        total[0] += colour[solid].sum(0); total[1] += shine[solid].sum(0); total[2] += solid.sum()
        share = (shine @ luma) / np.maximum(colour @ luma, 2e-3)
        rows.append([len(cells), round(float(shift / high), 4)])
        cells.append((size, bleed(colour, a), bleed(share, a), a))
    mean[kind] = total[0] / total[2], total[1] / total[2]
    table[kind] = {"views": rows, "wide": round(float(reach / high), 4), "size": size}
order = sorted(range(len(cells)), key=lambda i: -cells[i][0][1])
x = y = shelf = 0
spots = {}
for i in order:
    w, h = cells[i][0]
    if x + w > WIDE: x, y, shelf = 0, y + shelf, 0
    spots[i] = (x, y); x += w; shelf = max(shelf, h)
tall = y + shelf
sheet, shine, cover = np.zeros((tall, WIDE, 3)), np.zeros((tall, WIDE)), np.zeros((tall, WIDE))
for i, (size, colour, share, a) in enumerate(cells):
    at = np.s_[spots[i][1]:spots[i][1] + size[1], spots[i][0]:spots[i][0] + size[0]]
    sheet[at], shine[at], cover[at] = colour, share, a
strong = float(np.percentile(shine[cover > 0.5], 99.3))
byte = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(np.dstack([byte(encode(sheet)), byte(cover)])).save(deck / "flora.webp", quality=74, method=6, alpha_quality=70, exact=True)
Image.fromarray(byte(np.sqrt(np.clip(shine / strong, 0, 1)))).convert("RGB").save(deck / "flora-sun.webp", quality=62, method=6)

# --- the squares of leaves and bark
side, strip, layers = spec["leaf"], [], []
asked = list(dict.fromkeys(l for k in spec["kinds"] if k in grow.dresses for l in grow.dresses[k](grow.kinds[k]()).layers))
tone = {}
for layer in asked:
    colour, alpha = read(folder / f"clump-{layer}-0-sky.exr"); colour = colour * gains("leaf")
    step = alpha.shape[0] // side
    pool = lambda plane: plane[: side * step, : side * step].reshape(side, step, side, step, -1).mean((1, 3))
    a = pool(alpha[..., None])[..., 0]
    c = waxed(bleed(pool(colour * alpha[..., None]) / np.maximum(a, 1e-3)[..., None], a))
    tone[layer] = c[a > 0.5].mean(0)
    strip.append(np.dstack([byte(encode(c)), byte(a)])); layers.append(layer)
wears = {kind: grow.skins.get(kind, "bark") for kind in spec["kinds"] if kind in grow.dresses}
for layer in dict.fromkeys(wears.values()):
    c = grow.barks[layer](side)
    tone[layer] = ((c + 0.055) / 1.055).__pow__(2.4).mean((0, 1))
    strip.append(np.dstack([byte(c), np.full((side, side), 255, np.uint8)])); layers.append(layer)
Image.fromarray(np.concatenate(strip)).save(deck / "leaves.webp", quality=72, method=6, alpha_quality=60, exact=True)

# --- the plants beside the road, with the light on every corner
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
def light(faces, place, rays=40, beams=10):
    """open sky and sun for points between leaves. a leaf lets a quarter of the light pass."""
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, np.concatenate([faces[:, [0, 1, 2]], faces[:, [0, 2, 3]]]).astype(np.float32))
    dice = np.random.default_rng(1)
    def through(origin, way):
        left = np.ones(len(origin)); start = origin.copy()
        for _ in range(4):
            hit = scene.run(start.astype(np.float32), way.astype(np.float32), query="INTERSECT", output=True)
            found = hit["primID"] >= 0
            left[found] *= 0.25
            start = np.where(found[:, None], start + way * (np.where(found, hit["tfar"], 0) + 0.02)[:, None], start + way * 500)
        return left
    open_, bright = np.zeros(len(place)), np.zeros(len(place))
    for k in range(rays):
        z = 1 - 2 * (k + 0.5) / rays; a = k * grow.GOLDEN; r = np.sqrt(1 - z * z)
        way = np.tile([np.cos(a) * r, np.sin(a) * r, z], (len(place), 1))
        open_ += through(place + dice.normal(0, 0.06, place.shape), way) * (1 if z > 0 else 0.3)
    for k in range(beams): bright += through(place + dice.normal(0, 0.12, place.shape), np.tile(sun, (len(place), 1)))
    return open_ / rays / 0.65, bright / beams

def fitted(corners, coords, look, views, h):
    """the same leaves, moved so that they cover the sky as in the pictures of the plant."""
    s = (np.arange(9) + 0.5) / 9
    u, v = (g.ravel() for g in np.meshgrid(s, s))
    share = np.stack([(1 - u) * (1 - v), u * (1 - v), u * v, (1 - u) * v], 1)
    at = (np.einsum("pc,qcd->qpd", share, coords) % 1 * side).astype(int)
    shown = np.stack([s[..., 3] for s in strip])[look[:, None], at[..., 1], at[..., 0]] > 90
    place = np.einsum("pc,qcd->qpd", share, corners)[shown]
    foot = np.percentile(place[:, 2], 1)
    def spread(points):
        """the middle and the width of the covered squares, a fortieth of the plant each."""
        covered = np.unique(np.floor(points[points[:, 1] > foot] / h * 40), axis=0) * h / 40
        return *covered.mean(0), *covered.std(0)
    mine = np.array([spread(np.stack([place[:, :2] @ [np.cos(a), np.sin(a)], place[:, 2]], 1)) for a in np.arange(8) * np.pi / 4]).mean(0)
    asked = np.array([spread(view) for view in views]).mean(0)
    grown = asked[[2, 2, 3]] / mine[[2, 2, 3]]
    return corners * grown + [0, 0, asked[1] - mine[1] * grown[2]], grown

data, kinds, crowns = [], {}, {}
first = 0
for kind in spec["kinds"]:
    plant = grow.kinds[kind]()
    # the same height as in the pictures, from the ground to the highest leaf.
    h = float(np.load(folder / f"{kind}.npy")[1])
    crowns[kind] = [[round(float(v / h), 4) for v in pad] for pad in plant.pads]
    if kind not in grow.dresses: continue
    dress = grow.dresses[kind](plant)
    corners, coords = np.concatenate(dress.corners), np.concatenate(dress.coords)
    look = np.array([layers.index(l) for l in dress.layers])
    corners, grown = fitted(corners, coords, look, outline[kind], h)
    print(f"{kind}: the crown grows by {grown[0]:.2f} across and {grown[2]:.2f} up")
    # wood: a round trunk, four sides for limbs, and a cross of ribbons for what is thinner than a hand.
    wood = [], [], []
    for line, radius, _ in getattr(plant, "bare", plant.tubes):
        thick = radius.max() / h
        sides, steps = (8, 9) if thick > 0.02 else (4, 3) if thick > 0.009 else (2, 1)
        pick = np.round(np.linspace(0, len(line) - 1, min(steps, len(line) - 1) + 1)).astype(int)
        thin = grow.Plant(0, h); thin.tube(line[pick], radius[pick])
        if sides > 2: faces, _, uv = thin.wood(sides)
        else:
            along = grow.unit(line[pick][1:] - line[pick][:-1]); u = grow.unit(np.cross(along, [0.2, 0.3, 0.9])) * radius[pick].mean() * 1.6
            faces = np.stack([line[pick][:-1] - u, line[pick][:-1] + u, line[pick][1:] + u, line[pick][1:] - u], 1); uv = np.tile([[0, 0], [1, 0], [1, 1], [0, 1]], (len(faces), 1, 1)).astype(float)
        wood[0].append(faces); wood[1].append(np.stack([uv[..., 0], uv[..., 1] * (0.8 if kind != "palm" else 0.5)], -1)); wood[2].append(np.full(len(faces), layers.index(wears[kind])))
    trunk, wrap, skin = (np.concatenate(w) if w else np.zeros((0, 4, d)[:n]) for w, d, n in zip(wood, (3, 2, 0), (3, 3, 1)))
    leaves, _ = grow.faces(plant)
    blockers = np.concatenate([leaves, plant.wood(8)[0]]) if len(plant.tubes) else leaves
    inner = corners * 0.72 + corners.mean(1, keepdims=True) * 0.28
    sky, bright = light(blockers, inner.reshape(-1, 3))
    # as bright on the whole as the picture of the same plant from afar.
    own = tone[dress.layers[0]] @ luma
    sky *= (mean[kind][0] @ luma) / (own * sky.mean()); bright *= (mean[kind][1] @ luma) / (own * bright.mean())
    # an open crown loses more light between its leaves than the pictures of the leaves know.
    if kind == "palm": sky, bright = sky * 1.2, bright * 1.45
    if len(trunk):
        n = grow.unit(np.cross(trunk[:, 1] - trunk[:, 0], trunk[:, 3] - trunk[:, 0]))
        out = np.repeat(n[:, None], 4, 1).reshape(-1, 3)
        wood_sky, wood_sun = light(blockers, trunk.reshape(-1, 3) + out * 0.12)
        sky = np.concatenate([sky, wood_sky * 0.8]); bright = np.concatenate([bright, wood_sun * np.clip(np.where(np.abs(out @ sun) > 0, out @ sun, 0), 0, 1)])
        corners, coords, look = np.concatenate([corners, trunk]), np.concatenate([coords, wrap]), np.concatenate([look, skin])
    count = len(corners)
    place = corners.reshape(-1, 3) / h  # of a plant that is one metre high: x east, y up, z south
    row = np.zeros(count * 4, dtype=[("place", "<i2", 3), ("coord", "u1", 2), ("layer", "u1"), ("sky", "u1"), ("sun", "u1"), ("leaf", "u1")])
    row["place"] = np.round(np.stack([place[:, 0], place[:, 2], -place[:, 1]], 1) * 16000)
    uv = coords.reshape(-1, 2)
    base = np.repeat(np.floor(uv.reshape(-1, 4, 2).min(1)), 4, 0) * [1, 1]
    row["coord"] = np.clip(np.round((uv - base) * 127), 0, 255)
    row["layer"], row["sky"], row["sun"] = np.repeat(look, 4), np.clip(sky * 100, 0, 255), np.clip(bright * 50, 0, 255)
    row["leaf"] = np.repeat(look < len(asked), 4) * 255
    data.append(row.tobytes()); kinds[kind] = [first, count]; first += count
(deck / "flora.bin").write_bytes(b"".join(data))
rows = {}
for kind, t in table.items():
    views = t["views"]
    if len(views) == 5: views = views + [[views[8 - k][0], views[8 - k][1], -1] for k in (5, 6, 7)]
    # the levels of the rim and of the core, then for each view their left and right ends.
    pictures = sorted({i for i, *_ in views}); alphas = [cells[i][3] for i in pictures]
    (high, wide), (low, slim) = shape(alphas, False), shape(alphas, True)
    strips = [high, low] + [ends for i, *_ in views for ends in wide[pictures.index(i)] + slim[pictures.index(i)]]
    rows[kind] = {"views": [[round(spots[i][0] / WIDE, 5), round(spots[i][1] / tall, 5), shift, flip[0] if flip else 1] for i, shift, *flip in views], "cell": [round((t["size"][0]) / WIDE, 5), round(t["size"][1] / tall, 5), round(t["wide"] * t["size"][0] / (t["size"][0] - 2 * PAD), 4), round(PAD / t["size"][1], 5)], "strips": strips, "near": kinds.get(kind)}
# light that comes through a leaf is yellower than light that it sends back.
warm = np.sum([mean[k][1] for k in kinds], 0) / np.sum([mean[k][0] for k in kinds], 0)
(deck / "flora.json").write_text(json.dumps({"sun": round(strong, 3), "warm": np.round(warm / (warm @ luma), 3).tolist(), "through": spec.get("through", (0, 0, 0)), "bearing": spec["sun"][0], "leaf": side, "layers": len(layers), "kinds": rows}, separators=(",", ":")))
(folder / "crowns.json").write_text(json.dumps(crowns))
for f in ("flora.webp", "flora-sun.webp", "leaves.webp", "flora.bin", "flora.json"): print(f, (deck / f).stat().st_size)
print("sheet", WIDE, tall, "sun up to", round(strong, 2), {k: v[1] for k, v in kinds.items()})
