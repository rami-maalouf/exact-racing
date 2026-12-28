"""Surface tools in metres. X is transverse, Y is up, Z points forwards."""

import itertools
from contextlib import contextmanager
from math import cos, pi, sin, tau

from mathutils import Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
WHITE = 0xFFFFFF
CARBON = 0x1C212B
BLACK = 0x0C1017
STEEL = 0x929AA8


def mix(a, b, t):
    return a + (b - a) * t


def samples(a, b, count):
    return [mix(a, b, i / count) for i in range(count + 1)]


def signed(value, power):
    return abs(value) ** power if value >= 0 else -(abs(value) ** power)


def spline(keys, z):
    """Interpolate sections with a monotone cubic. Keep planar runs flat."""
    if z <= keys[0][0]:
        return keys[0][1:]
    if z >= keys[-1][0]:
        return keys[-1][1:]
    i = next(j for j in range(len(keys) - 1) if z <= keys[j + 1][0])
    a, b = keys[i], keys[i + 1]
    d = b[0] - a[0]
    t = (z - a[0]) / d

    def slope(j, k):
        def rate(n):
            x, y = keys[n], keys[n + 1]
            return (y[k] - x[k]) / (y[0] - x[0])

        if j == 0 or j == len(keys) - 1:
            return rate(i)
        left, right = rate(j - 1), rate(j)
        return 2 * left * right / (left + right) if left * right > 0 else 0.0

    return tuple(
        mix(a[k], b[k], t * t * (3 - 2 * t)) + d * t * (1 - t) * ((1 - t) * slope(i, k) - t * slope(i + 1, k))
        for k in range(1, len(a))
    )


def refine(keys, steps):
    return [
        (z, *spline(keys, z)) for a, b in itertools.pairwise(keys) for z in samples(a[0], b[0], steps)[:-1]
    ] + [keys[-1]]


def through(points, steps):
    """A smooth path through every point, for a bend that turns back on itself."""
    points = [V(p) for p in points]
    line = [2 * points[0] - points[1], *points, 2 * points[-1] - points[-2]]
    path = []
    for a, b, c, d in zip(line, line[1:], line[2:], line[3:]):
        for u in (i / steps for i in range(steps)):
            path.append((2 * b + u * (c - a) + u * u * (2 * a - 5 * b + 4 * c - d) + u**3 * (3 * b - a - 3 * c + d)) / 2)
    return path + [points[-1]]


