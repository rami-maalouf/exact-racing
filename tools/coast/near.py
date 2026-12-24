# the land that the circuit stands on, on a grid of one metre: real ground in the north, a flat cape under the road.
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from geo import fetch
from place import SEA, road, smooth, town

WEST, NORTH, EAST, SOUTH = -280, -1000, 1000, 460
# the laser scans of the old town: west, south, east, north, and the size of a cell.
LASER = 1062000, 6307200, 1063200, 6308900, 0.5
# where the land ends. the west side is the promenade, then the harbour, then the lower town.
shore = [(-19.5, 150), (-19.5, -247), (-96, -250), (-118, -262), (-150, -262), (-172, -300), (-166, -360), (-150, -430), (-140, -520), (-160, -700), (-220, -1000),
    (1000, -1000), (1000, -470), (900, -400), (800, -322), (722, -236), (650, -182), (606, -156), (562, -152), (541, -136)]
def beside(first, last, step, side):
    """points beside the road, `side` metres to the right of its middle."""
    line = road()
    pick = line[(line[:, 0] >= first) & (line[:, 0] <= last)][::step]
    return [(float(x + side * np.cos(h)), float(z + side * np.sin(h))) for _, x, z, h, *_ in pick]
# from the fifth corner to the harbour the sea starts right behind the barrier, so that the driver looks down on it.
# only some noses of rock reach further, and the pines stand on them: station, half length and how far they reach.
noses = [(1350, 17, 3.2), (1422, 11, 2.2), (1494, 21, 5.4), (1570, 17, 4.8), (1652, 27, 5.6), (1716, 13, 4.0), (1770, 10, 2.0), (1842, 9, 2.4), (1990, 15, 3.4)]
def rocks(first, last, step=4):
    """the edge of the rocks along the road."""
    line = road()
    pick = line[(line[:, 0] >= first) & (line[:, 0] <= last)][::step]
    s, x, z, h = pick[:, :4].T
    out = 13.9 + 0.35 * np.sin(s * 0.41) + 0.25 * np.sin(s * 0.93 + 1)
    for middle, half, far in noses: out = np.maximum(out, 13.9 + far * np.cos(np.clip((s - middle) / half, -1, 1) * np.pi / 2) ** 0.8)
    return [(float(a), float(b)) for a, b in zip(x - out * np.cos(h), z - out * np.sin(h))]
shore += rocks(1294, 2076) + beside(2084, 2262, 22, -17.2)
# the lighthouse stands on a rock of its own, off the hairpin. a causeway on arches leads to it.
def ring(grow=0.0):
    """the edge of that rock, or a line some metres outside it."""
    return [(294 + r * np.cos(a), 391 + 0.86 * r * np.sin(a)) for a in np.arange(0, 2 * np.pi, np.pi / 14) for r in [12.5 + 1.7 * np.sin(3 * a + 1) + 1.1 * np.sin(7 * a) + grow]]
islet = ring()
# salt pans fill the land inside of the first corners. their edge, clockwise from the pits: the straight, the third
# corner, the run to the hairpin, and a tongue of land for the mill. the water stands a little below the road.
PAN = -0.42
pans = [(22, -16), (22, -196)] + beside(216, 446, 23, 18.6) + beside(500, 688, 14, 16.8) + beside(688, 688, 1, 36) + beside(722, 722, 1, 38) + [(112, -58), (101, -34), (97, -16)]
# a lagoon in the middle of the fields, where fishermen lower a net from a house on piles. its shore, clockwise from the
# bend over the cafe, around the foot of the olive hill and along the low fields.
lagoon = beside(822, 954, 22, 19.5) + [(338, -30), (352, -12), (346, 8), (342, 28), (347, 50), (360, 71), (378, 88), (400, 97), (396, 116), (364, 128), (330, 132), (302, 134), (276, 119), (247, 112), (216, 117), (188, 124), (167, 112), (157, 88), (158, 64), (170, 48)]
def beach(inward, step=6.0):
    """corners along the edge of the pans, some metres inside of it."""
    line = np.array(pans + pans[:1]); spots = []
    for (ax, az), (bx, bz) in zip(line, line[1:]):
        long = np.hypot(bx - ax, bz - az); tx, tz = (bx - ax) / long, (bz - az) / long
        for u in np.arange(0, long, step): spots.append((ax + tx * u - tz * inward, az + tz * u + tx * inward))
    return spots
