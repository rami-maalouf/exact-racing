# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "scikit-image", "fast-simplification", "xatlas", "embreex"]
# ///
# makes the people who watch the races, for all circuits:
#   uv run tools/crowd/make.py <library> <numbers> [sheet.jpg]
# library: the microsoft rocketbox avatars (mit). numbers: what read.py made of them. deck/crowd/ gets one picture for all skins and clothes (people.webp),
# the bodies with their movements (people.bin) and a table (people.json).
# clothes are grey in the picture and marked in its alpha, so each person gets own colours.
import json, pathlib, sys
import xatlas
from body import *

library, folder = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
deck = pathlib.Path(__file__).resolve().parents[2] / "deck/crowd"
SKIN, EXTRA = 612, 70  # triangles of a body, and of what it wears or holds
SWATCH = 12

# who does what: body, movement, first second, seconds, frames, and what they wear or hold.
people = {
    "stand": [
        ("Female_Adult_02", "f_idle_look_around_01", 0.5, 3.5, 8, "hat"),
        ("Male_Adult_01", "m_idle_neutral_02", 0, 3, 5, "cap"),
        ("Female_Adult_17", "f_gestic_talk_relaxed_01", 0.8, 2.6, 10, ""),
        ("Male_Adult_08", "m_gestic_listen_neutral_01", 0, 3, 6, ""),
        ("Female_Party_02", "f_idle_waiting_01", 0.5, 3, 6, "hat"),
        ("Male_Adult_14", "m_idle_look_around_03", 0.5, 3.5, 8, "hat"),
        ("Female_Adult_01", "f_take_picture", 1.6, 1.5, 4, "camera"),
        ("Male_Adult_11", "m_gestic_talk_neutral_02", 0.6, 2.6, 10, "cap"),
        ("Female_Adult_03", "f_idle_neutral_02", 0, 3, 5, ""),
        ("Female_Child_01", "f_idle_shake_leg_01", 0.5, 2.5, 8, ""),
        ("Male_Adult_06", "m_take_picture", 1.6, 1.5, 4, "camera"),
        ("Female_Adult_08", "f_gestic_laugh_low", 0.5, 2, 8, ""),
    ],
    "sit": [
        ("Female_Adult_02", "f_sit_chair_idle_relaxed_01", 1, 3, 5, "hat"),
        ("Male_Adult_14", "m_sit_chair_idle_neutral_01", 1, 3, 5, "hat"),
        ("Female_Adult_03", "f_sit_chair_idle_look_around", 1, 3.5, 7, ""),
        ("Male_Adult_11", "m_sit_chair_idle_relaxed_01", 1, 3, 5, "cap"),
        ("Female_Adult_08", "f_sit_table_idle_relaxed_01", 1, 3, 5, ""),
        ("Male_Adult_06", "m_sit_chair_idle_look_around", 1, 3.5, 7, ""),
        ("Female_Party_02", "f_sit_chair_idle_neutral_01", 1, 3, 5, "hat"),
        ("Male_Adult_01", "m_sit_table_idle_neutral_01", 1, 3, 5, "cap"),
    ],
    # what the others do when a car comes: the same body in the same clothes. the last three wave a flag or both arms all the time.
    "cheer": [
        ("Female_Adult_02", "f_wave_01", None, 0.9, 9, "hat"),
        ("Male_Adult_14", "m_wave_01", None, 0.9, 9, "hat both"),
        ("Female_Adult_03", "f_wave_02", None, 0.9, 9, "both"),
        ("Male_Adult_11", "m_wave_02", None, 0.9, 9, "cap"),
        ("Female_Adult_08", "f_wave_01", None, 0.9, 9, "both"),
        ("Male_Adult_06", "m_wave_01", None, 0.9, 9, ""),
        ("Female_Party_02", "f_wave_02", None, 0.9, 9, "hat"),
        ("Male_Adult_01", "m_wave_02", None, 0.9, 9, "cap both"),
        ("Female_Adult_17", "f_wave_01", None, 0.9, 9, "both"),
        ("Male_Adult_08", "m_wave_01", None, 0.9, 9, "both"),
        ("Female_Child_01", "f_wave_01", None, 0.9, 9, "both"),
        ("Female_Child_01", "f_wave_02", None, 0.9, 9, "flag"),
        ("Male_Adult_11", "m_wave_01", None, 0.9, 9, "flag"),
        ("Female_Adult_01", "f_wave_01", None, 0.9, 9, "flag"),
    ],
    "walk": [
        ("Female_Adult_17", "f_walk_stroll_01", 0, 0, 12, ""),
        ("Male_Adult_08", "m_walk_neutral_01", 0, 0, 12, ""),
        ("Female_Adult_03", "f_walk_neutral_02", 0, 0, 12, "hat"),
        ("Male_Adult_01", "m_walk_slow_01", 0, 0, 12, "cap"),
    ],
}
# the skin of one body has more shades than that of the others, and one shirt has a print.
SHADES, PLAIN = {"Female_Party_02": 0.2, "Female_Adult_03": 0.14}, {"Female_Adult_08"}
PARENT = {b: "Pelvis" for b in BONES} | {"Spine1": "Spine", "Spine2": "Spine1", "Neck": "Spine2", "Head": "Neck"}
for s in "LR": PARENT |= {f"{s} Clavicle": "Spine2", f"{s} UpperArm": f"{s} Clavicle", f"{s} Forearm": f"{s} UpperArm", f"{s} Hand": f"{s} Forearm", f"{s} Calf": f"{s} Thigh", f"{s} Foot": f"{s} Calf"}
at_bone = BONES.index
encode = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-6) ** (1 / 2.4) - 0.055)
luma = np.array([0.2126, 0.7152, 0.0722])

