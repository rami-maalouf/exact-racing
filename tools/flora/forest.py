# the trees of the ardennes and of styria, on the kit of grow.py.
import numpy as np
from grow import Plant, Dress, GOLDEN, across, broad, clump, leaves, unit
import grow

GREY, RUST, WHITE = (0.155, 0.135, 0.115), (0.130, 0.108, 0.088), (0.55, 0.53, 0.48)
# a leaf sends an eighth of the green light back and lets as much through. draw.py splits one tint for both.
LEAF = 1.65

# --- twigs
def comb(dice, green, count=30, hang=0.35, long=0.42, wide=0.075):
    """a spruce twig: a flat comb whose teeth hang, with lighter tips."""
    t, turn = np.linspace(0.04, 1, count), np.where(np.arange(count) % 2, 1.0, -1.0)
    way = unit(np.stack([turn * (0.85 - 0.35 * t), 0.75 + 0 * t, -hang - dice.uniform(0, 0.45, count)], 1))
    tone = np.where(dice.random((count, 1)) < 0.25, 1.9, dice.uniform(0.5, 1.25, (count, 1)))
    return leaves(np.stack([0 * t, t * 0.86, 0 * t], 1), way, across(way, dice), long * (1.15 - 0.7 * t), wide, LEAF * np.array(green) * tone)

old, new = lambda dice: comb(dice, (0.046, 0.066, 0.028)), lambda dice: comb(dice, (0.118, 0.150, 0.044))
airy = lambda dice: comb(dice, (0.078, 0.104, 0.032), 30, 0.75, 0.32, 0.060)

def string(dice, count=26):
    """a birch twig that hangs, with small leaves."""
    t, a = np.linspace(0.05, 1, count), GOLDEN * np.arange(count)
    way = unit(np.stack([np.cos(a), 0.55 + 0 * t, np.sin(a)], 1))
    green = LEAF * np.array([0.136, 0.160, 0.038]) * np.where(dice.random((count, 1)) < 0.3, 0.4, dice.uniform(0.7, 1.5, (count, 1)))
    return leaves(np.stack([0.05 * np.sin(4 * t), t * 0.92, 0.05 * np.cos(3 * t)], 1), way, across(way, dice), 0.150, 0.105, green)

def brush(green, thin, count):
    """a shoot of a conifer: needles all around a twig, so narrow that the sky comes through beside it."""
    def twig(dice):
        t, a = np.linspace(0, 1, count), GOLDEN * np.arange(count)
        way = unit(np.stack([np.cos(a), 0.8 + 0 * t, np.sin(a)], 1))
        tone = np.where(t[:, None] > 0.8, 1.5, dice.uniform(0.6, 1.2, (count, 1)))
        return leaves(np.stack([0 * t, t * 0.95, 0 * t], 1), way, across(way, dice), thin, thin * 0.5, LEAF * np.array(green) * tone)
    return twig

def leafy(green, wide=0.15, long=0.22, count=30, dark=0.45):
    """a third of the leaves is darker, the rest is dull."""
    def twig(dice):
        face, tint = broad(dice, count, green, wide, long)
        return face, LEAF * tint * np.where(dice.random((count, 1)) < 0.33, dark, 1.15)
    return twig

beechen, maple, hazel = leafy((0.092, 0.122, 0.032)), leafy((0.114, 0.144, 0.035), 0.20, 0.24), leafy((0.100, 0.136, 0.035), 0.22, 0.28)

