"""Shared design stations for the sports coupe, saloon and crossover."""

import itertools
from dataclasses import dataclass
from math import cos, pi, sin

from geometry import BLACK, CARBON, WHITE, V, X, Y, Z, mix, samples, signed, spline


@dataclass(frozen=True)
class Profile:
    # each transverse station specifies z, half breadth, shoulder y and centre y.
    sections: list
    sill: float
    bow: tuple
    # glasshouse and roof coordinates are rear z, front z and half breadth.
    cowl: tuple
    roof: tuple
    height: float
    arch: float
    power: float


profiles = {
    "vector": Profile(
        [
            (-2.232, 0.879, 0.742, 0.816),
            (-2.088, 0.946, 0.788, 0.849),
            (-1.793, 0.998, 0.814, 0.856),
            (-1.386, 1.022, 0.822, 0.871),
            (-1.061, 1.007, 0.813, 0.864),
            (-0.708, 0.949, 0.781, 0.836),
            (0.041, 0.923, 0.721, 0.784),
            (0.767, 0.948, 0.721, 0.78),
            (1.144, 0.975, 0.769, 0.755),
            (1.401, 0.993, 0.786, 0.719),
            (1.618, 0.984, 0.754, 0.683),
            (1.885, 0.958, 0.636, 0.595),
            (2.15, 0.908, 0.488, 0.541),
            (2.254, 0.813, 0.451, 0.486),
        ],
        0.137,
        (0.131, 0.212),
        (-1.488, 1.175, 0.817),
        (-0.699, 0.214, 0.605),
        1.254,
        0.402,
        1.0,
    ),
    "avenue": Profile(
        [
            (-2.246, 0.805, 0.869, 1.004),
            (-2.073, 0.873, 0.935, 1.016),
            (-1.755, 0.915, 0.957, 1.004),
            (-1.311, 0.931, 0.946, 0.978),
            (-0.893, 0.914, 0.913, 0.954),
            (0, 0.897, 0.879, 0.911),
            (0.713, 0.905, 0.87, 0.92),
            (1.185, 0.923, 0.865, 0.906),
            (1.469, 0.932, 0.85, 0.874),
            (1.859, 0.914, 0.796, 0.811),
            (2.161, 0.881, 0.739, 0.751),
            (2.279, 0.784, 0.667, 0.728),
        ],
        0.165,
        (0.172, 0.181),
        (-1.854, 1.191, 0.837),
        (-0.901, 0.349, 0.632),
        1.448,
        0.403,
        0.955,
    ),
    "highland": Profile(
        [
            (-2.033, 0.884, 1.054, 1.151),
            (-1.815, 0.941, 1.079, 1.154),
            (-1.293, 0.968, 1.061, 1.109),
            (-0.735, 0.945, 1.006, 1.075),
            (0.004, 0.93, 0.981, 1.047),
            (0.85, 0.952, 0.968, 1.052),
            (1.237, 0.97, 0.989, 1.026),
            (1.644, 0.958, 0.947, 0.99),
            (1.892, 0.929, 0.904, 0.944),
            (2.073, 0.843, 0.811, 0.913),
        ],
        0.211,
        (0.118, 0.149),
        (-1.995, 1.167, 0.869),
        (-1.634, 0.488, 0.722),
        1.653,
        0.467,
        0.805,
    ),
    "biscuit": Profile(
        [
            (-1.55, 0.72, 0.85, 0.92),
            (-1.35, 0.76, 0.9, 0.96),
            (-0.95, 0.78, 0.92, 0.98),
            (-0.5, 0.77, 0.92, 0.98),
            (0.0, 0.76, 0.92, 0.98),
            (0.5, 0.77, 0.92, 0.98),
            (0.95, 0.78, 0.92, 0.98),
            (1.25, 0.76, 0.9, 0.96),
            (1.45, 0.72, 0.85, 0.92),
            (1.55, 0.68, 0.8, 0.88),
        ],
        0.18,
        (0.08, 0.12),
        (-1.45, 0.8, 0.74),
        (-1.45, 0.4, 0.72),
        1.62,
        0.32,
        0.9,
    ),
    "nightjar": Profile(
        [
            (-2.25, 0.86, 0.58, 0.64),
            (-2.05, 0.94, 0.66, 0.72),
            (-1.6, 0.99, 0.72, 0.78),
            (-1.1, 1.0, 0.74, 0.8),
            (-0.5, 0.99, 0.73, 0.79),
            (0.1, 0.97, 0.71, 0.77),
            (0.7, 0.96, 0.69, 0.75),
            (1.2, 0.95, 0.65, 0.71),
            (1.7, 0.93, 0.58, 0.64),
            (2.05, 0.9, 0.5, 0.56),
            (2.25, 0.86, 0.44, 0.5),
        ],
        0.12,
        (0.1, 0.16),
        (-1.35, 0.75, 0.6),
        (-1.05, 0.3, 0.52),
        1.12,
        0.37,
        1.0,
    ),
    "marlow": Profile(
        [
            (-2.05, 0.86, 0.62, 0.68),
            (-1.85, 0.9, 0.66, 0.72),
            (-1.32, 0.93, 0.7, 0.76),
            (-0.7, 0.91, 0.72, 0.78),
            (0.0, 0.9, 0.72, 0.78),
            (0.7, 0.91, 0.71, 0.77),
            (1.32, 0.93, 0.68, 0.73),
            (1.65, 0.9, 0.62, 0.67),
            (1.9, 0.86, 0.55, 0.6),
            (2.05, 0.8, 0.5, 0.55),
        ],
        0.14,
        (0.1, 0.14),
        (-1.7, 0.9, 0.72),
        (-1.2, 0.3, 0.55),
        0.95,
        0.36,
        0.85,
    ),
    "pepper": Profile(
        [
            (-1.79, 0.84, 0.9, 0.955),
            (-1.62, 0.89, 0.925, 0.965),
            (-1.18, 0.915, 0.93, 0.965),
            (-0.7, 0.885, 0.9, 0.95),
            (0.0, 0.87, 0.875, 0.93),
            (0.7, 0.885, 0.87, 0.93),
            (1.18, 0.915, 0.865, 0.905),
            (1.5, 0.9, 0.815, 0.85),
            (1.73, 0.87, 0.75, 0.785),
            (1.85, 0.8, 0.7, 0.735),
        ],
        0.165,
        (0.09, 0.13),
        (-1.7, 0.98, 0.79),
        (-1.36, 0.3, 0.63),
        1.4,
        0.372,
        0.8,
    ),
}


