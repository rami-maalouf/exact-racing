"""Marlow's own body: a long, low, roofless speedster. An original design."""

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


def open_cockpit(car, p):
    """Cut the glasshouse away and lay a scuttle, seats and a windscreen."""
    paint, trim, glass = p["Paint"], p["Trim"], p["Glass"]
    # the roadster's deck is a rounded tail behind the cabin.
    z0, z1 = car.shape.cowl[0], car.shape.roof[1]
    deck = []
    for s in samples(0, 1, 18):
        z = mix(z0, z1, s)
        w = mix(car.shape.cowl[2], 0.28, s**1.4)
        y = mix(car.shape.height, car.section(z)[1] + 0.12, s**0.8)
        row = []
        for u in samples(-1, 1, 14):
            q = car.hood(z, u * w / car.section(z)[0])
            row.append(q + Vec((0, (y - q.y) * 0.55, 0)))
        deck.append(row)
    paint.grid(deck, Y, WHITE)

    # scuttle and windscreen frame across the cowl.
    rim = [car.canopy(0.94, 0.1, u, 0.012) for u in samples(-1, 1, 20)]
    trim.tube(rim, (0.014, 0.02), CARBON, 8)
    screen = [
        [car.canopy(0.94, 0.1 + 0.16 * t, u * (1 - 0.06 * t), 0.028) for u in samples(-0.98, 0.98, 16)]
        for t in samples(0, 1, 5)
    ]
    glass.grid(screen, None, 0x1A2733)
    trim.tube([screen[-1][i] for i in range(len(screen[-1]))], (0.012, 0.016), CARBON, 7)

    # two bucket seats and a low dash.
    seat = p["Cockpit"]
    for x in [-0.34, 0.34]:
        seat.loft(
            [
                (-0.62, 0.24, 0.52, 0.68, x),
                (-0.44, 0.26, 0.5, 0.86, x),
                (-0.24, 0.25, 0.48, 0.9, x),
            ],
            0x2A2F3A,
            sides=16,
            power=0.55,
        )
        seat.loft(
            [
                (-0.72, 0.23, 0.86, 1.02, x),
                (-0.58, 0.24, 0.84, 1.06, x),
                (-0.44, 0.22, 0.82, 1.04, x),
            ],
            0x333A46,
            sides=14,
            power=0.6,
        )
    seat.box((0, 0.62, 0.16), (1.1, 0.1, 0.14), 0x20242C)
    # the driver, helmeted, hands on the wheel.
    x, y = 0.34, 0.78
    driver = p["Driver"]
    driver.ellipsoid((x, y - 0.08, -0.18), (0.19, 0.14, 0.11), 0x2A3D59, sides=14, steps=8)
    driver.loft(
        [
            (-0.3, 0.07, y + 0.1, y + 0.24, x),
            (-0.16, 0.1, y + 0.08, y + 0.3, x),
            (-0.02, 0.09, y + 0.06, y + 0.28, x),
        ],
        0xD5D4CF,
        sides=16,
        power=0.7,
    )
    for side in [-1, 1]:
        driver.tube(
            [(x + side * 0.13, y + 0.02, -0.16), (x + side * 0.17, y - 0.1, 0.06), (x + side * 0.14, y - 0.02, 0.24)],
            0.038,
            0x2A3D59,
            8,
        )
    driver.ellipsoid((x, y + 0.18, -0.14), (0.085, 0.03, 0.035), 0x161D22, sides=12, steps=5)
    # steering wheel
    seat.tube(
        [(x + 0.15 * cos(a), y - 0.02 + 0.13 * sin(a), 0.28 + 0.03 * sin(a)) for a in samples(0, 2 * pi, 20)],
        0.018,
        0x1B1E22,
        7,
    )
    seat.tube([(x, y - 0.02, 0.29), (x, y - 0.14, 0.6)], 0.04, BLACK, 8)


