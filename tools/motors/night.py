"""Nightjar's own body: a low, sleek coupe for after dark. An original design."""

from math import cos, pi, sin

from geometry import BLACK, CARBON, STEEL, WHITE, V, X, Y, Z, mix, refine, samples
from mathutils import Vector as Vec

VENT = 0x090D12
SLATE = 0x343D47
LENS = 0x3E0D14


def patch(car, dest, front, keys, tint, lift):
    """A strip of the nose or tail, given as u, lower and upper heights."""
    sign = 1 if front else -1
    cuts = refine(keys, car.count(5, 2, 1))
    dest.grid(
        [[car.face(front, u, y, lift) for y in samples(a, b, 3)] for u, a, b in cuts],
        sign * Z,
        tint,
    )


def side(car, p):
    trim, paint, metal = p["Trim"], p["Paint"], p["Metal"]
    sill = car.shape.sill

    def at(z, t, off=0.006):
        return car.flank(z, mix(sill, car.section(z)[1], t), off)

    # one long door seam and a flush handle.
    for keys in ([(0.14, 0.95), (0.5, 1.0), (1, 0.94)], [(0.14, -0.75), (0.5, -0.82), (1, -0.8)]):
        trim.tube([at(z, t) for t, z in refine(keys, 6)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.14) for z in samples(-0.75, 0.95, 18)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.8, 0.012) for z in samples(0.55, 0.68, 5)], (0.009, 0.004), SLATE, 6, caps=True)
    # a dark blade behind the front wheel.
    trim.grid(
        [[at(z, t, 0.014) for t in samples(0.25, 0.75, 6)] for z in samples(0.92, 1.08, 3)],
        X,
        VENT,
    )
    # a small dark mirror on a stalk.
    stem = car.canopy(0.9, 0.14, 1)
    x, y, z = stem + Vec((0.13, 0.08, -0.03))
    trim.tube([stem - Vec((0.02, 0, 0)), (x, y - 0.02, z)], (0.012, 0.02), CARBON, 7)
    paint.loft(
        [
            (z - 0.045, 0.07, y - 0.045, y + 0.05, x),
            (z + 0.02, 0.075, y - 0.045, y + 0.05, x),
            (z + 0.07, 0.04, y - 0.02, y + 0.03, x - 0.012),
        ],
        WHITE,
        power=0.5,
        sides=12,
    )
    metal.box((x, y, z - 0.045), (0.1, 0.06, 0.005), 0x65757F)


def nose(car, p):
    trim = p["Trim"]
    # a slim light bar across the nose and a low dark grille.
    patch(car, trim, True, [(0.06, 0.33, 0.43), (0.94, 0.33, 0.43)], BLACK, 0.012)
    patch(car, p["Headlight"], True, [(0.1, 0.355, 0.415), (0.9, 0.355, 0.415)], WHITE, 0.02)
    patch(car, trim, True, [(0.18, 0.15, 0.3), (0.82, 0.15, 0.3)], VENT, 0.014)
    # corner intakes.
    patch(car, trim, True, [(0.74, 0.18, 0.32), (0.95, 0.22, 0.36)], BLACK, 0.01)


def tail(car, p):
    trim = p["Trim"]
    # a full-width light bar and a deep diffuser.
    patch(car, trim, False, [(0.04, 0.42, 0.54), (0.96, 0.42, 0.54)], BLACK, 0.012)
    patch(car, p["Brakelight"], False, [(0.07, 0.445, 0.515), (0.93, 0.445, 0.515)], WHITE, 0.02)
    patch(car, trim, False, [(0.05, 0.12, 0.3), (0.95, 0.12, 0.3)], CARBON, 0.016)
    # quad exhausts.
    for u in [0.3, 0.44]:
        a = car.face(False, u, 0.2, 0.03)
        for near, far, r, tint in [(-0.02, 0.1, 0.05, 0xA7AAAB), (-0.022, -0.015, 0.04, 0x070A0F)]:
            p["Metal"].tube([(a.x, 0.2, a.z + near), (a.x, 0.2, a.z + far)], r, tint, 18, caps=True)


def aero(car, p):
    trim, wing = p["Trim"], p["Wing"]
    # a ducktail flick on the tail edge.
    back = car.ends[0]
    y = car.section(back)[1] + 0.05
    wing.loft(
        [
            (back - 0.09, 0.68, y + 0.03, y + 0.045),
            (back - 0.05, 0.68, y + 0.01, y + 0.04),
            (back + 0.03, 0.68, y, y + 0.015),
        ],
        CARBON,
        power=0.3,
        sides=18,
    )
    # a front splitter.
    lip = [car.face(True, u, car.shape.sill, 0.0) for u in samples(-0.94, 0.94, 22)]
    trim.grid([[q - 0.06 * Z, q + 0.06 * Z, q + 0.06 * Z - 0.02 * Y, q - 0.06 * Z - 0.02 * Y] for q in lip], Y, CARBON)


def driver(car, p):
    """A dark-clad driver, low in the cockpit, hands on the wheel."""
    x, y = 0.34, 0.72
    d = p["Driver"]
    d.ellipsoid((x, y - 0.08, -0.3), (0.19, 0.14, 0.11), 0x1C222E, sides=14, steps=8)
    d.loft(
        [
            (-0.42, 0.07, y + 0.1, y + 0.24, x),
            (-0.28, 0.1, y + 0.08, y + 0.3, x),
            (-0.14, 0.09, y + 0.06, y + 0.28, x),
        ],
        0x232A38,
        sides=16,
        power=0.7,
    )
    for arm in [-1, 1]:
        d.tube(
            [(x + arm * 0.13, y + 0.02, -0.28), (x + arm * 0.17, y - 0.1, -0.06), (x + arm * 0.14, y - 0.02, 0.1)],
            0.038,
            0x1C222E,
            8,
        )
    d.ellipsoid((x, y + 0.18, -0.26), (0.085, 0.03, 0.035), 0x0E1218, sides=12, steps=5)
    seat = p["Cockpit"]
    seat.tube(
        [(x + 0.15 * cos(a), y - 0.02 + 0.13 * sin(a), 0.14 + 0.03 * sin(a)) for a in samples(0, 2 * pi, 20)],
        0.018,
        0x1B1E22,
        7,
    )
    seat.tube([(x, y - 0.02, 0.15), (x, y - 0.12, 0.45)], 0.04, BLACK, 8)


def night(car, p):
    with p.pair():
        side(car, p)
        nose(car, p)
        tail(car, p)
    aero(car, p)
    driver(car, p)
    p["Trim"].box(V(car.spec.plate) + 0.019 * Z, (0.394, 0.165, 0.031), 0x151820)
    p["Metal"].box((0, 0.14, car.ends[1] + 0.02), (0.05, 0.02, 0.08), STEEL)