# the quay wall below the old town. the street on it stands 4.3 metres above the road.
quay = [(-118, -262), (-96, -272), (-66, -282), (-30, -286), (0, -289), (30, -293), (60, -301), (100, -305), (160, -311), (235, -310), (262, -299)]
# past the bridge it runs on to the rock.
quay += [p for p in beside(985, 1148, 18, -20.5) if p[0] > 275]
STREET = 4.3

def grid():
    return np.meshgrid(np.arange(WEST, EAST) + 0.5, np.arange(NORTH, SOUTH) + 0.5)

def filled(points):
    im = Image.new("1", (EAST - WEST, SOUTH - NORTH))
    ImageDraw.Draw(im).polygon([(x - WEST, z - NORTH) for x, z in points], fill=1)
    return np.asarray(im)

def ahead(points):
    """metres to the edge of a shape, positive inside it."""
    m = filled(points)
    return nd.distance_transform_edt(m) - nd.distance_transform_edt(~m)

def scanned(x, z):
    """rows and columns of some points in the laser scans."""
    e, n = town.source(x, z)
    return [(LASER[3] - n) / LASER[4] - 0.5, (e - LASER[0]) / LASER[4] - 0.5]

def outline(x, z, w, d, turn):
    c, s = np.cos(turn), np.sin(turn)
    return [(x + u * c - v * s, z + u * s + v * c) for u, v in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2))]

def rise(x, z):
    """the round hill of the lavender in the loop of the road. it is level under the farm on its top. lavender.js knows the same hill."""
    t = np.clip((52 - np.hypot(x - 247, z + 58)) / 35, 0, 1)
    return 4.6 * t * t * (3 - 2 * t)

def land(cut=True):
    """heights over the road, metres to the middle of the road, and where the real ground is."""
    x, z = grid()
    line = road()
    away = cKDTree(line[:, 1:3]).query(np.column_stack([x.ravel(), z.ravel()]))[0].reshape(x.shape)
    real = nd.map_coordinates(fetch("ground", *LASER), scanned(x, z), order=1, mode="nearest") + SEA
    north = ahead(quay + beside(1152, 1180, 14, -20.5) + [(640, -110), (1000, -110), (1000, -1000), (-280, -1000), (-280, -262)])
    # the street on the wall stays level, and the hill begins behind it.
    h = np.where(north > 0, np.maximum(real, np.minimum(STREET, 0.4 + north * 2.0)), 0.0)
    # a cut through the hill keeps the road free, with a steep face of rock.
    h = np.minimum(h, np.maximum(0.0, (away - 17.0) * 3.4))
    rock = ahead(islet)
    edge = np.maximum(ahead(shore), rock)
    # the shore: a wall of stone holds the promenade and the harbour, low rocks lie along the cape, and high cliffs
    # stand where the hill reaches the sea.
    pic = Image.new("1", (EAST - WEST, SOUTH - NORTH), 1)
    for line in ([(-19.5, 150), (-19.5, -247)], beside(2084, 2262, 4, -17.2)):
        ImageDraw.Draw(pic).line([(a - WEST, b - NORTH) for a, b in line], fill=0)
    walled = nd.distance_transform_edt(np.asarray(pic)) < 9
    h = np.where(edge > 0, np.minimum(h, np.maximum(edge - 1.5, 0) * 2.6), np.maximum(SEA - 6.0, np.minimum(0.0, np.where(walled, edge * 6, 0.6 + edge * 0.62))))
    h = np.where(rock > -9, np.minimum(1.5, np.where(rock > 0, 0.35 + rock * 0.3, 0.35 + rock * 0.95)) + 0.5 * np.sin(x * 0.9) * np.sin(z * 0.8 + 1), h)
    if cut: h = behind_rock(h, x, z, away)
    return h.astype(np.float32), away.astype(np.float32), north.astype(np.float32), edge.astype(np.float32)

