# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "shapely", "scikit-image"]
# ///
# the old town above the first corner and the slopes behind the fifth, from open data:
# real ground plans become boxes with real roofs, and laser heights become land and trees.
#   COAST_DATA=<folder> uv run tools/coast/town.py houses     ground plans to boxes with roofs
#   COAST_DATA=<folder> uv run tools/coast/town.py write      what a driver can see of them, to deck/aurelia/town.json
import json, pathlib, sys, time
import numpy as np
from scipy import ndimage as nd
from shapely.geometry import shape, box as rectangle
from shapely import affinity
from geo import buildings, data, fetch
from near import EAST, LASER, NORTH, SOUTH, WEST, Views, beside, land, outline, quay
from place import SEA, road, town

W, S, E, N, STEP = LASER
start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)

def boxes(plan, deep=0):
    """cover a ground plan with few rectangles, all along its longest walls."""
    ring = np.array(plan.exterior.coords)
    edge = np.diff(ring, axis=0)
    long = np.hypot(*edge.T)
    angle = np.arctan2(edge[:, 1], edge[:, 0])
    # the mean direction of the walls, where a quarter turn is the same direction.
    turn = np.angle((long**1.5 * np.exp(4j * angle)).sum()) / 4
    flat = affinity.rotate(plan, -turn, origin=(0, 0), use_radians=True)
    def cover(part, left):
        x0, y0, x1, y1 = part.bounds
        size = (x1 - x0) * (y1 - y0)
        full = part.area / size
        best = None
        if full < 0.86 and left and part.area > 45:
            points = np.array(part.exterior.coords)
            for axis in (0, 1):
                low, high = (x0, x1) if axis == 0 else (y0, y1)
                for cut in np.unique(np.round(points[:, axis], 1)):
                    if cut - low < 2.5 or high - cut < 2.5: continue
                    halves = [rectangle(x0, y0, cut, y1), rectangle(cut, y0, x1, y1)] if axis == 0 else [rectangle(x0, y0, x1, cut), rectangle(x0, cut, x1, y1)]
                    pieces = [g for h in halves for g in getattr(part.intersection(h), "geoms", [part.intersection(h)]) if g.geom_type == "Polygon" and g.area > 6]
                    total = sum((g.bounds[2] - g.bounds[0]) * (g.bounds[3] - g.bounds[1]) for g in pieces)
                    if pieces and (best is None or total < best[0]): best = (total, pieces)
        if best and best[0] < size * 0.9: return [b for g in best[1] for b in cover(g, left - 1)]
        # a plan that is not quite a rectangle keeps its area.
        shrink = np.sqrt(max(full, 0.55))
        cx, cy = part.centroid.x, part.centroid.y
        return [(cx, cy, (x1 - x0) * shrink, (y1 - y0) * shrink)]
    c, s = np.cos(turn), np.sin(turn)
    return [(x * c - y * s, x * s + y * c, w, d, turn) for x, y, w, d in cover(flat, 3)]

def roof(top, e, n, w, d, turn):
    """fit a flat, a pitched or a lean-to roof to the laser heights: eaves, pitch along the box, pitch across it, kind."""
    c, s = np.cos(turn), np.sin(turn)
    u, v = np.meshgrid((np.arange(9) + 0.5) / 9 - 0.5, (np.arange(9) + 0.5) / 9 - 0.5)
    u, v = u * (w - min(1.0, w * 0.2)), v * (d - min(1.0, d * 0.2))
    x, y = e + u * c - v * s, n + u * s + v * c
    z = nd.map_coordinates(top, [(N - y) / STEP - 0.5, (x - W) / STEP - 0.5], order=1)
    middle = np.median(z)
    ok = np.abs(z - middle) < 5
    if ok.sum() < 20: ok[:] = True
    best = None
    for kind, shape_ in (("flat", u * 0), ("ridge-u", -np.abs(v)), ("ridge-v", -np.abs(u)), ("lean-u", u), ("lean-v", v)):
        a = np.stack([np.ones(ok.sum()), shape_[ok]], 1)
        # a straight line that ignores chimneys: three rounds with less weight for what is far off.
        weight = np.ones(len(a))
        for _ in range(4):
            k = np.linalg.lstsq(a * weight[:, None], z[ok] * weight, rcond=None)[0]
            off = np.abs(a @ k - z[ok])
            weight = 1 / np.maximum(off, 0.25)
        cost = np.minimum(off, 1.5).mean() + (0 if kind == "flat" else 0.06)
        slope = k[1]
        if kind.startswith("ridge") and slope < 0.08: continue
        if best is None or cost < best[0]: best = (cost, kind, float(k[0]), float(np.clip(slope, -0.55, 0.55)))
    return best

