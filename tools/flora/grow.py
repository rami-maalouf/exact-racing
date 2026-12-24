# plants as plain arrays of small faces: x east, y north, z up, in metres.
# nothing in here needs blender, so the packer uses the same plants.
import numpy as np

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
GOLDEN = 2.399963

def leaves(base, way, side, long, wide, tint):
    """kites that start at `base` and point along `way`."""
    long, wide = np.broadcast_to(long, len(base))[:, None], np.broadcast_to(wide, len(base))[:, None]
    belly = base + way * long * 0.45
    return np.stack([base, belly + side * wide / 2, base + way * long, belly - side * wide / 2], 1), np.broadcast_to(tint, (len(base), 3)).copy()

def across(way, dice):
    return unit(np.cross(way, dice.normal(size=way.shape)))

# --- twigs. each grows along +y from its root and is one unit long.
def needles(dice, count=120):
    t, a = dice.uniform(0.10, 1, count), dice.uniform(0, 2 * np.pi, count)
    wide = 1.05 - 0.6 * t
    way = unit(np.stack([np.cos(a) * wide, 0.8 + 0 * t, np.sin(a) * wide], 1))
    green = np.where(t[:, None] > 0.8, [0.092, 0.135, 0.036], [0.052, 0.088, 0.026]) * dice.uniform(0.65, 1.35, (count, 1))
    return leaves(np.stack([0 * t, t * 0.85, 0 * t], 1), way, across(way, dice), 0.34, 0.026, green)

def spray(dice, count=80):
    t, a = dice.uniform(0, 1, count), dice.uniform(0, 2 * np.pi, count)
    way = unit(np.stack([np.cos(a) * 0.42, 1 + 0 * t, np.sin(a) * 0.42], 1))
    green = np.array([0.034, 0.056, 0.023]) * dice.uniform(0.6, 1.5, (count, 1))
    return leaves(np.stack([np.cos(a) * 0.05, t * 0.8, np.sin(a) * 0.05], 1), way, across(way, dice), 0.26, 0.055, green)

def silver(dice, count=38):
    t, turn = np.linspace(0.05, 1, count), np.where(np.arange(count) % 2, 1.0, -1.0)
    way = unit(np.stack([turn * 0.8, 0.75 + 0 * t, dice.uniform(-0.7, 0.7, count)], 1))
    green = np.where(dice.random((count, 1)) < 0.4, [0.27, 0.29, 0.21], [0.115, 0.135, 0.070]) * dice.uniform(0.75, 1.25, (count, 1))
    return leaves(np.stack([0 * t, t * 0.9, 0 * t], 1), way, across(way, dice), 0.25, 0.062, green)

def broad(dice, count=30, green=(0.050, 0.082, 0.022), wide=0.17, long=0.30):
    t, a = dice.uniform(0.05, 1, count), GOLDEN * np.arange(count)
    way = unit(np.stack([np.cos(a), 0.55 + 0 * t, np.sin(a)], 1))
    return leaves(np.stack([0 * t, t * 0.85, 0 * t], 1), way, across(way, dice), long, wide, np.array(green) * dice.uniform(0.6, 1.5, (count, 1)))

def flowers(dice, colour):
    green, tint = broad(dice, 24, (0.062, 0.100, 0.034), 0.075, 0.40)
    count = 26
    a, r = dice.uniform(0, 2 * np.pi, count), np.sqrt(dice.random(count)) * 0.24
    base = np.stack([np.cos(a) * r, 0.92 + dice.uniform(-0.1, 0.12, count), np.sin(a) * r], 1)
    way = unit(np.stack([np.cos(a), dice.uniform(0.2, 1.2, count), np.sin(a)], 1))
    bloom, pink = leaves(base, way, across(way, dice), 0.13, 0.13, np.array(colour) * dice.uniform(0.7, 1.2, (count, 1)))
    return np.concatenate([green, bloom]), np.concatenate([tint, pink])