def times(a, b):
    w, v, x, u = a[..., :1], a[..., 1:], b[..., :1], b[..., 1:]
    return np.concatenate([w * x - (v * u).sum(-1, keepdims=True), w * u + x * v + np.cross(v, u)], -1)
def turned(q, v): return v + 2 * np.cross(q[..., 1:], np.cross(q[..., 1:], v) + q[..., :1] * v)
back = lambda q: q * [1, -1, -1, -1]
area = lambda t: (t[..., 1, 0] - t[..., 0, 0]) * (t[..., 2, 1] - t[..., 0, 1]) - (t[..., 1, 1] - t[..., 0, 1]) * (t[..., 2, 0] - t[..., 0, 0])

# --- the bodies
names = list(dict.fromkeys(row[0] for group in people.values() for row in group))
bodies, atlas = {}, xatlas.Atlas()
for name in names:
    b = bodies[name] = Body(library, folder, name)
    b.low, b.tri, b.way, weights = b.shell(SKIN)
    best = np.argsort(-weights, 1)[:, :2]; w = np.take_along_axis(weights, best, 1); w /= w.sum(1, keepdims=True)
    b.pair, b.share = best, w[:, 0]
    # a face gets more of the picture than a trouser leg.
    skull = b.joint[at_bone("Head")]; near = np.exp(-(np.linalg.norm(b.low - skull - [0, 0.08, 0], axis=1) / 0.2) ** 4)
    atlas.add_mesh(((b.low - skull) * (1 + 0.55 * near[:, None])).astype(np.float32), b.tri.astype(np.uint32), b.way.astype(np.float32))
chart, pack = xatlas.ChartOptions(), xatlas.PackOptions()
chart.max_cost, chart.max_iterations, chart.normal_deviation_weight, chart.roundness_weight = 16, 6, 0.7, 0.02
pack.padding, pack.texels_per_unit, pack.bruteForce, pack.create_image = 2, 100, True, False
atlas.generate(chart, pack)
WIDE, tall = atlas.width, atlas.height + SWATCH
picture, marked = np.zeros((tall, WIDE, 3)), np.zeros((tall, WIDE))
filled = np.zeros((tall, WIDE), bool)
print("picture", WIDE, tall, "charts", atlas.chart_count, "use", round(atlas.utilization, 2))

