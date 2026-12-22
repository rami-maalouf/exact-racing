"""Biscuit's own body: a tiny, tall, friendly kei van. An original design."""

from math import pi, sin

from geometry import BLACK, CARBON, STEEL, WHITE, V, X, Y, Z, mix, refine, samples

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


def tall_cabin(car, p):
    """The tall cabin's interior: a dark tub, a high bench and the driver.

    The shell already builds the roof and every pane of glass, so this only
    fills the space under them.
    """
    trim = p["Trim"]
    # the dark tub hides the body crown under the glass.
    trim.box((0, 0.6, -0.3), (1.34, 0.8, 2.1), 0x14181F)
    # a high bench, van style, and a flat dash under the windshield.
    seat = p["Cockpit"]
    seat.box((0, 0.93, -0.12), (1.05, 0.14, 0.42), 0x2A2F3A)
    seat.box((0, 1.06, -0.34), (1.05, 0.38, 0.1), 0x232833)
    seat.box((0, 0.99, 0.55), (1.2, 0.18, 0.3), 0x20242C)
    # the driver, sitting high, visible through the glass.
    x = 0.32
    driver = p["Driver"]
    driver.ellipsoid((x, 1.02, -0.08), (0.18, 0.13, 0.1), 0x2A3D59, sides=12, steps=7)
    driver.loft(
        [
            (-0.24, 0.06, 1.1, 1.24, x),
            (-0.12, 0.09, 1.08, 1.28, x),
            (0.0, 0.08, 1.06, 1.26, x),
        ],
        0xD5D4CF,
        sides=14,
        power=0.7,
    )
    driver.ellipsoid((x, 1.24, -0.06), (0.075, 0.025, 0.03), 0x161D22, sides=10, steps=4)


def side(car, p):
    trim = p["Trim"]
    sill = car.shape.sill

    def at(z, t, off=0.006):
        return car.flank(z, mix(sill, car.section(z)[1], t), off)

    # sliding door rails and a small handle.
    for z in [-0.5, 0.6]:
        trim.tube([at(z, t) for t in samples(0.15, 0.85, 8)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.15) for z in samples(-0.5, 0.6, 16)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.5, 0.014) for z in samples(0.35, 0.5, 5)], (0.01, 0.005), BLACK, 6, caps=True)
    # a small round mirror.
    stem = car.canopy(0.9, 0.15, 1)
    x, y, z = stem + V((0.12, 0.08, -0.03))
    trim.tube([stem - 0.02 * X, (x, y - 0.02, z)], (0.012, 0.02), CARBON, 7)
    p["Paint"].ellipsoid((x, y, z), (0.05, 0.04, 0.02), WHITE, sides=10, steps=5)
    p["Metal"].box((x, y, z - 0.02), (0.08, 0.06, 0.004), 0x65757F)


def nose(car, p):
    trim = p["Trim"]
    # a friendly face: round headlights and a small grille.
    for u in [0.35, 0.65]:
        a = car.face(True, u, 0.45, 0.02)
        p["Headlight"].ellipsoid((a.x, 0.45, a.z), (0.08, 0.08, 0.03), WHITE, sides=14, steps=7)
        trim.tube([(a.x, 0.45, a.z - 0.02), (a.x, 0.45, a.z + 0.02)], 0.09, BLACK, 14)
    patch(car, trim, True, [(0.2, 0.25, 0.35), (0.8, 0.25, 0.35)], VENT, 0.012)
    patch(car, trim, True, [(0.15, 0.55, 0.65), (0.85, 0.55, 0.65)], BLACK, 0.01)


def tail(car, p):
    trim = p["Trim"]
    # vertical taillights at the corners.
    for u in [0.15, 0.85]:
        patch(car, trim, False, [(u, 0.4, 0.9), (u + 0.08, 0.4, 0.9)], LENS, 0.012)
        patch(car, p["Brakelight"], False, [(u + 0.01, 0.45, 0.85), (u + 0.07, 0.45, 0.85)], WHITE, 0.02)
    patch(car, trim, False, [(0, 0.15, 0.3), (0.6, 0.15, 0.3), (0.9, 0.18, 0.3)], CARBON, 0.014)


def kei(car, p):
    with p.pair():
        side(car, p)
        nose(car, p)
        tail(car, p)
    tall_cabin(car, p)
    p["Trim"].box(V(car.spec.plate) + 0.019 * Z, (0.394, 0.165, 0.031), 0x151820)
    p["Metal"].box((0, 0.16, car.ends[1] + 0.02), (0.05, 0.02, 0.08), STEEL)