def frond(dice, droop, dry=False, count=52, wide=0.016):
    t = np.tile(np.linspace(0.10, 1, count), 2)
    turn = np.repeat([1.0, -1.0], count)
    base = np.stack([0 * t, t * (1 - 0.18 * droop * t), -droop * 0.55 * t**2], 1)
    along = unit(np.stack([0 * t, 1 - 0.36 * droop * t, -droop * 1.1 * t], 1))
    way = unit(along * 0.75 + np.stack([turn * 0.8, 0 * t, -0.22 - 0.25 * t], 1) + dice.normal(0, 0.05, (2 * count, 3)))
    long = 0.20 * np.sin(np.pi * np.clip(t * 0.86 + 0.10, 0, 1)) ** 0.6 + 0.03
    green = np.array([0.30, 0.20, 0.10] if dry else [0.082, 0.118, 0.034]) * dice.uniform(0.75, 1.3, (2 * count, 1))
    a, b = leaves(base, way, unit(np.cross(way, along) + 1e-6), long, wide, green)
    # the stalk in the middle is what catches the light.
    k = np.linspace(0, 1, 9)
    line = np.stack([0 * k, k * (1 - 0.18 * droop * k), -droop * 0.55 * k**2], 1)
    side = np.array([1.0, 0, 0]) * 0.012 * (1.2 - k)[:, None]
    stalk = np.stack([line[:-1] - side[:-1], line[:-1] + side[:-1], line[1:] + side[1:], line[1:] - side[1:]], 1)
    return np.concatenate([a, stalk]), np.concatenate([b, np.tile([[0.21, 0.19, 0.07]], (8, 1))])