for i, name in enumerate(names):
    b = bodies[name]
    source, tri, uv = atlas[i]
    b.low, b.way, b.pair, b.share, b.tri = b.low[source], b.way[source], b.pair[source], b.share[source], tri.astype(int)
    b.coord = uv * [1, atlas.height / tall]
    spot = b.coord * [WIDE, tall]
    texel, face, share = [], [], []
    for f, corner in enumerate(spot[b.tri]):
        low, high = np.floor(corner.min(0)).astype(int) - 1, np.ceil(corner.max(0)).astype(int) + 1
        x, y = (g.ravel() for g in np.meshgrid(np.arange(low[0], high[0]), np.arange(low[1], high[1])))
        e = np.linalg.inv(np.vstack([corner.T, np.ones(3)])) @ np.stack([x + 0.5, y + 0.5, np.ones(len(x))]) if abs(area(corner)) > 1e-6 else -np.ones((3, len(x)))
        mine = (e > -0.02).all(0) & (x >= 0) & (y >= 0) & (x < WIDE) & (y < atlas.height)
        texel.append(np.stack([y, x], 1)[mine]); face.append(np.full(mine.sum(), f)); share.append(np.clip(e.T[mine], 0, 1))
    texel, face, share = map(np.concatenate, (texel, face, share))
    share /= share.sum(1, keepdims=True)
    # nine looks for each point of the picture.
    colour, votes = np.zeros((len(face), 3)), []
    a, c, d = (b.low[b.tri[face]][:, k] for k in range(3))
    size = np.sqrt(np.linalg.norm(np.cross(c - a, d - a), axis=1) / np.maximum(np.abs(area(spot[b.tri[face]])), 1e-6))
    place, way = np.einsum("nk,nkd->nd", share, b.low[b.tri[face]]), unit(np.einsum("nk,nkd->nd", share, b.way[b.tri[face]]))
    side = unit(np.cross(way, [0.3, 0.9, 0.2])); other = np.cross(way, side)
    for dx in (-0.33, 0, 0.33):
        for dy in (-0.33, 0, 0.33):
            seen, original = b.paint(place + (side * dx + other * dy) * size[:, None], way)
            colour += seen / 9; votes.append(original)
    # skin has the hue of the hands. what else lies on the body is cloth, but not a shoe.
    split = lambda c: np.stack([(c[..., 0] - c[..., 1]) / (c.sum(-1) + 1e-3), (c[..., 1] - c[..., 2]) / (c.sum(-1) + 1e-3)], -1)
    held = b.weights[:, [at_bone("L Hand"), at_bone("R Hand")]].sum(1)[b.faces].min(1) > 0.8
    third = np.full((held.sum(), 3), 1 / 3)
    tone = np.median(split(b.sample(np.nonzero(held)[0], third)[:, :3]), 0)
    bare = np.zeros(len(face))
    for original in votes:
        middle = split(b.sample(original, np.full((len(original), 3), 1 / 3))[:, :3])
        bare += (np.linalg.norm(split(colour) - tone, axis=1) < SHADES.get(name, 0.075)) | (b.part[original] != 0)
    bare /= 9
    feet = b.weights[:, [at_bone("L Foot"), at_bone("R Foot")]].sum(1)[b.faces].mean(1) > 0.5
    shod = np.mean([feet[original] for original in votes], 0) > 0.5
    # the hem of the trousers moves with the foot, but it has the colour of the trousers.
    leg = split(colour[(bare < 0.5) & ~shod & (place[:, 1] > 0.12) & (place[:, 1] < 0.4)])
    if len(leg) > 200: shod &= np.linalg.norm(split(colour) - np.median(leg, 0), axis=1) > 0.07
    cloth = (bare < 0.5) & ~shod
    _, near = cKDTree(place).query(place, 9); cloth = cloth[near].mean(1) > 0.5
    # the waist: the height that parts the clothes into two of different colour.
    light, hue = colour @ luma, split(colour)
    kind = np.c_[np.cbrt(light) * 2, hue * 3]
    best = max(np.arange(0.62, 1.2, 0.01) * (b.joint[0][1] / 0.92), key=lambda y: (lambda up, down: -1 if min(len(up), len(down)) < 200 else len(up) * len(down) * np.sum((up.mean(0) - down.mean(0)) ** 2))(kind[cloth & (place[:, 1] > y)], kind[cloth & (place[:, 1] <= y)]))
    b.waist = float(best)
    for half in (place[:, 1] > best, place[:, 1] <= best):
        mine = cloth & half
        if not mine.any(): continue
        grey = np.clip(light[mine] / np.median(light[mine]), 0.05, 2.4) ** 0.85
        if name in PLAIN: grey = np.median(grey[cKDTree(place[mine]).query(place[mine], 160)[1]], 1)
        colour[mine] = (grey * 0.4)[:, None]
    picture[tuple(texel.T)], marked[tuple(texel.T)], filled[tuple(texel.T)] = colour, cloth, True
    print(f"{name}: waist {best:.2f} cloth {cloth.mean():.2f} points {len(b.low)}")