def clamp(x):
    return min(1, max(0, x))


class Shell:
    """All attached panels follow the same section curves as the painted shell."""

    def __init__(self, spec, mobile, traffic=False):
        self.spec = spec
        self.shape = profiles[spec.name]
        self.gt = spec.name == "vector"
        self.suv = spec.name == "highland"
        self.mobile = mobile
        self.traffic = traffic
        self.ends = (self.shape.sections[0][0], self.shape.sections[-1][0])

    def count(self, full, medium, far):
        return far if self.traffic else medium if self.mobile else full

    def section(self, z):
        return spline(self.shape.sections, z)

    def depth(self, z, u):
        # bow each corner into the side of the car. the wheel arches stay round.
        front = z > 0
        d = abs(z - self.ends[front])
        weight = clamp(1 - d / (0.385 if self.gt and front else 0.357))
        return z - (1 if front else -1) * self.shape.bow[front] * weight**2 * abs(u) ** 3.7

    def hood(self, z, u):
        w, y, h = self.section(z)
        f = abs(u)
        # the front wheel blisters stand above the gt's low bonnet.
        rise = 0.047 if self.gt else 0.051
        arch = clamp((z - 0.62) * 1.87) * clamp((2.26 - z) * 2.8) if self.gt else 0
        crown = mix(h, y + rise, f * f * (3 - 2 * f))
        crown += (0.012 + 0.025 * arch) * max(0, 1 - abs(f - 0.818) / 0.291) ** 1.35
        crown -= rise * f**25
        crown -= (
            (0.026 if self.gt else 0.015)
            * clamp((z - 0.822) * 1.8)
            * clamp((2.302 - z) * 3.41)
            * max(0, 1 - abs(f - 0.545) / 0.183)
        )
        return V((w * u, crown, self.depth(z, u)))

    def flank(self, z, y, off=0):
        w, belt, _ = self.section(z)
        t = clamp((belt - y) / (belt - self.shape.sill))
        near = min(abs(z - a) for a in self.spec.axles)
        wheel = clamp((self.shape.arch + 0.154 - near) * 5)
        # break the reflection below the door handles, then tuck in to the skirt.
        recess = sin(pi * clamp((t - 0.185) / 0.8)) ** 1.5
        waist = (0.047 if self.gt else 0.025) * (1 - wheel * 0.87)
        x = w + 0.007 * clamp(t * 8) - waist * recess - (0.044 - wheel * 0.027) * t**5
        if not self.gt:
            x += 0.006 * (1 - wheel) * max(0, 1 - abs(0.16 - t) / 0.065)
        if self.gt:
            x -= 0.062 * clamp((0.648 - abs(z + 0.312)) * 1.62) * recess
        return V((x + off, y, self.depth(z, 1)))

    def face(self, front, u, y, lift=0):
        z = self.ends[front]
        a = self.flank(z, y)
        d = self.depth(z, u)
        sign = 1 if front else -1
        # soften the chin and roll over the upper edge of each bumper.
        h = self.section(z)[1]
        f = clamp((h - y) / (h - self.shape.sill))
        d += sign * ((0.012 * sin(pi * f) - 0.019 * f**4) * (1 - abs(u) ** 2) + lift)
        if not front:
            # leave a flat plate mounting surface in the raised centre bezel.
            d = mix(d, self.spec.plate[2] + 0.031 - lift, clamp((0.53 - abs(u)) * 4))
        return V((a.x * u, y, d))

    def arch_path(self, centre, extra=0):
        r = self.shape.arch + extra
        power = self.shape.power
        lower = [(centre - r - 0.023, self.shape.sill), (centre - r - 0.004, self.spec.radius - 0.095)]
        across = [
            (centre + r * signed(sin(a), power), self.spec.radius + r * max(0, cos(a)) ** power)
            for a in samples(-pi / 2, pi / 2, self.count(28, 18, 10))
        ]
        return lower + across + [(2 * centre - z, y) for z, y in reversed(lower)]

    def panels(self, p):
        paint, trim = p["Paint"], p["Trim"]
        shape = self.shape
        arcs = [self.arch_path(z) for z in self.spec.axles]
        sill = shape.sill
        # sample the upper fender less often in the distant traffic mesh.
        ts = [0, 0.12, 0.255, 0.41, 0.54, 0.59, 0.645, 0.732, 0.818, 0.892, 0.945, 0.975, 0.992, 1]
        ys = [0, 0.044, 0.159, 0.189, 0.236, 0.325, 0.415, 0.517, 0.613, 0.708, 0.81, 0.903, 1]
        if self.mobile:
            ts, ys = (
                [0, 0.22, 0.41, 0.59, 0.64, 0.818, 0.916, 0.975, 1],
                [0, 0.15, 0.208, 0.361, 0.55, 0.721, 0.87, 1],
            )
        if self.traffic:
            ts, ys = [0, 0.55, 0.855, 1], [0, 0.29, 1]
        self.u = [-t for t in reversed(ts[1:])] + ts
        edge = [
            (z, sill)
            for z, *_ in shape.sections
            if all(abs(z - axle) > shape.arch + 0.024 for axle in self.spec.axles)
        ]
        if not self.traffic:
            spans = [
                (self.ends[0], arcs[0][0][0]),
                (arcs[0][-1][0], arcs[1][0][0]),
                (arcs[1][-1][0], self.ends[1]),
            ]
            for a, b in spans:
                edge.extend((z, sill) for z in samples(a, b, self.count(13, 6, 0))[1:-1])
        edge = sorted(edge + arcs[0] + arcs[1])
        rows = []
        for z, low in edge:
            belt = self.section(z)[1]
            side = [self.flank(z, mix(belt, low, t)) for t in ys[1:]]
            rows.append([(-v.x, v.y, v.z) for v in reversed(side)] + [self.hood(z, u) for u in self.u] + side)
        paint.grid(rows, Y)
        for front, z in enumerate(self.ends):
            belt = self.section(z)[1]
            paint.grid(
                [[self.hood(z, u) for u in self.u]]
                + [[self.face(front, u, mix(belt, sill, t)) for u in self.u] for t in ys[1:]],
                Z if front else -Z,
            )
        with p.pair():
            for c, arc in zip(self.spec.axles, arcs):
                edges = [self.flank(z, y, 0.004) for z, y in arc]
                width = 0.059 if self.suv else 0.016 if self.gt else 0.022
                roll = [self.flank(z, y, 0.006) for z, y in self.arch_path(c, width)]
                outer = [self.flank(z, y, 0.001) for z, y in self.arch_path(c, width + 0.012)]
                lip = trim if self.suv else paint
                lip.grid([edges, roll, outer], X, CARBON if self.suv else WHITE)
                trim.grid([edges, [(0.579, q.y, q.z) for q in edges]], colour=0x13161C)
                trim.polygon([(0.579, q.y, q.z) for q in edges], X, BLACK)
            start, stop = arcs[0][-1][0], arcs[1][0][0]
            skirt = []
            for z in samples(start, stop, self.count(19, 8, 3)):
                low = self.flank(z, sill)
                top = self.flank(z, sill + (0.102 if self.suv else 0.052), 0.003)
                skirt.append(
                    [
                        top,
                        low + V((0.056, -0.008, 0)),
                        low + V((0.051, -0.04, 0)),
                        low + V((-0.009, -0.044, 0)),
                    ]
                )
            trim.grid(skirt, X, 0x252932 if self.suv else CARBON)
            if not self.traffic:
                p["Metal"].tube([row[1] for row in skirt], 0.007, 0x414751 if self.gt else 0xA2ADBA, 5)
        trim.box((0, sill - 0.018, 0.02), (1.263, 0.036, self.ends[1] - self.ends[0] - 0.232), BLACK)

    def canopy(self, s, t, u, offset=0):
        # s goes from the rear window to the windscreen, t rises from
        # the sill to the roof rail. u runs across the car from -1 to 1.
        shape = self.shape
        z0 = mix(*shape.cowl[:2], s)
        z1 = mix(*shape.roof[:2], s)
        a = 2 * s - 1
        base_z = z0 - (0.161 if self.gt else 0.136) * u * u * a
        top_z = z1 - 0.085 * u * u * a
        belt = self.hood(base_z, shape.cowl[2] * u / self.section(base_z)[0])
        top_y = shape.height - 0.065 * u * u - 0.04 * a * a
        x = mix(shape.cowl[2], shape.roof[2], t) + sin(pi * t) * 0.025
        if self.gt:
            x *= 1 - 0.095 * (1 - s) ** 3
        y = mix(belt.y - 0.051, top_y, t) + 0.023 * sin(pi * t)
        z = mix(belt.z, top_z, t) + a * sin(pi * t) * 0.068
        return V((u * x + offset * u, y + offset * t, z + offset * a))

    def glasshouse(self, p):
        paint, trim, glass = p["Paint"], p["Trim"], p["Glass"]
        dark = 0x1C2734 if self.traffic else 0x172230
        rail = trim if self.suv else paint
        tint = CARBON if self.suv else WHITE
        res = self.count(20, 12, 6)
        span = samples(-1, 1, res)
        # dark window seals sit between the pillar and the laminates.
        for front in (0, 1):
            normal = Z if front else -Z
            for a, b, seam in [(0, 0.154, True), (0.154, 0.933, False), (0.933, 1, True)]:
                sheet = trim if seam else glass
                ts = [a, b] if seam else samples(a, b, self.count(7, 4, 2))
                sheet.grid(
                    [[self.canopy(front, t, u) for u in span] for t in ts], normal, CARBON if seam else dark
                )
        with p.pair():
            rear = 0.175 if self.gt else 0.091
            divider = 0.573 if self.suv else 0.555
            sections = [(0, rear, rail, tint), (rear, rear + 0.013, trim, BLACK)]
            if self.gt:
                sections += [
                    (rear + 0.013, 0.375, glass, dark),
                    (0.375, 0.398, trim, BLACK),
                    (0.398, 0.955, glass, dark),
                ]
            else:
                sections += [
                    (rear + 0.013, divider - 0.023, glass, dark),
                    (divider - 0.023, divider + 0.021, trim, BLACK),
                    (divider + 0.021, 0.955, glass, dark),
                ]
            sections += [(0.955, 0.97, trim, BLACK), (0.97, 1, rail, tint)]
            heights = [0, 0.112, 0.16, 0.481, 0.772, 0.92, 0.962, 1]
            if self.traffic:
                heights = [0, 0.163, 0.921, 1]
            for i, (a, b, material, colour) in enumerate(sections):
                along = samples(a, b, max(1, round((b - a) * self.count(30, 16, 8))))

                def point(s, t):
                    # the c-pillar and the belt rise towards the rear.
                    r = (
                        s
                        + 0.13 * t * max(0, 1 - abs(s - rear) * 3.9)
                        - 0.051 * t * max(0, 1 - abs(s - divider) * 6)
                    )
                    rise = (0.179 if self.gt else 0.083) * clamp((0.34 - s) * 4)
                    return self.canopy(r, t + rise * sin(pi * t) ** 0.79, 1)

                grid = [[point(s, t) for s in along] for t in heights]
                for j, (a_row, b_row) in enumerate(itertools.pairwise(grid)):
                    seam = j in [0, len(heights) - 2]
                    gasket = not self.traffic and j in [1, len(heights) - 3]
                    if seam:
                        (paint if j == 0 else rail).grid([a_row, b_row], X, WHITE if j == 0 else tint)
                    elif gasket and i not in (0, len(sections) - 1):
                        trim.grid([a_row, b_row], X, BLACK)
                    else:
                        material.grid([a_row, b_row], X, colour)
                if not self.traffic and i not in (0, len(sections) - 1):
                    for j in [1, -2]:
                        p["Metal"].tube(
                            grid[j],
                            0.006 if self.gt else 0.009,
                            0xA2ABAF if not (self.gt or self.suv) else 0x353E45,
                            5,
                        )
        roof = samples(0, 1, self.count(9, 5, 2))
        rail.grid([[self.canopy(s, 1, u) for u in span] for s in roof], Y, tint)
        if self.traffic:
            return
        if not self.gt:
            glass.grid(
                [
                    [self.canopy(s, 1, u, 0.005) for u in samples(-0.838, 0.838, res)]
                    for s in samples(0.149, 0.878, 6)
                ],
                Y,
                0x15202B,
            )
        if self.suv:
            with p.pair():
                points = [self.canopy(s, 1, 0.907, 0.035) for s in samples(0.056, 0.863, 13)]
                for pt in [points[0], points[-1]]:
                    trim.tube([pt - 0.067 * Y, pt], 0.024, BLACK)
                p["Metal"].tube(points, (0.023, 0.026), 0x9DA5B4, 9, caps=True)
        if self.suv:
            y = self.shape.height - 0.042
            z = self.shape.roof[0]
            spoiler = trim if self.suv else paint
            spoiler.grid(
                [
                    [(u * self.shape.roof[2], y - 0.058 * u * u, t + 0.09 * u * u) for u in span]
                    for t in [z - 0.167, z + 0.047]
                ],
                Y,
                tint,
            )
            trim.tube(
                [(u * self.shape.roof[2], y - 0.058 * u * u, z - 0.156 + 0.09 * u * u) for u in span],
                0.014,
                BLACK,
                8,
                caps=True,
            )
        # one-piece wipers with metal pivot arms.
        if not self.mobile:
            for a, b in [(-0.941, -0.074), (-0.019, 0.864)]:
                p["Trim"].tube(
                    [self.canopy(1, 0.19 + 0.024 * t, mix(a, b, t), 0.009) for t in samples(0, 1, 10)],
                    0.01,
                    BLACK,
                    5,
                )
                trim.tube(
                    [self.canopy(1, 0.116, b - 0.074, 0.007), self.canopy(1, 0.199, (a + b) / 2, 0.012)],
                    0.011,
                    CARBON,
                    5,
                )

    def cockpit(self, p):
        # upholster the shelf under the glass in dark material. seats and dash
        # stay separate from the opaque shell so distant cars can drop them.
        trim, seat = p["Trim"], p["Cockpit"]
        edge = self.count(20, 12, 4)
        ts = samples(0, 1, edge)
        trim.grid([[self.canopy(s, 0.11, u) for u in samples(-1, 1, edge)] for s in ts], Y, 0x191D25)
        h = self.shape.height
        dash = [self.canopy(1, 0.154, u) for u in samples(-0.988, 0.988, edge)]
        seat.grid(
            [dash, [a + V((0, 0.037, -0.077)) for a in dash], [a - 0.213 * Z for a in dash]], Y, 0x343743
        )
        with p.pair():
            z = -0.237 if self.gt else -0.115
            y = h - 0.243
            seat.loft(
                [
                    (z - 0.141, 0.139, y - 0.291, y - 0.044, 0.355),
                    (z - 0.068, 0.218, y - 0.384, y, 0.355),
                    (z + 0.054, 0.19, y - 0.298, y - 0.023, 0.355),
                ],
                0x20252F,
                sides=12,
                power=0.57,
            )
            seat.loft(
                [
                    (z - 0.149, 0.086, y - 0.053, y + 0.097, 0.36),
                    (z - 0.094, 0.119, y - 0.065, y + 0.108, 0.36),
                    (z - 0.022, 0.108, y - 0.07, y + 0.087, 0.36),
                ],
                0x303741,
                sides=12,
                power=0.55,
            )
            if not self.mobile:
                seat.tube(
                    [
                        (0.229, y - 0.223, z + 0.048),
                        (0.231, y - 0.045, z + 0.014),
                        (0.283, y - 0.015, z + 0.018),
                    ],
                    0.014,
                    0x943A1C if self.gt else 0x757A81,
                )
        if not self.gt:
            # a parcel shelf, a full rear bench and three adjustable headrests.
            rear = -1.159 if self.suv else -1.09
            y = h - (0.256 if self.suv else 0.293)
            seat.loft(
                [
                    (rear - 0.165, 0.572, y - 0.275, y - 0.053),
                    (rear - 0.096, 0.634, y - 0.283, y),
                    (rear + 0.034, 0.585, y - 0.422, y - 0.061),
                ],
                0x232630,
                power=0.466,
                sides=14,
            )
            for x in [-0.382, 0, 0.382]:
                seat.loft(
                    [
                        (rear - 0.154, 0.107, y - 0.081, y + 0.106, x),
                        (rear - 0.04, 0.113, y - 0.092, y + 0.107, x),
                    ],
                    0x272D36,
                    power=0.56,
                    sides=12,
                )
            seat.box((0, h - 0.17, 0.39), (0.241, 0.075, 0.084), 0x191B21)
            seat.tube([(0, h - 0.17, 0.415), (0, h - 0.071, 0.307)], 0.017, BLACK, 6)
        # the nose is +z. looking forward from the chase camera puts the
        # driver's left hand on the positive x side of the car.
        x, y = 0.35, h - 0.356
        seat.tube(
            [
                (x + 0.171 * cos(a), y + 0.147 * sin(a), 0.344 + 0.035 * sin(a))
                for a in samples(0, 2 * pi, 24)
            ],
            0.021,
            0x1B1E22,
            7,
        )
        seat.box((x, y, 0.352), (0.164, 0.093, 0.09), 0x292D37)
        seat.tube([(x, y, 0.36), (x, y - 0.127, 0.733)], 0.047, BLACK, 9)
        for dx, dy in [(0.158, -0.019), (-0.158, -0.019), (0, -0.149)]:
            seat.tube([(x, y, 0.355), (x + dx, y + dy, 0.344 + dy * 0.234)], (0.017, 0.013), 0x5B6068, 6)
        self.occupant(p["Driver"], x, y)

    def occupant(self, driver, x, y):
        # keep the person separate from the seat so getting out leaves an empty cabin.
        sleeve = 0x252D3E if self.gt else 0x2A3D59
        hands = 0xC8CAC9 if self.gt else 0x926049
        z = -0.049 if self.gt else 0.027
        n = 10 if self.mobile else 14
        driver.ellipsoid((x, y - 0.051, z), (0.214, 0.156, 0.121), sleeve, sides=n, steps=6)
        for side in [-1, 1]:
            wrist = (x + side * 0.155, y, 0.339)
            driver.tube(
                [(x + side * 0.143, y + 0.012, z), (x + side * 0.188, y - 0.092, 0.16), wrist],
                0.043,
                sleeve,
                8,
            )
            driver.ellipsoid(wrist, (0.042, 0.06, 0.041), hands, sides=10, steps=6)
        driver.tube(
            [(x + 0.157, y + 0.069, z), (x + 0.103, y + 0.026, z + 0.109), (x - 0.117, y - 0.163, z + 0.1)],
            (0.022, 0.009),
            0x171921,
            6,
        )
        if not self.gt:
            driver.tube([(x, y + 0.022, z), (x, y + 0.138, z + 0.024)], 0.06, hands, 9)
            driver.loft(
                [
                    (z - 0.068, 0.047, y + 0.125, y + 0.224, x),
                    (z + 0.012, 0.083, y + 0.066, y + 0.252, x),
                    (z + 0.088, 0.073, y + 0.054, y + 0.227, x),
                    (z + 0.117, 0.039, y + 0.063, y + 0.193, x),
                ],
                hands,
                sides=n,
                power=0.72,
            )
            driver.loft(
                [
                    (z - 0.083, 0.052, y + 0.112, y + 0.228, x),
                    (z - 0.008, 0.095, y + 0.133, y + 0.265, x),
                    (z + 0.058, 0.089, y + 0.166, y + 0.27, x),
                    (z + 0.109, 0.057, y + 0.21, y + 0.247, x),
                ],
                0x201914,
                sides=n,
                power=0.79,
            )
            driver.ellipsoid((x, y + 0.155, z + 0.107), (0.08, 0.026, 0.031), 0x161D22, sides=n, steps=4)
            return

        driver.loft(
            [
                (-0.129, 0.072, 0.972, 1.117, x),
                (-0.052, 0.124, 0.921, 1.163, x),
                (0.041, 0.116, 0.917, 1.147, x),
                (0.108, 0.083, 0.932, 1.039, x),
                (0.141, 0.048, 0.943, 1.006, x),
            ],
            0xD5D4CF,
            power=0.68,
            sides=18,
        )
        for lo, hi, col in [(0.992, 1.087, 0x141C28), (1.083, 1.103, 0xDF4023)]:
            driver.grid(
                [
                    [
                        (x + 0.13 * signed(sin(a), 0.72), v, 0.147 * signed(cos(a), 0.77))
                        for a in samples(-1.801, 1.801, 16)
                    ]
                    for v in [lo, hi]
                ],
                Z,
                col,
            )


def coachwork(parts, spec, mobile):
    from coastal import coastal
    from hillclimb import hillclimb
    from kei import kei
    from night import night
    from trim import details

    shell = Shell(spec, mobile)
    shell.panels(parts)
    shell.glasshouse(parts)
    if spec.name != "biscuit":
        # biscuit's tall glass puts the shared seats at the wrong height;
        # kei() builds its own high bench and driver instead.
        shell.cockpit(parts)
    if spec.name == "pepper":
        hillclimb(shell, parts)
    elif spec.name == "marlow":
        coastal(shell, parts)
    elif spec.name == "biscuit":
        kei(shell, parts)
    elif spec.name == "nightjar":
        night(shell, parts)
    else:
        details(shell, parts)