def bluff(h):
    """the foot of the high rock where the road cuts the hill, a corner every metre from the end of the quay to the sea. the hill is on the left."""
    from skimage.measure import find_contours
    start, end = np.array(beside(1147, 1147, 1, -30)[0]), np.array([602.0, -166.0])
    best = None
    for line in find_contours(h, 9.0):
        p = np.column_stack([line[:, 1] + WEST + 0.5, line[:, 0] + NORTH + 0.5])
        a, b = np.hypot(*(p - start).T), np.hypot(*(p - end).T)
        if best is None or a.min() + b.min() < best[0]: best = (a.min() + b.min(), p, int(a.argmin()), int(b.argmin()))
    _, p, i, j = best
    p = p[min(i, j):max(i, j) + 1]
    if i > j: p = p[::-1]
    def even(p):
        run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
        return np.column_stack([np.interp(np.arange(0, run[-1]), run, p[:, k]) for k in (0, 1)])
    p = even(p)
    p = even(nd.gaussian_filter1d(p, 5, axis=0, mode="nearest"))
    along = np.gradient(p, axis=0); along /= np.hypot(*along.T)[:, None]
    # the rock hangs over this line and stands back from it, so it lies a little outside of the old face, but never close to the road.
    p, near = p + np.column_stack([-along[:, 1], along[:, 0]]) * 2.5, cKDTree(road()[:, 1:3])
    for _ in range(6):
        gap, k = near.query(p)
        p = p + (p - road()[k, 1:3]) / gap[:, None] * np.maximum(17.0 - gap, 0)[:, None]
        p = even(nd.gaussian_filter1d(p, 2.5, axis=0, mode="nearest"))
    return p

def behind_rock(h, x, z, away):
    """the land behind the face of rock that tools/coast/cliff.py makes, and some rubble before it."""
    line = bluff(h)
    far, k = cKDTree(line).query(np.column_stack([x.ravel(), z.ravel()]), distance_upper_bound=26)
    k = np.minimum(k, len(line) - 1)
    along = np.gradient(line, axis=0); along /= np.hypot(*along.T)[:, None]
    into = (x.ravel() - line[k, 0]) * along[k, 1] - (z.ravel() - line[k, 1]) * along[k, 0]
    behind = np.where(np.isfinite(far), np.copysign(np.minimum(far, 26), into), 26).reshape(x.shape)
    u = k.reshape(x.shape).astype(float)
    # at both ends the rock comes out of the slope, so the land goes back to its own face over some metres.
    share = smooth(1, 12, u) * (1 - smooth(168, 178, u)) * np.isfinite(far).reshape(x.shape)
    # the caves reach seven metres into the rock, and behind them the land stands up as steep as the rock does.
    back = np.minimum(h, np.maximum(0, (behind - 7.6) * 12))
    h = h + (back - h) * share
    rubble = 0.55 * smooth(-2.6, -0.2, behind) * smooth(14.4, 15.6, away)
    return np.where((share > 0) & (behind < 6), np.maximum(h, rubble * share), h)

def eyes():
    """the places that see the coast: the chase camera every fifteen metres, and the garage."""
    line = road()[::15]
    back = np.stack([line[:, 1] - np.sin(line[:, 3]) * 7, line[:, 2] + np.cos(line[:, 3]) * 7], 1)
    return np.concatenate([back, [[6.0, 47.0]]])

class Views:
    """what every eye sees over a grid of heights: for each bearing, how high the land in front reaches."""
    def __init__(self, top, height=1.9, reach=1300, rays=4096):
        self.eye, self.height, self.reach, self.rays = eyes(), height, reach, rays
        bearing = (np.arange(rays) + 0.5) / rays * 2 * np.pi
        way = np.arange(2, reach) + 0.5
        self.horizon = np.empty((len(self.eye), rays, len(way)), np.float16)
        for k, (ex, ez) in enumerate(self.eye):
            c = np.clip((ex + np.sin(bearing)[:, None] * way - WEST).astype(np.int32), 0, EAST - WEST - 1)
            r = np.clip((ez - np.cos(bearing)[:, None] * way - NORTH).astype(np.int32), 0, SOUTH - NORTH - 1)
            self.horizon[k] = np.maximum.accumulate((top[r, c] - height) / way, 1)
    def sees(self, x, y, z, facing=None, slack=0.002, near=2.0):
        """how many eyes see each point. `facing` is the outward normal of its wall."""
        count = np.zeros(len(x), np.int32)
        nearest = np.full(len(x), 1e9, np.float32)
        for k, (ex, ez) in enumerate(self.eye):
            dx, dz = x - ex, z - ez
            far = np.hypot(dx, dz)
            ray = ((np.arctan2(dx, -dz) / (2 * np.pi)) % 1 * self.rays).astype(np.int32) % self.rays
            step = np.clip(far - near - 2.5, 0, self.reach - 3).astype(np.int32)
            ok = ((y - self.height) / np.maximum(far, 1) >= self.horizon[k][ray, step] - slack) & (far < self.reach)
            if facing is not None: ok &= dx * facing[0] + dz * facing[1] < 0
            count += ok
            nearest = np.where(ok, np.minimum(nearest, far), nearest)
        return count, nearest