near = nd.distance_transform_edt(~filled, return_distances=False, return_indices=True)
picture, marked = picture[tuple(near)], marked[tuple(near)]
swatches = {"straw": (0.62, 0.45, 0.22), "band": (0.09, 0.08, 0.08), "white": (0.75, 0.74, 0.7), "coral": (0.68, 0.09, 0.05), "dark": (0.02, 0.021, 0.024), "teal": (0.05, 0.3, 0.32)}
dab = {}
for i, (key, value) in enumerate(swatches.items()):
    picture[-SWATCH:, i * 40 : i * 40 + 40], marked[-SWATCH:, i * 40 : i * 40 + 40] = value, 0
    dab[key] = np.array([(i * 40 + 20) / WIDE, 1 - SWATCH / 2 / tall])

# --- movements: for each frame the turn and the shift of each bone
def moves(body, clip, start, seconds, frames, walk):
    file = np.load(folder / f"{clip}.npz")
    many, fps = file["pose"], float(file["rate"])
    leg = lambda j: sum(np.linalg.norm(j[at_bone(a)] - j[at_bone(c)]) for a, c in (("L Thigh", "L Calf"), ("L Calf", "L Foot")))
    grown = leg(body.joint) / leg(many[0, :, 4:])
    pelvis = many[:, 0, 4:] * grown
    speed = 0
    if walk:
        # one full step of both legs: the second time that the frame looks like the first.
        looks = np.linalg.norm(many[..., :4] - many[:1, :, :4], axis=(1, 2)); looks[: round(fps * 0.6)] = 9
        period = int(looks[: round(fps * 1.7)].argmin())
        speed = (pelvis[period] - pelvis[0])[2] / period * fps
        pelvis = pelvis - np.arange(len(pelvis))[:, None] * (pelvis[period] - pelvis[0]) / period * [1, 0, 1]
        when = np.arange(frames) / frames * period
        rate = frames / period * fps
    else:
        if start is None:
            hand, window = many[:, at_bone("R Hand"), 5], round(seconds * fps)
            start = np.argmax(np.convolve(hand, np.ones(window) / window, "valid")) / fps
        when = np.minimum((start + np.arange(frames) / (frames - 1) * seconds) * fps, len(many) - 1.001)
        rate = (frames - 1) / seconds
    i = np.floor(when).astype(int); f = (when - i)[:, None]
    j = np.minimum(i + 1, len(many) - 1)
    q = unit(many[i, :, :4] * (1 - f[..., None]) + many[j, :, :4] * np.where((many[i, :, :4] * many[j, :, :4]).sum(-1, keepdims=True) < 0, -1, 1) * f[..., None])
    hip = pelvis[i] * (1 - f) + pelvis[j] * f
    turn = times(q, np.broadcast_to(back(body.turn), q.shape))
    place = np.zeros((frames, len(BONES), 3)); place[:, 0] = hip - [hip[:, 0].mean(), 0, hip[:, 2].mean()]
    for b, name in enumerate(BONES[1:], 1):
        p = at_bone(PARENT[name]); place[:, b] = place[:, p] + turned(turn[:, p], body.joint[b] - body.joint[p])
    return turn, place, rate, speed

def both_arms(body, turn, place):
    """the left arm does what the right arm does."""
    for part in ("Clavicle", "UpperArm", "Forearm", "Hand"):
        turn[:, at_bone("L " + part)] = turn[:, at_bone("R " + part)] * [1, 1, -1, -1]
    for name in BONES[1:]:
        b, p = at_bone(name), at_bone(PARENT[name]); place[:, b] = place[:, p] + turned(turn[:, p], body.joint[b] - body.joint[p])

def skinned(at, pair, share, turn, shift):
    w = np.stack([share, 1 - share], 1)[..., None]
    return (w * (turned(turn[pair], at[:, None]) + shift[pair])).sum(1)

# --- hats, caps, cameras and flags, in the space of the body before it moves
def ring(middle, radius, height, sides=8, deep=1.0):
    a = np.arange(sides) / sides * 2 * np.pi
    return np.stack([middle[0] + np.cos(a) * radius, np.full(sides, height), middle[2] + np.sin(a) * radius * deep], 1)