def side(car, p):
    trim, paint = p["Trim"], p["Paint"]
    sill = car.shape.sill

    def at(z, t, off=0.006):
        return car.flank(z, mix(sill, car.section(z)[1], t), off)

    # a single door seam and a small handle.
    for keys in ([(0.12, 0.72), (0.5, 0.78), (1, 0.74)], [(0.12, -0.44), (0.5, -0.5), (1, -0.52)]):
        trim.tube([at(z, t) for t, z in refine(keys, 6)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.12) for z in samples(-0.44, 0.72, 16)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.82, 0.016) for z in samples(-0.4, -0.26, 5)], (0.011, 0.006), BLACK, 6, caps=True)
    # a small racing mirror on a stalk.
    stem = car.canopy(0.88, 0.12, 1)
    x, y, z = stem + Vec((0.14, 0.1, -0.04))
    trim.tube([stem - Vec((0.02, 0, 0)), (x, y - 0.02, z)], (0.014, 0.024), CARBON, 7)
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
    p["Metal"].box((x, y, z - 0.047), (0.11, 0.07, 0.005), 0x65757F)


def nose(car, p):
    trim = p["Trim"]
    # wide, low grille and slim lamps.
    patch(car, trim, True, [(0.1, 0.3, 0.48), (0.7, 0.3, 0.48)], VENT, 0.012)
    for low, high in [(0.5, 0.56), (0.6, 0.66)]:
        patch(car, p["Headlight"], True, [(0.78, low, high), (0.88, low + 0.01, high - 0.005)], WHITE, 0.02)
    patch(car, trim, True, [(0.78, 0.44, 0.7), (0.92, 0.46, 0.68)], BLACK, 0.01)
    # a thin chrome blade across the nose.
    patch(car, p["Metal"], True, [(0.06, 0.5, 0.52), (0.72, 0.5, 0.52)], STEEL, 0.02)


def tail(car, p):
    trim = p["Trim"]
    # a full-width light bar and a diffuser.
    patch(car, trim, False, [(0.05, 0.55, 0.72), (0.95, 0.55, 0.72)], LENS, 0.012)
    patch(car, p["Brakelight"], False, [(0.08, 0.58, 0.68), (0.92, 0.58, 0.68)], WHITE, 0.02)
    patch(car, trim, False, [(0, 0.14, 0.32), (0.6, 0.14, 0.32), (0.9, 0.18, 0.32)], CARBON, 0.014)
    # twin exhausts.
    for u in [0.3, 0.44]:
        a = car.face(False, u, 0.22, 0.03)
        for near, far, r, tint in [(-0.02, 0.1, 0.045, 0xA7AAAB), (-0.022, -0.015, 0.036, 0x070A0F)]:
            p["Metal"].tube([(a.x, 0.22, a.z + near), (a.x, 0.22, a.z + far)], r, tint, 18, caps=True)


def aero(car, p):
    trim, paint = p["Trim"], p["Paint"]
    # a low lip spoiler on the tail.
    back = car.ends[0]
    y = car.section(back)[1] + 0.06
    p["Wing"].loft(
        [
            (back - 0.14, 0.62, y + 0.02, y + 0.035),
            (back - 0.04, 0.62, y, y + 0.03),
            (back + 0.04, 0.62, y, y + 0.01),
        ],
        CARBON,
        power=0.3,
        sides=18,
    )
    # a front splitter.
    lip = [car.face(True, u, car.shape.sill, 0.0) for u in samples(-0.94, 0.94, 22)]
    trim.grid([[q - 0.08 * Z, q + 0.06 * Z, q + 0.06 * Z - 0.02 * Y, q - 0.08 * Z - 0.02 * Y] for q in lip], Y, CARBON)


def coastal(car, p):
    with p.pair():
        side(car, p)
        nose(car, p)
        tail(car, p)
    open_cockpit(car, p)
    aero(car, p)
    p["Trim"].box(V(car.spec.plate) + 0.019 * Z, (0.394, 0.165, 0.031), 0x151820)
    p["Metal"].box((0, 0.18, car.ends[1] + 0.02), (0.05, 0.022, 0.08), STEEL)