def houses():
    ground, top = fetch("ground", W, S, E, N, STEP), fetch("top", W, S, E, N, STEP)
    say("heights ready")
    rows = []
    for item in buildings(1062000, 6307200, 1063400, 6308900):
        form = shape(item["geometry"])
        use = 1 if item["properties"]["nature"] in ("Eglise", "Chapelle") else 0
        for plan in getattr(form, "geoms", [form]):
            plan = plan.simplify(0.4)
            if plan.area < 14: continue
            for e, n, w, d, turn in boxes(plan):
                if min(w, d) < 2.2: continue
                if not (W + 40 < e < E - 40 and S + 40 < n < N - 40): continue
                cost, kind, high, slope = roof(top, e, n, w, d, turn)
                # the lowest ground at the foot of its walls.
                c, s = np.cos(turn), np.sin(turn)
                foot = [(e + u * c - v * s, n + u * s + v * c) for u, v in ((-w / 2 - 1, -d / 2 - 1), (w / 2 + 1, -d / 2 - 1), (w / 2 + 1, d / 2 + 1), (-w / 2 - 1, d / 2 + 1), (0, -d / 2 - 1), (0, d / 2 + 1))]
                low = min(nd.map_coordinates(ground, [[(N - q) / STEP - 0.5], [(p - W) / STEP - 0.5]], order=1)[0] for p, q in foot)
                if high - low < 2.4: continue
                rows.append((e, n, w, d, turn, low, high, ["flat", "ridge-u", "ridge-v", "lean-u", "lean-v"].index(kind), slope, use, cost))
    rows = np.array(rows)
    x, z = town.game(rows[:, 0], rows[:, 1])
    # game axes: a clockwise turn from east to south, and heights over the ground of the circuit.
    out = np.column_stack([x, z, rows[:, 2], rows[:, 3], town.turn - rows[:, 4], rows[:, 5] + SEA, rows[:, 6] + SEA, rows[:, 7:]])
    np.save(data / "houses.npy", out)
    say(len(out), "boxes; roofs", np.bincount(out[:, 7].astype(int)), "misfit", np.round(np.percentile(out[:, 10], [25, 50, 75, 95]), 2))

# the paint of the houses, as the eye sees it, with the share of each: cream, ochre, rose, brick, straw, white and stone.
paints = [((238, 212, 172), 16), ((243, 224, 194), 14), ((226, 176, 104), 12), ((216, 160, 88), 8), ((232, 190, 128), 8), ((226, 158, 128), 9), ((216, 138, 110), 6), ((232, 178, 152), 6), ((204, 108, 78), 4), ((240, 200, 132), 7), ((240, 234, 222), 5), ((206, 188, 160), 5)]
SIDES = [(0, -1), (1, 0), (0, 1), (-1, 0)]  # north, east, south and west of a box that is not turned

def surface(h, rows):
    """the land with the houses on it."""
    from PIL import Image, ImageDraw
    pic = Image.new("F", (EAST - WEST, SOUTH - NORTH), -99.0)
    draw = ImageDraw.Draw(pic)
    for x, z, w, d, turn, low, high, kind, *_ in rows[np.argsort(rows[:, 6])]:
        draw.polygon([(a - WEST, b - NORTH) for a, b in outline(x, z, w, d, turn)], fill=float(high - (0.6 if kind else 0)))
    return np.maximum(h, np.asarray(pic))

def waterfront():
    """the row of houses on the harbour of the last corners, with their fronts to the road and to the evening sun."""
    paints = [(236, 146, 98), (244, 204, 138), (222, 112, 92), (244, 232, 200), (238, 184, 104), (206, 96, 72), (240, 170, 140), (248, 212, 156), (198, 206, 190)]
    # salt and sun have paled them.
    paints = [tuple(round(0.72 * v + 0.28 * w) for v, w in zip(paint, (232, 218, 196))) for paint in paints]
    line = np.array([(x, z, h) for (x, z), h in zip(beside(2094, 2262, 1, 21.2), road()[2094:2263, 3])])
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T))])
    dice, at, rows, last = np.random.default_rng(23), 0.0, [], -1
    while at < run[-1] - 8:
        w = float(dice.uniform(6.4, 9.6))
        x, z = (np.interp(at + w / 2, run, line[:, k]) for k in (0, 1))
        h = float(np.interp(at + w / 2, run, np.unwrap(line[:, 2])))
        d, storeys = float(dice.uniform(8.5, 10.5)), int(dice.choice([3, 3, 4, 4, 5]))
        paint = int(dice.choice([k for k in range(len(paints)) if k != last])); last = paint
        kind = int(dice.choice([1, 1, 1, 0, 2]))
        # the first house stands free and shows two sides to the road, so it gets a ridge like the others.
        if not rows: kind = 1
        high = storeys * 3.1 + 0.6 + (0 if kind == 0 else (d if kind == 1 else w) / 2 * 0.4)
        # the front stands on the line, the house behind it.
        rows.append([round(float(v), 1) for v in (x + np.cos(h) * d / 2, z + np.sin(h) * d / 2, w, d)] + [round((h - np.pi / 2) % (2 * np.pi), 3), -0.3, round(high, 1), kind, 0.4, 15, 1.4, int(dice.integers(1, 256)), int(dice.integers(0, 4)) * 8, list(paints[paint]), int(dice.choice(8, p=[0.27, 0.23, 0.15, 0.10, 0.06, 0.09, 0.07, 0.03])), 1])
        # now and then an alley leads to the back.
        at += w + (2.4 if dice.random() < 0.22 else 0.0)
    return rows