def between(low, high):
    n = len(low); k = np.arange(n); m = (k + 1) % n
    return np.concatenate([np.stack([low[k], high[k], high[m]], 1), np.stack([low[k], high[m], low[m]], 1)])
def lid(edge, up=True):
    f = np.stack([np.repeat(edge[:1], len(edge) - 2, 0), edge[2:], edge[1:-1]], 1)
    return f if up else f[:, ::-1]
def box(middle, x, y, z):
    s = np.array([[a, b, c] for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]); p = middle + s[:, :1] * x + s[:, 1:2] * y + s[:, 2:] * z
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    f = np.concatenate([p[[[a, b, c], [a, c, d]]] for a, b, c, d in quads])
    n = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0]); wrong = np.einsum("nd,nd->n", n, f.mean(1) - middle) < 0
    f[wrong] = f[wrong][:, ::-1]; return f

def extra(body, what, turn, shift, joints):
    """triangles, the bone that carries them and their colour."""
    top = body.low[:, 1].max(); skull = body.low[body.low[:, 1] > top - 0.13]
    middle, r = (skull.min(0) + skull.max(0)) / 2, np.ptp(skull[:, 0]) / 2
    deep = np.ptp(skull[:, 2]) / 2 / r
    def held(faces, bone):
        b = at_bone(bone); return turned(back(turn[b]), faces - shift[b])
    if what == "hat":
        inner, rim = ring(middle, r * 1.04, top - 0.075, deep=deep), ring(middle, r + 0.085, top - 0.1, deep=1.05)
        crown = ring(middle, r * 0.9, top + 0.025, deep=deep)
        return [(between(rim, inner), "Head", "straw"), (between(rim, inner)[:, ::-1], "Head", "straw"), (between(inner, crown), "Head", "straw"), (lid(crown), "Head", "straw")]
    if what == "cap":
        low, high = ring(middle, r * 1.07, top - 0.08, deep=deep), ring(middle, r * 0.8, top - 0.004, deep=deep)
        front = np.array([[middle[0] - r * 0.8, top - 0.075, middle[2] + r * 0.75], [middle[0] - r * 0.5, top - 0.095, middle[2] + r * deep + 0.075], [middle[0] + r * 0.5, top - 0.095, middle[2] + r * deep + 0.075], [middle[0] + r * 0.8, top - 0.075, middle[2] + r * 0.75]])
        shade = np.stack([front[[0, 1, 2]], front[[0, 2, 3]]])
        return [(between(low, high), "Head", "white"), (lid(high), "Head", "white"), (np.concatenate([shade, shade[:, ::-1]]), "Head", "white")]
    if what == "camera":
        l, r_ = (joints[at_bone(s + " Hand")] + unit(joints[at_bone(s + " Hand")] - joints[at_bone(s + " Forearm")]) * 0.09 for s in "LR")
        nose = (l + r_) / 2
        x = unit(np.array([l[0] - r_[0], 0, l[2] - r_[2]])); z = np.cross(x, [0, 1, 0])
        if z[2] < 0: z = -z
        return [(held(box(nose, x * 0.065, np.array([0, 0.042, 0]), z * 0.03), "R Hand"), "R Hand", "dark"), (held(box(nose + z * 0.065, x * 0.03, np.array([0, 0.03, 0]), z * 0.04), "R Hand"), "R Hand", "dark")]
    if what == "flag":
        fist = joints[at_bone("R Hand")]; up = unit(fist - joints[at_bone("R Forearm")] + [0, 0.35, 0]); base = fist + up * 0.05
        x = unit(np.cross(up, [0, 0, 1])); z = np.cross(x, up)
        stick = box(base + up * 0.22, x * 0.006, up * 0.3, z * 0.006)
        cloth = [base + up * (0.5 - 0.24 * v) + x * (0.33 * u) + z * (0.05 * np.sin(u * 3)) for v in (0, 1) for u in (0, 0.5, 1)]
        f = np.array([[cloth[a] for a in t] for t in ((0, 3, 4), (0, 4, 1), (1, 4, 5), (1, 5, 2))])
        return [(held(stick, "R Hand"), "R Hand", "white"), (held(np.concatenate([f, f[:, ::-1]]), "R Hand"), "R Hand", "coral")]
    return []