# --- trees
def spruce(seed, height=26.0, bare=0.02, wide=0.135, step=0.50, twigs=(old, new), hang=0.75, sparse=1.0, bark=RUST):
    """picea abies: rows of limbs that fall and lift their tips, with curtains of twigs under them."""
    p = Plant(seed, height); dice, h = p.dice, height
    t = np.linspace(0, 1, 10)
    lean = lambda f: np.stack([0.006 * h * np.sin(3 * f + seed), 0.006 * h * np.sin(2.3 * f + 2 * seed), f * h * 0.985], -1)
    p.tube(lean(t), h * (0.0125 * (1 - t) ** 0.8 + 0.0008), tint=bark)
    p.limbs = []
    rows = int(h * (1 - bare) / step)
    inner, outer = [[], [], []], [[], [], []]
    for k in range(rows):
        f = bare + (1 - bare) * (k + dice.uniform(-0.45, 0.45)) / rows
        down = np.clip((1 - f) / (1 - bare), 0.015, 1)
        # a crown has its widest row low down, and single limbs that reach out of it.
        reach = h * wide * min(1, (down * 1.5) ** 0.85) * (1 - 0.25 * max(0, down - 0.8) / 0.2) + 0.12
        for j in range(5 + (down > 0.3)):
            if dice.random() > sparse: continue
            a = j * 6.2832 / (5 + (down > 0.3)) + k * GOLDEN + dice.normal(0, 0.22)
            long = reach * (dice.uniform(0.45, 1.05) + 0.25 * (dice.random() < 0.15))
            out = np.array([np.cos(a), np.sin(a), 0.0])
            rise, lift = 0.80 - 1.45 * min(1, down * 1.5) + dice.normal(0, 0.16), 0.34 * min(1, down * 1.6)
            s = np.linspace(0, 1, 6)[:, None]
            line = lean(np.array(max(f + dice.uniform(-0.5, 0.5) * step / h, 0.004))) + out * long * s + np.array([0, 0, 1.0]) * long * (rise * s + lift * s**3)
            p.limbs.append((line, long, down))
            count = max(4, int(long / 0.17))
            at = np.linspace(0.12, 1, count)
            place = np.stack([np.interp(at, s[:, 0], line[:, c]) for c in range(3)], 1)
            turn = np.where(np.arange(count) % 2, 1.0, -1.0)[:, None] * (1.15 - 0.75 * at[:, None])
            way = out * 0.8 + np.array([-np.sin(a), np.cos(a), 0]) * turn + [0, 0, -hang * down] + dice.normal(0, 0.16, (count, 3))
            size = (0.38 + 0.26 * long * (1.1 - at)) * dice.uniform(0.8, 1.2, count)
            for bucket, mine in ((inner, at < 0.6), (outer, at >= 0.6)):
                for store, value in zip(bucket, (place, way, size)): store.append(value[mine])
    # the leader and its little crown.
    k = np.arange(18); a = k * GOLDEN
    outer[0].append(lean(0.955 + 0.045 * k / 18)); outer[1].append(np.stack([np.cos(a) * 0.5, np.sin(a) * 0.5, 0.9 + 0 * a], 1)); outer[2].append(0.55 - 0.02 * k)
    for twig, bucket in zip(twigs, (inner, outer)): p.tuft(twig, *(np.concatenate(v) for v in bucket))
    # dry sticks stay on a bare stem.
    for f in dice.uniform(0.10, max(bare, 0.1001), int(60 * max(0, bare - 0.1))):
        a, root = dice.uniform(0, 6.28), lean(np.array(f))
        p.tube(np.stack([root, root + [np.cos(a) * 0.9, np.sin(a) * 0.9, -0.15]]), [0.02, 0.006], tint=GREY)
    # beside the road the pictures of the twigs show the limbs.
    p.bare = list(p.tubes)
    for line, long, down in p.limbs:
        if long > 0.5: p.tube(line, np.linspace(h * 0.0022 * down + 0.012, 0.006, 6), tint=bark)
    return p

def birch(seed, height=17.0):
    """betula: a thin white stem, rising limbs, and a thin crown that hangs."""
    p = Plant(seed, height); dice, h = p.dice, height
    t = np.linspace(0, 1, 12)
    stem = lambda f: np.stack([0.030 * h * np.sin(2.2 * f + seed), 0.025 * h * np.sin(1.7 * f + 2 * seed), f * h * 0.97], -1)
    p.tube(stem(t), h * (0.0085 * (1 - t) + 0.0007), tint=WHITE)
    place, way = [], []
    for k in range(46):
        f = 0.30 + 0.66 * (k + dice.uniform(-0.4, 0.4)) / 46
        a, up = k * GOLDEN + dice.normal(0, 0.3), 1.15 - 0.4 * f
        long = h * 0.20 * np.sin(np.pi * np.clip((f - 0.20) / 0.80, 0, 1) ** 0.62) * dice.uniform(0.6, 1.25) + 0.35
        out = np.array([np.cos(a), np.sin(a), 0.0])
        root = stem(np.array(f))
        line = p.branch(root, root + out * long + [0, 0, long * up], h * 0.0022, h * 0.0006, sag=0.10, steps=5, tint=(0.24, 0.20, 0.17))
        for _ in range(max(4, int(long * 13))):
            spot = line[0] + (line[-1] - line[0]) * dice.uniform(0.25, 1.05) + dice.normal(0, 0.20, 3) * long * 0.5
            place.append(spot); way.append(out * 0.35 + dice.normal(0, 0.45, 3) + [0, 0, -0.75])
        p.pads.append((*(line[-2] - [0, 0, long * 0.12]), long * 0.42, long * 0.50))
    p.tuft(string, place, way, dice.uniform(0.7, 1.25, len(place)))
    return p