class Part:
    """One material batch. Each patch owns its border to preserve sharp creases."""

    def __init__(self):
        self.points = []
        self.faces = []
        self.colours = []
        self.uv = []
        self.smooth = []
        self.has_uv = False
        self.projection = None

    def point(self, point, colour, uv=None):
        self.points.append(V(point))
        self.colours.append(colour)
        self.uv.append(uv or (0, 0))
        if uv is not None:
            self.has_uv = True
        return len(self.points) - 1

    def face(self, ids, smooth):
        corners = []
        for i in ids:
            if not corners or (self.points[corners[-1]] - self.points[i]).length_squared > 1e-13:
                corners.append(i)
        if (self.points[corners[0]] - self.points[corners[-1]]).length_squared < 1e-13:
            corners.pop()
        if len(corners) < 3:
            return
        self.faces.append(corners)
        self.smooth.append(smooth)

    def polygon(self, points, normal, colour=WHITE, uv=None):
        points = [V(p) for p in points]
        ids = [self.point(p, colour, uv and uv[i]) for i, p in enumerate(points)]
        direction = sum((a.cross(b) for a, b in zip(points, points[1:] + points[:1])), V())
        self.face(ids[::-1] if direction.dot(V(normal)) < 0 else ids, False)

    def grid(self, rows, normal=None, colour=WHITE, *, wrap=False, smooth=True, flip=False, uv=None):
        """Connect a grid, optionally closing each row or orienting a sheet."""
        first = len(self.points)
        width = len(rows[0])
        for i, row in enumerate(rows):
            assert len(row) == width
            for j, p in enumerate(row):
                tint = colour(i, j) if callable(colour) else colour
                self.point(p, tint, uv(i, j) if uv else None)
        if normal is not None:
            # use the entire boundary, not a tangent at a possible pinch point.
            n = V()
            for a, b in itertools.pairwise(rows):
                n += (V(a[-1]) - V(a[0])).cross(V(b[0]) - V(a[0]))
                n += (V(b[-1]) - V(b[0])).cross(V(b[-1]) - V(a[-1]))
            flip = n.dot(V(normal)) < 0
        for i in range(len(rows) - 1):
            start = first + i * width
            for j in range(width if wrap else width - 1):
                a, b = start + j, start + (j + 1) % width
                face = [a, b, b + width, a + width]
                self.face(face[::-1] if flip else face, smooth)

    def mirror(self, v, f):
        stop = len(self.points)
        for i in range(v, stop):
            x, y, z = self.points[i]
            self.point((-x, y, z), self.colours[i], self.uv[i] if self.has_uv else None)
        for i in range(f, len(self.faces)):
            self.face([j + stop - v for j in reversed(self.faces[i])], self.smooth[i])

    def solid(self, a, b, colour=WHITE, *, smooth=False, caps=True):
        # a and b are corresponding perimeter loops around a convex section.
        axis = sum((V(q) - V(p) for p, q in zip(a, b)), V())
        n = sum((V(p).cross(V(q)) for p, q in zip(a, a[1:] + a[:1])), V())
        self.grid([a, b], colour=colour, wrap=True, smooth=smooth, flip=n.dot(axis) < 0)
        if caps:
            self.polygon(a, -axis, colour)
            self.polygon(b, axis, colour)

    def box(self, centre, size, colour=WHITE, tilt=0):
        dx, dy, dz = (s / 2 for s in size)
        x, y, z = centre

        def ring(u):
            return [
                (x + u, y + v * cos(tilt) - w * sin(tilt), z + v * sin(tilt) + w * cos(tilt))
                for v, w in [(-dy, -dz), (dy, -dz), (dy, dz), (-dy, dz)]
            ]

        self.solid(ring(-dx), ring(dx), colour)

    def tube(self, points, radius, colour=WHITE, sides=7, *, axis=None, caps=False):
        pts = [V(p) for p in points]
        rows = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if i == 0:
                up = V(axis) if axis is not None else (Y if abs(t.y) < 0.96 else Z)
            side = t.cross(up).normalized()
            up = side.cross(t).normalized()
            r, w = radius if isinstance(radius, tuple) else (radius, radius)
            rows.append(
                [
                    p + up * (r * cos(j * tau / sides)) + side * (w * sin(j * tau / sides))
                    for j in range(sides)
                ]
            )
        self.grid(rows, wrap=True, colour=colour)
        if caps:
            self.polygon(rows[0], pts[0] - pts[1], colour)
            self.polygon(rows[-1], pts[-1] - pts[-2], colour)

    def loft(self, sections, colour=WHITE, *, sides=24, power=1.0, caps=True):
        """Sections are z, half width, bottom, top and optional lateral centre."""
        rows = []
        for z, width, bottom, top, *centre in sections:
            h = (top - bottom) / 2
            cx = centre[0] if centre else 0
            rows.append(
                [
                    (
                        cx + width * signed(cos(j * tau / sides), power),
                        bottom + h + h * signed(sin(j * tau / sides), power),
                        z,
                    )
                    for j in range(sides)
                ]
            )
        self.grid(rows, colour=colour, wrap=True)
        if caps:
            self.polygon(rows[0], -Z, colour)
            self.polygon(rows[-1], Z, colour)

    def ellipsoid(self, centre, radii, colour=WHITE, *, sides=20, steps=10):
        x, y, z = centre
        w, h, d = radii
        self.loft(
            [
                (z + d * sin(a), w * cos(a), y - h * cos(a), y + h * cos(a), x)
                for a in samples(-pi * 0.496, pi * 0.496, steps)
            ],
            colour,
            sides=sides,
        )


class Parts(dict):
    def __missing__(self, name):
        self[name] = part = Part()
        return part

    @contextmanager
    def pair(self):
        marks = {k: (len(v.points), len(v.faces)) for k, v in self.items()}
        yield
        for name, part in self.items():
            part.mirror(*marks.get(name, (0, 0)))


def decal(parts, rows, face, slot, reverse=False):
    # eight horizontal strips in the racing team's atlas, bottom row first.
    w, h = len(rows[0]) - 1, len(rows) - 1
    parts["Ink"].grid(
        rows, face, uv=lambda i, j: (1 - j / w if reverse else j / w, 1 - (slot + 1 - i / h) / 8)
    )