def eight(n):
    """a direction in two bytes: the faces of a double pyramid, folded flat."""
    p = n / np.abs(n).sum(-1, keepdims=True); f = np.where(p[:, 2:] < 0, (1 - np.abs(p[:, 1::-1])) * np.where(p[:, :2] < 0, -1, 1), p[:, :2])
    return np.round(f * 127).astype(np.int8)

row = np.dtype([("at", "<i2", 3), ("way", "i1", 2), ("coord", "<u2", 2), ("bone", "u1", 2), ("share", "u1"), ("open", "u1")])
points, index, frames, opens, kinds, look = [], [], [], [], [], []
def write(at, way, coord, pair, share, tri):
    """points and triangles go behind the others. the answer is where they lie."""
    r = np.zeros(len(at), row)
    r["at"], r["way"], r["coord"] = np.round(at * 16000), eight(way), np.round(coord * 65535)
    r["bone"], r["share"] = pair, np.round(share * 255)
    where = [sum(map(len, points)), len(at), sum(map(len, index)), len(tri)]
    points.append(r); index.append(tri)
    return where
shelf = {name: write(b.low, b.way, b.coord, b.pair, b.share, b.tri) for name, b in bodies.items()}

for group, rows in people.items():
    for name, clip, start, seconds, count, does in rows:
        what = does.replace("both", "").strip()  # what they wear or hold
        b = bodies[name]
        turn, place, rate, speed = moves(b, clip, start, seconds, count, group == "walk")
        if "both" in does: both_arms(b, turn, place)
        shift = place - turned(turn, np.broadcast_to(b.joint, place.shape))
        feet = min(skinned(b.low, b.pair, b.share, turn[k], shift[k])[:, 1].min() for k in range(count))
        shift[..., 1] -= feet; place[..., 1] -= feet
        low, brim = b.low, None
        if what in ("hat", "cap"):
            # hair stays under a hat: above the brim the head gets narrow.
            skull = b.low[b.low[:, 1] > b.low[:, 1].max() - 0.13]
            brim = [b.low[:, 1].max() - 0.09, (skull[:, 2].min() + skull[:, 2].max()) / 2]
            low = np.where(b.low[:, 1:2] > brim[0], (b.low - [0, 0, brim[1]]) * [0.84, 1, 0.84] + [0, -0.012, brim[1]], b.low)
        parts, held = [(low, b.way, b.coord, b.pair, b.share, b.tri)], None
        more = extra(b, what, turn[0], shift[0], place[0])
        if more:
            faces = np.concatenate([f for f, _, _ in more]); n = len(faces) * 3
            flat = np.repeat(unit(np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])), 3, 0)
            each = lambda values: np.concatenate([np.tile(v, (len(f) * 3, 1)) for v, (f, _, _) in zip(values, more)])
            parts.append((faces.reshape(-1, 3), flat, each([dab[c] for _, _, c in more]), each([[at_bone(o)] * 2 for _, o, _ in more]), np.ones(n), np.arange(n).reshape(-1, 3)))
            held = write(*parts[1])
        offset = np.cumsum([0] + [len(p[0]) for p in parts[:-1]])
        at, way, coord, pair, share = (np.concatenate([p[k] for p in parts]) for k in range(5))
        tri = np.concatenate([p[5] + o for p, o in zip(parts, offset)])
        assert len(tri) <= SKIN + EXTRA, (name, len(tri))
        now, out = skinned(at, pair, share, turn[0], shift[0]), unit(skinned(way, pair, share, turn[0], np.zeros_like(shift[0])))
        sky = shaded(now, tri, out)
        ahead = (now[:, 2].min() + now[:, 2].max()) / 2  # the middle of somebody who sits lies over the knees
        wide = np.linalg.norm(now[:, [0, 2]] - [0, ahead], axis=1).max() + 0.02
        n = lambda v: round(float(v), 3)
        kinds.append({"name": " ".join([name, clip, does]).strip(), "group": group, "dress": name + what, "body": shelf[name], "extra": held, "open": sum(map(len, opens)), "first": sum(len(f[0]) for f in frames), "frames": count,
                      "rate": n(rate), "speed": n(speed), "waist": 0 if name == "Female_Party_02" else n(b.waist), "neck": [n(v) for v in b.joint[at_bone("Neck")][1:]], "brim": brim and [n(v) for v in brim], "ahead": n(ahead), "wide": n(wide), "high": n(now[:, 1].max() + 0.02)})
        frames.append((turn, shift)); opens.append(np.round(sky * 255).astype(np.uint8))
        look.append((now, tri, out, coord, sky, at))
        print(f"{group:6} {name:16} {clip:30} {what:7} wide {wide:.2f} high {now[:, 1].max():.2f} pelvis {place[0, 0, 1]:.2f} speed {speed:.2f} rate {rate:.1f}")