def dome(seed, height, twig, bare=0.16, wide=0.36, lobes=14, pads=13, leaf=0.60, rows=95, bark=GREY):
    """a leafy crown out of lobes. between them the eye falls into the dark."""
    p = Plant(seed, height); dice, h = p.dice, height
    fork = np.array([0.012 * h * np.sin(seed), 0.012 * h * np.cos(seed), h * (bare + 0.14)])
    t = np.linspace(0, 1, 6)[:, None]
    p.tube(fork * t, h * (0.0155 - 0.004 * t[:, 0] + 0.006 * np.exp(-9 * t[:, 0])), tint=bark)
    crown = [p.branch(fork, [0.03 * h * np.cos(seed), 0.03 * h * np.sin(seed), h * 0.80], h * 0.011, h * 0.003, sag=0.02, tint=bark)]
    middle = (1 + bare) / 2 + 0.02
    for k in range(lobes):
        z = 1 - 2 * (k + 0.5) / lobes
        a, r = k * GOLDEN + dice.normal(0, 0.2), np.sqrt(max(0, 1 - z * z))
        size = h * wide * dice.uniform(0.34, 0.62)
        ball = np.array([np.cos(a) * r * (h * wide - size * 0.75), np.sin(a) * r * (h * wide - size * 0.75), h * middle + z * (h * (1 - bare) / 2 - size * 0.72)])
        knots = np.concatenate([c[1:] for c in crown])
        limb = p.branch(knots[np.argmin(((knots - ball) ** 2).sum(1) + 4 * np.maximum(0, knots[:, 2] - ball[2]) ** 2)], ball, h * 0.0065, h * 0.0018, sag=0.05, tint=bark)
        if k < 6: crown.append(limb)
        for i in range(pads):
            u = 1 - 1.75 * (i + 0.5) / pads
            b, s = i * GOLDEN + dice.uniform(0, 6.28), np.sqrt(1 - u * u)
            spot = ball + np.array([np.cos(b) * s, np.sin(b) * s, u * 0.85]) * size * dice.uniform(0.62, 0.86)
            p.pad(twig, spot, size * dice.uniform(0.34, 0.52), size * dice.uniform(0.22, 0.34), rows, leaf, lift=0.45, under=-0.7)
    return p

def fern(seed, height=1.1):
    """a bed of fern and bramble: arching plumes from many roots."""
    p = Plant(seed, height); dice = p.dice
    count = 120
    root = np.stack([dice.uniform(-1.3, 1.3, count), dice.uniform(-1.3, 1.3, count), dice.uniform(0, 0.12, count)], 1)
    a = dice.uniform(0, 6.28, count)
    p.tuft(lambda d: comb(d, (0.090, 0.140, 0.036), 34, 0.10, 0.34, 0.080), root, np.stack([np.cos(a) * 0.7, np.sin(a) * 0.7, dice.uniform(0.5, 1.5, count)], 1), dice.uniform(0.7, 1.1, count))
    p.pads = [(*r, 0.45, 0.45) for r in root[:9] + [0, 0, 0.35]]
    return p

def seeds(colour):
    """the loose head of a grass or a dock: small husks around the end of its stalk."""
    def twig(dice, count=26):
        t, a = np.linspace(0, 1, count), GOLDEN * np.arange(count)
        way = unit(np.stack([np.cos(a), 1.4 + 0 * t, np.sin(a)], 1))
        return leaves(np.stack([0 * t, t * 0.9, 0 * t], 1), way, across(way, dice), 0.30 - 0.16 * t, 0.13 - 0.05 * t, np.array(colour) * dice.uniform(0.6, 1.4, (count, 1)))
    return twig