class Plant:
    """tubes of wood, tufts of twigs, and the balls that hold them."""
    def __init__(self, seed, height):
        self.dice, self.height = np.random.default_rng(seed), height
        self.tubes, self.tufts, self.pads = [], [], []
    def tube(self, points, radii, tint=(0.17, 0.115, 0.08)):
        self.tubes.append((np.asarray(points, float), np.asarray(radii, float), tint))
    def branch(self, a, b, r0, r1, sag=0.18, steps=5, **look):
        """a limb that leaves steeply and flattens out, or the other way with a negative sag."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        t = np.linspace(0, 1, steps + 1)[:, None]
        line = a + (b - a) * t
        line[:, 2] += np.sin(np.pi * t[:, 0]) * sag * np.linalg.norm(b - a)
        line[1:-1] += self.dice.normal(0, 0.025 * np.linalg.norm(b - a), (steps - 1, 3))
        self.tube(line, r0 + (r1 - r0) * t[:, 0], **look)
        return line
    def tuft(self, twig, place, way, size):
        """twigs of one sort: `twig` makes one from a pair of dice."""
        self.tufts.append((twig, np.asarray(place, float), unit(np.asarray(way, float)), np.broadcast_to(size, len(place)).astype(float)))
    def pad(self, twig, middle, wide, high, count, size, lift=0.6, under=-0.25):
        """a clump of twigs on the shell of a flat ball. they point out and up."""
        dice = self.dice
        z, a = dice.uniform(under, 1, count), dice.uniform(0, 2 * np.pi, count)
        r = np.sqrt(1 - np.clip(z, -1, 1) ** 2)
        out = np.stack([np.cos(a) * r, np.sin(a) * r, z], 1)
        place = middle + out * [wide, wide, high] * dice.uniform(0.62, 1, (count, 1))
        self.tuft(twig, place, out + [0, 0, lift] + dice.normal(0, 0.25, (count, 3)), size * dice.uniform(0.8, 1.2, count))
        self.pads.append((*middle, wide, high))

    # --- as faces
    def foliage(self):
        faces, tints = [], []
        for twig, place, way, size in self.tufts:
            shapes = [twig(self.dice) for _ in range(6)]
            which = self.dice.integers(0, 6, len(place))
            side = across(way, self.dice)
            out = np.cross(side, way)
            for k, (face, tint) in enumerate(shapes):
                i = np.nonzero(which == k)[0]
                f = face[None] * size[i, None, None, None]
                faces.append((place[i, None, None] + f[..., :1] * side[i, None, None] + f[..., 1:2] * way[i, None, None] + f[..., 2:] * out[i, None, None]).reshape(-1, 4, 3))
                tints.append(np.repeat(tint[None] * self.dice.uniform(0.82, 1.18, (len(i), 1, 1)), 1, 0).reshape(-1, 3))
        return np.concatenate(faces), np.concatenate(tints)
    def wood(self, sides=10):
        faces, tints, coords = [], [], []
        for line, radius, tint in self.tubes:
            along = unit(np.gradient(line, axis=0))
            u = unit(np.cross(along, [0.31, 0.95, 0.05])); v = np.cross(along, u)
            a = np.linspace(0, 2 * np.pi, sides + 1)
            ring = line[:, None] + radius[:, None, None] * (np.cos(a)[None, :, None] * u[:, None] + np.sin(a)[None, :, None] * v[:, None])
            run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
            uv = np.stack(np.broadcast_arrays((a / (2 * np.pi))[None], run[:, None]), -1)
            quad = lambda g: np.stack([g[:-1, :-1], g[:-1, 1:], g[1:, 1:], g[1:, :-1]], 2).reshape(-1, 4, g.shape[-1])
            faces.append(quad(ring)); coords.append(quad(uv)); tints.append(np.tile(tint, (len(faces[-1]), 1)))
        if not faces: return np.zeros((0, 4, 3)), np.zeros((0, 3)), np.zeros((0, 4, 2))
        return np.concatenate(faces), np.concatenate(tints), np.concatenate(coords)

# --- kinds. one function each, with the height that it is grown at.
def umbrella(seed, height=12.0, spread=0.60, flat=0.20, tip=(0.45, -0.89), pads=50):
    """pinus pinea: a bare leaning trunk and a flat roof of needles."""
    p = Plant(seed, height); dice, h = p.dice, height
    bark = (0.20, 0.118, 0.075)
    lean = np.array([*tip]) * h * dice.uniform(0.08, 0.13)
    t = np.linspace(0, 1, 9)
    bend = np.stack([lean[0] * t**1.4 + 0.02 * h * np.sin(t * 5 + seed), lean[1] * t**1.4 + 0.015 * h * np.sin(t * 4 + 2 * seed), t * h * 0.60], 1)
    p.tube(bend, h * (0.031 - 0.012 * t), tint=bark)
    top = bend[-1]
    limbs = []
    for k in range(7):
        a = k * 2 * np.pi / 7 + dice.uniform(-0.3, 0.3)
        r = h * spread * dice.uniform(0.42, 0.62)
        start = bend[int(dice.integers(5, 9))]
        limbs.append(p.branch(start, top + [np.cos(a) * r, np.sin(a) * r, h * dice.uniform(0.15, 0.21)], h * 0.013, h * 0.006, sag=0.05, tint=bark))
    knots = np.concatenate([l[2:] for l in limbs])
    wave = dice.uniform(0, 6.28, 2)
    for k in range(pads):
        a = k * GOLDEN + dice.uniform(-0.3, 0.3)
        f = np.sqrt((k + 0.5) / pads)
        if f < 0.75 and dice.random() < 0.14: continue
        r = f * h * spread * (1 + 0.13 * np.sin(2 * a + wave[0]) + 0.09 * np.sin(3 * a + wave[1]))
        z = h * (0.955 - flat * f**2.2 - dice.uniform(0, 0.035))
        middle = np.array([top[0] + r * np.cos(a), top[1] + r * np.sin(a), z - h * 0.03])
        size = h * dice.uniform(0.078, 0.112)
        near = knots[np.argmin(((knots - middle) ** 2).sum(1))]
        p.branch(near, middle - [0, 0, size * 0.3], h * 0.005, h * 0.002, sag=-0.08, steps=3, tint=bark)
        p.pad(needles, middle, size, size * 0.50, 52, 0.66, lift=0.75, under=-0.30)
    return p

def cypress(seed, height=14.0, wide=0.070):
    """cupressus sempervirens: a dark flame."""
    p = Plant(seed, height); dice, h = p.dice, height
    p.tube([[0, 0, 0], [0, 0, h * 0.2]], [h * 0.012, h * 0.01])
    count = 2300
    t, a = dice.random(count) ** 0.9 * 0.965 + 0.02, dice.uniform(0, 2 * np.pi, count)
    bump = 1 + 0.16 * np.sin(3 * a + 9 * t + seed) + 0.11 * np.sin(5 * a - 17 * t + 2 * seed)
    r = h * wide * np.minimum(1, t / 0.10) ** 0.5 * np.clip(1 - t, 0, 1) ** 0.58 * bump * dice.uniform(0.72, 1.0, count)
    place = np.stack([r * np.cos(a), r * np.sin(a), t * h * 0.955], 1)
    p.tuft(spray, place, np.stack([np.cos(a) * 0.42, np.sin(a) * 0.42, 1 + 0 * a], 1) + dice.normal(0, 0.10, (count, 3)), dice.uniform(0.6, 0.95, count))
    p.pads = [(0, 0, h * k, h * wide * 1.0 * (1 - k) ** 0.5, h * 0.11) for k in (0.12, 0.27, 0.42, 0.57, 0.72, 0.87)]
    return p

def palm(seed, height=10.0, count=58):
    """phoenix canariensis: a scarred trunk under a fountain of fronds."""
    p = Plant(seed, height); dice, h = p.dice, height
    t = np.linspace(0, 1, 26)
    top = np.array([dice.uniform(-0.4, 0.4), dice.uniform(-0.4, 0.4), h * 0.80])
    p.tube(np.stack([top[0] * t**2, top[1] * t**2, t * h * 0.80], 1), 0.30 + 0.05 * (np.arange(26) % 2) + 0.14 * np.exp(-t * 14) + 0.12 * np.clip(t - 0.9, 0, 1) * 10, tint=(0.24, 0.185, 0.125))
    for dry, rows in ((False, count), (True, 14)):
        k = np.arange(rows)
        up = np.radians(78 - 100 * (k / rows) ** 0.9 if not dry else np.full(rows, -58.0) + dice.uniform(-12, 12, rows))
        a = k * GOLDEN + dice.uniform(-0.1, 0.1, rows)
        way = np.stack([np.cos(a) * np.cos(up), np.sin(a) * np.cos(up), np.sin(up)], 1)
        for i in range(rows):
            # a frond bends in the plane of its own weight, so it needs no dice for its side.
            droop = 0.35 if dry else 0.55 + 0.75 * np.cos(up[i]) * dice.uniform(0.8, 1.2)
            face, tint = frond(dice, droop, dry)
            side = np.array([-np.sin(a[i]), np.cos(a[i]), 0.0]); out = np.cross(side, way[i])
            if out[2] < 0: out, side = -out, -side
            size = h * 0.31 * dice.uniform(0.9, 1.08) * (0.72 if dry else 1)
            f = face * size
            p.tufts.append((None, (top + way[i] * 0.25 + f[..., :1] * side + f[..., 1:2] * way[i] + f[..., 2:] * out), tint, None))
            if not dry: p.fronds = getattr(p, "fronds", []) + [(top + way[i] * 0.25, way[i], side, out, size, droop)]
    p.pads = [(top[0], top[1], h * 0.86, h * 0.24, h * 0.09)]
    return p

def olive(seed, height=5.5):
    """olea europaea: a twisted trunk and an open silver crown."""
    p = Plant(seed, height); dice, h = p.dice, height
    bark = (0.17, 0.145, 0.115)
    fork = np.array([0.05 * h, 0.02 * h, 0.24 * h])
    p.branch([0, 0, 0], fork, h * 0.055, h * 0.042, sag=0.03, steps=5, tint=bark)
    ends = []
    for k in range(5):
        a = k * 1.257 + dice.uniform(-0.3, 0.3)
        ends.append(p.branch(fork, fork + [np.cos(a) * h * 0.22, np.sin(a) * h * 0.22, h * dice.uniform(0.25, 0.42)], h * 0.026, h * 0.008, sag=0.08, tint=bark))
    knots = np.concatenate([e[2:] for e in ends])
    for k in range(34):
        z = 1 - 1.75 * (k + 0.5) / 34
        a, r = k * GOLDEN, np.sqrt(max(0, 1 - z * z)) * dice.uniform(0.7, 1.08)
        middle = np.array([np.cos(a) * r * h * 0.40, np.sin(a) * r * h * 0.40, h * (0.65 + 0.25 * z * dice.uniform(0.85, 1.1))])
        p.branch(knots[np.argmin(((knots - middle) ** 2).sum(1))], middle, h * 0.006, h * 0.002, sag=0.03, steps=3, tint=bark)
        p.pad(silver, middle, h * 0.125, h * 0.105, 44, 0.42, lift=0.35, under=-0.8)
    return p

def oak(seed, height=9.0):
    """quercus ilex: a dark round crown almost down to the ground."""
    p = Plant(seed, height); dice, h = p.dice, height
    p.branch([0, 0, 0], [0.03 * h, 0, 0.34 * h], h * 0.035, h * 0.026, sag=0.02)
    for k in range(46):
        z = 1 - 1.8 * (k + 0.5) / 46
        a, r = k * GOLDEN, np.sqrt(max(0, 1 - z * z)) * dice.uniform(0.78, 1.05)
        middle = np.array([np.cos(a) * r * h * 0.40, np.sin(a) * r * h * 0.40, h * (0.58 + 0.32 * z)])
        if z < 0.4: p.branch([0.03 * h, 0, 0.34 * h], middle, h * 0.010, h * 0.003, sag=0.05, steps=3)
        p.pad(broad, middle, h * 0.115, h * 0.09, 52, 0.52, lift=0.5, under=-0.7)
    return p

def bush(seed, height=1.8, twig=broad, rows=17, size=0.40):
    """macchia: a low cushion of hard leaves."""
    p = Plant(seed, height); dice, h = p.dice, height
    for k in range(rows):
        z = 1 - (k + 0.5) / rows
        a, r = k * GOLDEN, np.sqrt(max(0, 1 - z * z)) * dice.uniform(0.75, 1.1)
        p.pad(twig, np.array([np.cos(a) * r * h * 0.55, np.sin(a) * r * h * 0.55, h * (0.10 + 0.68 * z)]), h * 0.24, h * 0.18, 46, size, lift=0.7, under=-0.4)
    return p

rose = lambda dice: flowers(dice, (0.66, 0.115, 0.235))
snow = lambda dice: flowers(dice, (0.74, 0.70, 0.62))
def oleander(seed, height=2.6, twig=rose):
    return bush(seed, height, twig, 22, 0.52)

def agave(seed, height=1.3):
    """a rosette of thick grey blades."""
    p = Plant(seed, height); dice, h = p.dice, height
    for k in range(38):
        up, a = np.radians(82 - 74 * (k / 38) ** 0.8), k * GOLDEN
        way = np.array([np.cos(a) * np.cos(up), np.sin(a) * np.cos(up), np.sin(up)])
        side = np.array([-np.sin(a), np.cos(a), 0]); out = np.cross(side, way) * (1 if np.cross(side, way)[2] > 0 else -1)
        t = np.linspace(0, 1, 7)[:, None]
        line = np.array([0, 0, 0.05]) + way * t * h * dice.uniform(0.85, 1.05) + np.array([0, 0, 0.10 * h]) * np.sin(t * np.pi) * np.cos(up)
        half = side * h * 0.075 * (0.7 + 1.5 * t - 2.2 * t**2)
        cup = out * h * 0.035 * (1 - t)
        for sign in (-1, 1):
            edge = line + half * sign + cup
            p.tufts.append((None, np.stack([line[:-1], line[1:], edge[1:], edge[:-1]], 1), np.tile(np.array([0.155, 0.215, 0.175]) * dice.uniform(0.85, 1.15), (6, 1)), None))
    p.pads = [(0, 0, h * 0.4, h * 0.75, h * 0.4)]
    return p

kinds = {
    "umbrella": lambda: umbrella(3), "umbrella-tall": lambda: umbrella(11, 14.0, 0.48, 0.17, (-0.45, 0.89), 40), "cypress": lambda: cypress(5), "cypress-young": lambda: cypress(8, 9.0, 0.095),
    "palm": lambda: palm(4), "olive": lambda: olive(6), "oak": lambda: oak(7), "bush": lambda: bush(9), "oleander": lambda: oleander(10), "oleander-white": lambda: oleander(12, twig=snow), "agave": lambda: agave(13),
}

def faces(plant):
    """the ready faces of everything that is not wood."""
    made = [(f, t) for twig, f, t, _ in plant.tufts if twig is None]
    grown = Plant(1, 1); grown.dice, grown.tufts = plant.dice, [t for t in plant.tufts if t[0] is not None]
    if grown.tufts: made.append(grown.foliage())
    return np.concatenate([f for f, _ in made]), np.concatenate([t for _, t in made])

# --- what a plant wears when it stands beside the road: a few flat pictures of clumps.
class Dress:
    def __init__(self):
        self.corners, self.coords, self.layers, self.tubes = [], [], [], []
    def card(self, layer, low, way, side, high, wide, v=(0, 1)):
        """pictures that stand on `low`, the middle of their lower edge."""
        high, wide = np.asarray(high)[..., None], np.asarray(wide)[..., None] / 2
        self.corners.append(np.stack([low - side * wide, low + side * wide, low + way * high + side * wide, low + way * high - side * wide], 1))
        self.coords.append(np.tile([[0, v[0]], [1, v[0]], [1, v[1]], [0, v[1]]], (len(low), 1, 1)))
        self.layers += [layer] * len(low)

def clumps_on(plant, layer, each, size, lift=0.6, under=-0.2, out_to=0.62):
    d, dice = Dress(), np.random.default_rng(5)
    for x, y, z, wide, high in plant.pads:
        k = np.arange(each)
        u = under + (1 - under) * (k + dice.random(each)) / each
        a = k * GOLDEN + dice.uniform(0, 6.28)
        r = np.sqrt(1 - np.clip(u, -1, 1) ** 2)
        out = np.stack([np.cos(a) * r, np.sin(a) * r, u], 1)
        way = unit(out + [0, 0, lift] + dice.normal(0, 0.22, (each, 3)))
        tall = 2 * wide * size * dice.uniform(0.85, 1.15, each)
        d.card(layer, np.array([x, y, z]) + out * [wide, wide, high] * out_to - way * tall[:, None] * 0.52, way, across(way, dice), tall, tall)
    return d

def flame(plant, layer, count, wide):
    d, dice = Dress(), np.random.default_rng(6)
    k, h = np.arange(count), plant.height
    t = ((k + 0.5) / count) ** 0.92 * 0.90 + 0.01
    a = k * GOLDEN
    r = h * wide * np.minimum(1, t / 0.10) ** 0.5 * np.clip(1 - t, 0, 1) ** 0.58
    out = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
    turn = dice.normal(0, 0.35, count)[:, None]
    side = unit(np.stack([-np.sin(a), np.cos(a), 0 * a], 1) + out * turn)
    size = h * 0.125 * (1.15 - 0.45 * t)
    d.card(layer, out * (r * 0.95)[:, None] + [0, 0, 1] * (t * h - size * 0.25)[:, None], unit(out * 0.10 + [0, 0, 1]), side, size, np.minimum(size * 1.05, r * 1.9 + 0.35))
    return d

def fountain(plant, layer, steps=3):
    d = Dress()
    for root, way, side, out, size, droop in plant.fronds:
        t = np.linspace(0, 1, steps + 1)
        line = root + size * ((t * (1 - 0.18 * droop * t))[:, None] * way - (droop * 0.55 * t**2)[:, None] * out)
        for i in range(steps):
            run = line[i + 1] - line[i]
            long = np.linalg.norm(run)
            d.card(layer, line[i][None], (run / long)[None], side[None], np.array([long]), np.array([size * 0.42]), (t[i], t[i + 1]))
    return d

def rosette(plant, layer):
    d, k, h = Dress(), np.arange(30), plant.height
    up, a = np.radians(82 - 72 * (k / 30) ** 0.8), k * GOLDEN
    way = np.stack([np.cos(a) * np.cos(up), np.sin(a) * np.cos(up), np.sin(up)], 1)
    d.card(layer, np.tile([0, 0, 0.04], (30, 1)), way, np.stack([-np.sin(a), np.cos(a), 0 * a], 1), np.full(30, h * 0.95), np.full(30, h * 0.30))
    return d

# how each kind dresses, and how round its wood is: sides and steps of the trunk, the limbs and the twigs.
dresses = {
    "umbrella": lambda p: clumps_on(p, "pine", 9, 1.0, lift=0.7, out_to=1.0), "umbrella-tall": lambda p: clumps_on(p, "pine", 9, 1.0, lift=0.7, out_to=1.0), "cypress": lambda p: flame(p, "flame", 110, 0.070), "cypress-young": lambda p: flame(p, "flame", 80, 0.095),
    "palm": lambda p: fountain(p, "frond"), "olive": lambda p: clumps_on(p, "olive", 6, 1.05, under=-0.8, out_to=0.78), "bush": lambda p: clumps_on(p, "broad", 6, 1.0, under=-0.3, out_to=0.85),
    "oleander": lambda p: clumps_on(p, "rose", 6, 1.0, under=-0.3, out_to=0.85), "oleander-white": lambda p: clumps_on(p, "snow", 6, 1.0, under=-0.3, out_to=0.85), "agave": lambda p: rosette(p, "blade"),
}

# --- the pictures on those cards. each fills a square of one metre, with its root at the lower edge.
def clump(twig, count, size, spread=1.7, seed=2):
    p = Plant(seed, 1.0); dice = p.dice
    x, z = dice.uniform(-0.30, 0.30, count), dice.uniform(0.0, 0.52, count)
    p.tuft(twig, np.stack([x, dice.uniform(-0.15, 0.15, count), z], 1), np.stack([x * spread, dice.normal(0, 0.25, count), 0.55 + 0.6 * z], 1), size * dice.uniform(0.8, 1.15, count))
    return p

def one_frond():
    # a card has few pixels for a leaflet, so there are fewer and wider ones.
    p = Plant(3, 1.0)
    face, tint = frond(p.dice, 0.0, count=30, wide=0.036)
    p.tufts.append((None, np.stack([face[..., 0] / 0.42, -face[..., 2], face[..., 1]], -1), tint, None))
    return p

def one_blade():
    p = Plant(4, 1.0)
    t = np.linspace(0, 1, 13)
    half = 0.40 * (0.62 + 1.5 * t - 2.12 * t**2)
    for sign, tone in ((-1, 0.9), (1, 1.12)):
        line, edge = np.stack([0 * t, 0 * t + 0.02, t], 1), np.stack([sign * half, 0 * t, t], 1)
        p.tufts.append((None, np.stack([line[:-1], line[1:], edge[1:], edge[:-1]], 1), np.tile(np.array([0.155, 0.215, 0.175]) * tone, (12, 1)), None))
    return p

clumps = {
    "pine": lambda: clump(needles, 40, 0.50), "flame": lambda: clump(spray, 60, 0.50, 0.45), "olive": lambda: clump(silver, 40, 0.42), "broad": lambda: clump(broad, 34, 0.34),
    "rose": lambda: clump(rose, 26, 0.40), "snow": lambda: clump(snow, 26, 0.40), "frond": one_frond, "blade": one_blade,
}

# --- bark, in display colours. a kind without a name of its own wears the first one.
def scan(file):
    def skin(side):
        from PIL import Image
        picture = Image.open(f"/Volumes/Exact/cache/realism/flora/{file}.jpg").convert("RGB")
        return np.asarray(picture.resize((side, side), Image.LANCZOS)) / 255.0
    return skin

barks = {"bark": scan("pine_bark"), "scars": scan("palm_tree_bark")}
skins = {"palm": "scars"}

# --- what each circuit asks for: its sun, and for each kind the number of views and the height of its picture.
# a kind that is nearly round needs five views, the other side is their mirror.
sets = {
    "aurelia": {
        "deck": "aurelia", "sun": (243, 16), "leaf": 160,
        # how much paler than the drawn leaves: in the last sun dust and wax make them shine. the wax sends its share back without the green.
        "gain": {"umbrella": 2.3, "umbrella-tall": 2.3, "cypress": 3.8, "cypress-young": 3.8, "palm": 1.8, "oak": 3.0, "bush": 3.6, "olive": 1.6}, "wax": 0.26,
        "kinds": {"umbrella": (8, 168), "umbrella-tall": (8, 176), "cypress": (5, 184), "cypress-young": (5, 128), "palm": (5, 168), "olive": (5, 104), "oak": (5, 120), "bush": (5, 60), "oleander": (5, 80), "oleander-white": (5, 80), "agave": (5, 48)},
    },
}