# somebody who stands or sits cheers in the same body and the same clothes.
for k in kinds: k["up"] = next((i for i, c in enumerate(kinds) if c["group"] == "cheer" and c["dress"] == k["dress"]), -1) if k["group"] in ("stand", "sit") else -1
for k in kinds: del k["dress"]
turn, shift = (np.concatenate([f[k] for f in frames]) for k in (0, 1))
turn = np.where(turn[..., :1] < 0, -turn, turn)
poses = np.concatenate([np.round(turn[..., [1, 2, 3, 0]] * 32767), np.round(shift * 8000), np.zeros_like(shift[..., :1])], -1).astype("<i2")
deck.mkdir(exist_ok=True)
byte = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(np.dstack([byte(encode(picture)), byte(marked)])).save(deck / "people.webp", quality=76, method=6, alpha_quality=60, exact=True)
parts = [np.concatenate(points), np.concatenate(index).astype("<u2"), poses, np.concatenate(opens)]
(deck / "people.bin").write_bytes(b"".join(p.tobytes() for p in parts))
table = {"bones": len(BONES), "corners": (SKIN + EXTRA) * 3, "points": len(parts[0]), "faces": len(parts[1]), "frames": len(poses), "kinds": kinds}
(deck / "people.json").write_text(json.dumps(table, separators=(",", ":")))
for f in ("people.webp", "people.bin", "people.json"): print(f, (deck / f).stat().st_size)

if len(sys.argv) > 3:
    # a sheet to look at: everybody from the front, half from the side.
    dye = np.array([[0.75, 0.74, 0.7], [0.62, 0.12, 0.07], [0.2, 0.38, 0.6], [0.75, 0.5, 0.12]]); low = np.array([[0.07, 0.11, 0.2], [0.42, 0.33, 0.2], [0.6, 0.57, 0.5]])
    cells = []
    for i, (at, tri, out, coord, sky, rest) in enumerate(look):
        a = 0.5 if i % 2 else -0.6
        r, d = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])
        w, h = 200, 360; X, Y = np.meshgrid(((np.arange(w) + 0.5) / w - 0.5) * 2.2 * w / h, 2.2 * (1 - (np.arange(h) + 0.5) / h) - 0.05)
        scene = rtcore_scene.EmbreeScene(); TriangleMesh(scene, at[tri].astype(np.float32))
        o = r * X.reshape(-1, 1) + np.array([0, 1, 0]) * Y.reshape(-1, 1) + d * 3
        hit = scene.run(o.astype(np.float32), np.tile(-d, (w * h, 1)).astype(np.float32), query="INTERSECT", output=True)
        f = hit["primID"]; ok = f >= 0; s = np.stack([1 - hit["u"] - hit["v"], hit["u"], hit["v"]], 1)[ok]; f = tri[f[ok]]
        mix = lambda v: np.einsum("nk,nk...->n...", s, v[f])
        c = mix(coord); y, x = np.clip((c[:, 1] * tall).astype(int), 0, tall - 1), np.clip((c[:, 0] * WIDE).astype(int), 0, WIDE - 1)
        colour, m = picture[y, x], marked[y, x][:, None]
        up = (mix(rest)[:, 1] > kinds[i]["waist"])[:, None]
        colour = colour * (1 - m) + m * colour / 0.4 * np.where(up, dye[i % 4], low[i % 3])
        lit = 0.4 * mix(sky) + 0.8 * np.clip(unit(mix(out)) @ unit(np.array([0.6, 0.4, 0.6])), 0, 1)
        im = np.full((w * h, 3), 0.5); im[ok] = colour * lit[:, None]; cells.append(byte(encode(im)).reshape(h, w, 3))
    while len(cells) % 10: cells.append(np.full((360, 200, 3), 128, np.uint8))
    Image.fromarray(np.concatenate([np.concatenate(cells[k : k + 10], 1) for k in range(0, len(cells), 10)])).save(sys.argv[3], quality=90)