def tuft(seed, height, blades, stalks, wide=0.45):
    """long grass beside the road. blades and stalks come as (count, length, width, lean, bow, colours, colour of the head)."""
    p = Plant(seed, height); dice = p.dice
    for count, long, thin, lean, bow, colours, head in (*blades, *stalks):
        a, r = dice.uniform(0, 2 * np.pi, count), np.sqrt(dice.random(count))
        spot = np.stack([np.cos(a) * r * wide, np.sin(a) * r * wide, 0 * a], 1)
        turn, tilt = a + dice.normal(0, 0.8, count), lean * (0.25 + r) + dice.normal(0, 0.09, count)
        long, bow = height * long * dice.uniform(0.55, 1.0, count), bow * dice.uniform(0.4, 1.6, count)
        line = [spot]
        for k in range(3):
            way = np.stack([np.sin(tilt) * np.cos(turn), np.sin(tilt) * np.sin(turn), np.cos(tilt)], 1)
            line.append(line[-1] + way * long[:, None] / 3); tilt = tilt + bow / 2
        side = across(unit(line[1] - spot), dice) * thin / 2
        tint = LEAF * np.array(colours)[dice.integers(0, len(colours), count)] * dice.uniform(0.7, 1.3, (count, 1))
        for k, (a, b) in enumerate(((1, 0.95), (0.95, 0.65), (0.65, 0.35 if head else 0))):
            # the end of a blade dries first.
            p.tufts.append((None, np.stack([line[k] - side * a, line[k] + side * a, line[k + 1] + side * b, line[k + 1] - side * b], 1), tint * (1 + k * np.array([0.22, 0.10, 0.05])), None))
        if head: p.tuft(seeds(LEAF * np.array(head[0])), line[3] - way * 0.02, way, head[1] * dice.uniform(0.7, 1.2, count))
    return p

GREEN, STRAW = [(0.078, 0.112, 0.026), (0.100, 0.132, 0.034), (0.128, 0.138, 0.044)], [(0.250, 0.200, 0.098), (0.300, 0.245, 0.130), (0.170, 0.150, 0.066)]
def verge(name):
    """green grass with ripe heads, dry grass, and the docks and nettles that no mower reaches."""
    if name == "grass": return tuft(3, 0.70, [(620, 0.80, 0.011, 0.55, 0.55, GREEN, None), (120, 0.75, 0.010, 0.75, 0.8, STRAW, None)], [(46, 1.0, 0.006, 0.22, 0.16, STRAW, ((0.27, 0.21, 0.12), 0.13))])
    if name == "straw": return tuft(5, 0.70, [(240, 0.62, 0.011, 0.60, 0.6, GREEN, None), (460, 0.80, 0.010, 0.60, 0.7, STRAW, None)], [(80, 1.0, 0.006, 0.26, 0.20, STRAW, ((0.31, 0.24, 0.13), 0.14))], 0.5)
    return tuft(8, 1.15, [(420, 0.55, 0.012, 0.50, 0.6, GREEN, None), (150, 0.42, 0.050, 0.75, 0.9, GREEN[:2], None)], [(26, 0.98, 0.010, 0.20, 0.08, [(0.105, 0.070, 0.038)], ((0.135, 0.058, 0.032), 0.36)), (20, 0.8, 0.008, 0.3, 0.12, GREEN, ((0.12, 0.13, 0.05), 0.20))], 0.5)

grow.kinds |= {
    "spruce": lambda: spruce(3), "spruce-wide": lambda: spruce(8, 23.0, 0.01, 0.165, hang=0.95), "pole": lambda: spruce(5, 28.0, 0.42, 0.105), "pole-thin": lambda: spruce(12, 25.0, 0.55, 0.100, sparse=0.8),
    "spruce-young": lambda: spruce(6, 9.0, 0.01, 0.20, 0.34), "larch": lambda: spruce(9, 25.0, 0.14, 0.150, 0.56, (airy, airy), 0.9, 0.92, GREY),
    "birch": lambda: birch(4), "beech": lambda: dome(5, 24.0, beechen, 0.06, 0.26, 17, 12), "beech-tall": lambda: dome(7, 27.0, beechen, 0.38, 0.18, 12, 12), "maple": lambda: dome(9, 15.0, maple, 0.10, 0.32, 14, 11, 0.42, 80),
    "hazel": lambda: dome(11, 4.6, hazel, -0.22, 0.50, 12, 7, 0.34, 48), "fern": lambda: fern(2),
    "grass": lambda: verge("grass"), "straw": lambda: verge("straw"), "weeds": lambda: verge("weeds"),
}

# --- beside the road
def ridges(plant, layer, most=150, wide=0.66):
    """each limb is a ridge, and its twigs hang from it on both sides."""
    d, dice = Dress(), np.random.default_rng(7)
    for k in np.linspace(0, len(plant.limbs) - 1, min(most, len(plant.limbs))).astype(int):
        line, long, down = plant.limbs[k]
        root, tip = line[0], line[-1] + (line[-1] - line[-2]) * 0.6
        side = unit(np.cross(tip - root, [0, 0, 1.0]))
        half = max(long, 0.7) * wide * dice.uniform(0.85, 1.2)
        for sign in (-1, 1):
            hem = side * sign * half * 0.74 - np.array([0, 0, 1.0]) * half * (0.20 + 0.60 * down) * dice.uniform(0.7, 1.2)
            d.corners.append(np.stack([root, root + hem, tip + hem, tip])[None])
            d.coords.append(np.array([[[0.5, 0], [0.5 + sign / 2, 0], [0.5 + sign / 2, 1], [0.5, 1]]]))
            d.layers.append(layer)
    return d