def write():
    rows = np.load(data / "houses.npy")
    h, away, north, edge = land()
    say("land ready")
    c, r = (rows[:, 0] - WEST).astype(int), (rows[:, 1] - NORTH).astype(int)
    half = np.hypot(rows[:, 2], rows[:, 3]) / 2
    ok = (c > 0) & (r > 0) & (c < EAST - WEST) & (r < SOUTH - NORTH)
    rows, c, r, half = rows[ok], c[ok], r[ok], half[ok]
    # clear of the quay, of the road and of the edge of the cliffs. the hills far behind belong to the picture.
    keep = (north[r, c] > half * 0.75 + 2) & (away[r, c] > 20 + half * 0.8) & (edge[r, c] > half + 4) & (rows[:, 1] > -520)
    rows = rows[keep]
    # this coast is not everywhere where the map has it. so a house needs land under its floor, and a foot that reaches down to it.
    u, v = (g.ravel()[None] for g in np.meshgrid(np.linspace(-0.5, 0.5, 5), np.linspace(-0.5, 0.5, 5)))
    co, si = np.cos(rows[:, 4:5]), np.sin(rows[:, 4:5])
    x, z = rows[:, :1] + u * rows[:, 2:3] * co - v * rows[:, 3:4] * si, rows[:, 1:2] + u * rows[:, 2:3] * si + v * rows[:, 3:4] * co
    under = nd.map_coordinates(h, [z - NORTH - 0.5, x - WEST - 0.5], order=1, mode="nearest")
    stands = rows[:, 5] - under.mean(1) < 1.5
    rows, under = rows[stands], under.min(1)[stands]
    rows[:, 5] = np.where(rows[:, 5] - under > 0.6, under + 0.3, rows[:, 5])
    views = Views(surface(h, rows))
    co, si = np.cos(rows[:, 4]), np.sin(rows[:, 4])
    seen, close = np.zeros((len(rows), 4), int), np.full((len(rows), 4), 1e9)
    for k, (a, b) in enumerate(SIDES):
        nx, nz = a * co - b * si, a * si + b * co
        span, deep = (rows[:, 2], rows[:, 3] / 2) if a == 0 else (rows[:, 3], rows[:, 2] / 2)
        for t in (-0.38, 0.0, 0.38):
            for lift in (0.25, 0.6, 0.95):
                x, z = rows[:, 0] + nx * (deep + 0.8) - nz * span * t, rows[:, 1] + nz * (deep + 0.8) + nx * span * t
                n, far = views.sees(x, rows[:, 5] + (rows[:, 6] - rows[:, 5]) * lift, z, (nx, nz))
                seen[:, k] += n
                close[:, k] = np.minimum(close[:, k], far)
    dice = np.random.default_rng(7)
    shares = np.cumsum([share for _, share in paints]) / sum(share for _, share in paints)
    out = []
    for q, (x, z, w, d, turn, low, high, kind, slope, use, _) in enumerate(rows):
        sides = sum(1 << k for k in range(4) if seen[q, k])
        if not sides: continue
        near = close[q].min()
        fine = 1.6 if near < 80 else 1 if near < 280 else 0.5
        # the ground floor opens where the street in front is level with the foot of the wall.
        street = 0
        for k, (a, b) in enumerate(SIDES):
            nx, nz = a * co[q] - b * si[q], a * si[q] + b * co[q]
            deep = (d if a == 0 else w) / 2 + 3
            i, j = int(z + nz * deep - NORTH), int(x + nx * deep - WEST)
            if seen[q, k] and abs(h[i, j] - low) < 1.6: street |= 1 << k
        paint = paints[int(np.searchsorted(shares, dice.random()))][0]
        shade = dice.uniform(0.93, 1.04)
        out.append([*(round(float(v), 1) for v in (x, z, w, d)), round(float(turn) % (2 * np.pi), 3), round(float(low) - 0.6, 1), round(float(high), 1), int(kind), round(float(slope), 2), sides, fine, int(dice.integers(1, 256)), int(dice.integers(0, 4)) * 8, [min(255, round(v * shade)) for v in paint], int(dice.choice(8, p=[0.27, 0.23, 0.15, 0.10, 0.06, 0.09, 0.07, 0.03])), street])
    out += waterfront()
    path = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia/town.json"
    path.write_text(json.dumps({"houses": out, "quay": [[round(x, 1), round(z, 1)] for x, z in quay]}, separators=(",", ":")))
    say(len(out), "houses with", sum(bin(o[9]).count("1") for o in out), "walls,", path.stat().st_size, "bytes")

if __name__ == "__main__":
    {"houses": houses, "write": write}[sys.argv[1]]()