def crown(plant, layer, each, size, fall=0.0):
    """branches on the shell of every clump. one half shows its flat side to the eye, the other half makes the outline."""
    d, dice = Dress(), np.random.default_rng(5)
    for n, (x, y, z, wide, high) in enumerate(plant.pads):
        k = np.arange(each)
        u, a = -0.55 + 1.5 * (k + dice.random(each)) / each, k * GOLDEN + n * 1.7 + dice.uniform(0, 0.8)
        r = np.sqrt(1 - np.clip(u, -1, 1) ** 2)
        out = np.stack([np.cos(a) * r, np.sin(a) * r, u], 1)
        way = unit(out * 0.8 + [0, 0, 0.55 - fall] + dice.normal(0, 0.25, (each, 3)))
        side = unit(np.cross(way, out + dice.normal(0, 0.3, (each, 3)) + np.where((k + n) % 2, 1.5, 0.0)[:, None] * dice.normal(size=(each, 3))))
        tall = 2 * wide * size * dice.uniform(0.8, 1.2, each)
        d.card(layer, np.array([x, y, z]) + out * [wide, wide, high] * 0.5 - way * tall[:, None] * 0.42, way, side, tall, tall)
    return d

def one_limb(old, new, count=34, forks=5):
    """a limb of a conifer from above, as wide as its square: narrow shoots that fork, with air between them."""
    p = Plant(3, 1.0); dice = p.dice
    p.tube([[0, 0.05, 0], [0.012, 0.05, 0.5], [0, 0.05, 0.96]], [0.012, 0.008, 0.003], tint=GREY)
    rows = [[], [], []], [[], [], []]
    def shoot(root, turn, long, fresh):
        for store, value in zip(rows[fresh], (root, [np.sin(turn), dice.normal(0, 0.10), np.cos(turn)], long)): store.append(value)
        return np.array([np.sin(turn), 0, np.cos(turn)]) * long
    for k in range(count):
        at = 0.97 * (k + 0.5) / count
        sign, root = 1 if k % 2 else -1, np.array([0, dice.uniform(-0.04, 0.02), at])
        turn = sign * (1.15 - 0.70 * at) + dice.normal(0, 0.09)
        long = (0.56 - 0.38 * at) * dice.uniform(0.62, 1.10)
        way = shoot(root, turn, long, at > 0.6)
        for i in range(forks):
            u = (i + 1) / (forks + 0.6)
            shoot(root + way * u, turn + (0.72 if i % 2 else -0.72) + dice.normal(0, 0.1), long * (0.52 - 0.34 * u) * dice.uniform(0.8, 1.25), u > 0.45)
    for green, (root, way, long) in zip((old, new), rows):
        long = np.array(long)
        # needles are as long on a small shoot as on a large one.
        for small in (True, False):
            mine = (long < 0.14) == small
            p.tuft(brush(green, *((0.27, 60) if small else (0.105, 150))), np.array(root)[mine], np.array(way)[mine], long[mine])
    return p

def bough(twig, size=0.20, shoots=15, step=0.085, fall=0.0, seed=2):
    """a forked branch of a broadleaf from its flat side. the sky comes through between the shoots."""
    p = Plant(seed, 1.0); dice = p.dice
    stem = lambda t: np.array([0.05 * np.sin(4 * t), 0.02, 0.90 * t])
    p.tube(np.stack([stem(t) for t in np.linspace(0, 1, 6)]), np.linspace(0.012, 0.003, 6), tint=GREY)
    place, way = [stem(1.0)], [[0, 0, 1.0]]
    for k in range(shoots):
        t = (k + 0.5) / shoots
        turn = (1 if k % 2 else -1) * (1.20 - 0.70 * t) + dice.normal(0, 0.12)
        long = 0.50 * np.sin(np.pi * (0.20 + 0.76 * t)) ** 0.8 * dice.uniform(0.62, 1.08)
        out, root = np.array([np.sin(turn), dice.normal(0, 0.12), np.cos(turn)]), stem(t)
        line = lambda u: root + out * long * u - np.array([0, 0, fall]) * (long * u) ** 2
        p.tube(np.stack([line(0), line(0.5), line(1)]), [0.006, 0.004, 0.002], tint=GREY)
        count = max(2, int(long / step))
        for i in range(count):
            fork = turn + (0.75 if i % 2 else -0.75) * (1 - 0.7 * i / count)
            place.append(line((i + 0.7) / count)); way.append([np.sin(fork), dice.normal(0, 0.3), np.cos(fork) - fall])
    p.tuft(twig, place, way, size * dice.uniform(0.75, 1.2, len(place)))
    return p

grow.dresses |= {kind: (lambda p, layer=layer, most=most: ridges(p, layer, most)) for kind, layer, most in (("spruce", "bough", 160), ("spruce-wide", "bough", 160), ("pole", "bough", 150), ("pole-thin", "bough", 130), ("spruce-young", "bough", 140), ("larch", "larch", 160))}
grow.dresses |= {kind: (lambda p, layer=layer, each=each, size=size, fall=fall: crown(p, layer, each, size, fall)) for kind, layer, each, size, fall in (("birch", "birch", 5, 1.2, 1.5), ("beech", "beech", 2, 1.4, 0), ("beech-tall", "beech", 2, 1.45, 0), ("maple", "maple", 2, 1.4, 0), ("hazel", "hazel", 2, 1.45, 0), ("fern", "fern", 5, 1.0, 0))}
grow.clumps |= {
    "bough": lambda: one_limb((0.060, 0.084, 0.034), (0.100, 0.130, 0.040)), "larch": lambda: one_limb((0.078, 0.104, 0.032), (0.092, 0.118, 0.034), 24, 4), "birch": lambda: bough(string, 0.34, 11, 0.12, 0.9), "beech": lambda: bough(leafy((0.092, 0.122, 0.032), dark=0.75), 0.22, 18, 0.066), "maple": lambda: bough(leafy((0.114, 0.144, 0.035), 0.20, 0.24, dark=0.75), 0.25, 15, 0.080), "hazel": lambda: bough(leafy((0.100, 0.136, 0.035), 0.22, 0.28, dark=0.75), 0.25, 13, 0.090), "fern": lambda: clump(lambda d: comb(d, (0.090, 0.140, 0.036), 34, 0.10, 0.34, 0.08), 16, 0.66, 2.4),
}

# --- bark. the stems of birches are painted here, the others share one scan.
def paper(side):
    """white bark with dark dashes across the stem and black scars."""
    dice = np.random.default_rng(3)
    skin = np.ones((side, side, 3)) * [0.80, 0.78, 0.73] * dice.normal(1, 0.03, (side, 1, 1))
    for _ in range(150):
        y, x, long, dark = dice.integers(0, side - 3), dice.integers(0, side), dice.integers(4, 26), dice.uniform(0.35, 0.8)
        skin[y : y + dice.integers(1, 4), (x + np.arange(long)) % side] *= dark
    return skin

grow.barks |= {
    "rust": lambda side: grow.scan("pine_bark")(side) * [0.40, 0.42, 0.44] + grow.scan("pine_bark")(side).mean(-1, keepdims=True) * [0.38, 0.36, 0.33], "grey": lambda side: grow.scan("pine_bark")(side).mean(-1, keepdims=True) ** 0.7 * [0.72, 0.71, 0.66], "paper": paper,
}
grow.skins |= {kind: "grey" for kind in ("larch", "beech", "beech-tall", "maple", "hazel", "fern")} | {kind: "rust" for kind in ("spruce", "spruce-wide", "pole", "pole-thin", "spruce-young")} | {"birch": "paper"}

# one set for both circuits, with the low sun of spa. its views count from the sun, so they fit the styrian one too.
# "through" is the share of the sun that comes through the leaves to the dark side of a tree.
sets = grow.sets
sets["forest"] = {
    "deck": "forest", "sun": (248, 27), "leaf": 160, "gain": 3.0, "through": (0.12, 0.18, 0.1),
    "kinds": {"spruce": (5, 256), "spruce-wide": (5, 240), "pole": (5, 256), "pole-thin": (5, 232), "spruce-young": (5, 128), "larch": (5, 240), "birch": (5, 208), "beech": (5, 232), "beech-tall": (5, 256), "maple": (5, 184), "hazel": (5, 88), "fern": (5, 40),
              "grass": (5, 64), "straw": (5, 64), "weeds": (5, 88)},
}
