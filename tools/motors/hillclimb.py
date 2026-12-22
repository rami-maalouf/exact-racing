"""Pepper's own body: a short, wide-arched hill-climb hatch. An original design."""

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


def box_arches(car, p):
    # squared flares bolted over the round openings, in body colour.
    paint, trim = p["Paint"], p["Trim"]
    for axle in car.spec.axles:
        rows = []
        path = car.arch_path(axle)[1:-1]
        wide = car.arch_path(axle, 0.085)[1:-1]
        for i, ((z, y), (oz, oy)) in enumerate(zip(path, wide)):
            swell = 0.03 + 0.035 * sin(pi * i / (len(path) - 1))
            rows.append(
                [
                    car.flank(z, y, 0.002),
                    car.flank(z, y, swell),
                    car.flank(mix(z, oz, 0.7), mix(y, oy, 0.7), swell),
                    car.flank(oz, oy, 0.001),
                ]
            )
        paint.grid([[r[1], r[2], r[3]] for r in rows], X, WHITE)
        trim.grid([[r[0], r[1]] for r in rows], None, CARBON)


def side(car, p):
    trim, paint = p["Trim"], p["Paint"]
    sill = car.shape.sill

    def at(z, t, off=0.006):
        return car.flank(z, mix(sill, car.section(z)[1], t), off)

    # one long door each side, with a pull strap instead of a handle.
    for keys in (
        [(0.13, 0.66), (0.5, 0.735), (1, 0.7)],
        [(0.13, -0.5), (0.5, -0.56), (1, -0.6)],
    ):
        trim.tube([at(z, t) for t, z in refine(keys, 6)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.13) for z in samples(-0.5, 0.66, 18)], 0.003, BLACK, 4)
    trim.tube([at(z, 0.85, 0.017) for z in samples(-0.46, -0.3, 5)], (0.013, 0.007), BLACK, 6, caps=True)
    stem = car.canopy(0.9, 0.12, 1)
    x, y, z = stem + V((0.15, 0.085, -0.05))
    trim.tube([stem - 0.03 * X, (x, y - 0.03, z)], (0.018, 0.03), CARBON, 8)
    paint.loft(
        [
            (z - 0.055, 0.085, y - 0.055, y + 0.06, x),
            (z + 0.02, 0.09, y - 0.055, y + 0.06, x),
            (z + 0.08, 0.045, y - 0.025, y + 0.035, x - 0.015),
        ],
        WHITE,
        power=0.55,
        sides=14,
    )
    p["Metal"].box((x, y, z - 0.057), (0.14, 0.085, 0.006), 0x65757F)


def nose(car, p):
    trim = p["Trim"]
    # slim upright lamps out at the corners and two offset cooling slots.
    patch(car, trim, True, [(0.8, 0.43, 0.68), (0.95, 0.45, 0.67)], BLACK, 0.012)
    for low, high in [(0.46, 0.53), (0.56, 0.64)]:
        patch(car, p["Headlight"], True, [(0.83, low, high), (0.92, low + 0.01, high - 0.005)], WHITE, 0.022)
    for y in [0.56, 0.615]:
        patch(car, trim, True, [(0.1, y, y + 0.028), (0.66, y, y + 0.028)], VENT, 0.012)
    for u in [0.12, 0.34, 0.56]:
        patch(car, trim, True, [(u, 0.25, 0.4), (u + 0.15, 0.25, 0.4)], VENT, 0.012)


def tail(car, p):
    trim = p["Trim"]
    patch(car, trim, False, [(0.78, 0.5, 0.86), (0.95, 0.52, 0.84)], LENS, 0.012)
    patch(car, p["Brakelight"], False, [(0.82, 0.54, 0.82), (0.89, 0.55, 0.81)], WHITE, 0.021)
    patch(car, trim, False, [(0, 0.18, 0.36), (0.6, 0.18, 0.36), (0.9, 0.22, 0.36)], CARBON, 0.013)
    # a single side-exit pipe would clash with the arch, so it leaves low.
    a = car.face(False, 0.36, 0.27, 0.03)
    for near, far, r, tint in [(-0.02, 0.12, 0.052, 0xA7AAAB), (-0.022, -0.015, 0.042, 0x070A0F)]:
        p["Metal"].tube([(a.x, 0.27, a.z + near), (a.x, 0.27, a.z + far)], r, tint, 20, caps=True)


def aero(car, p):
    trim, paint = p["Trim"], p["Paint"]
    top, back = car.shape.height, car.shape.roof[0]
    # roof scoop
    z0, z1 = -0.42, -0.02
    paint.loft(
        [(z0, 0.1, top - 0.05, top - 0.005), (z1 - 0.08, 0.16, top - 0.05, top + 0.075), (z1, 0.17, top - 0.05, top + 0.08)],
        WHITE,
        power=0.5,
        sides=20,
    )
    trim.box((0, top + 0.027, z1 + 0.002), (0.27, 0.07, 0.008), VENT)
    # tall hatch spoiler. its two stays are planted in the rear of the roof.
    wing = p["Wing"]
    y = top + 0.13
    wing.loft(
        [
            (back - 0.27, 0.68, y + 0.035, y + 0.05),
            (back - 0.11, 0.68, y, y + 0.04),
            (back + 0.03, 0.68, y, y + 0.015),
        ],
        CARBON,
        power=0.25,
        sides=20,
    )
    for x in [-0.42, 0.42]:
        foot = car.canopy(0.12, 1, x / car.shape.roof[2])
        root = [(x, foot.y - 0.03, foot.z - 0.05), (x, foot.y - 0.03, foot.z + 0.13)]
        head = [(x, y + 0.02, back + 0.0), (x, y + 0.02, back - 0.16)]
        outline = root + head
        wing.solid(
            [(a - 0.011, b, c) for a, b, c in outline], [(a + 0.011, b, c) for a, b, c in outline], CARBON
        )
    # bonnet vents and the front splitter
    for x in [-1, 1]:
        for k in range(3):
            z = 1.05 + 0.1 * k
            trim.grid(
                [[car.hood(s, x * u) + 0.008 * Y for u in samples(0.2, 0.46, 6)] for s in [z, z + 0.045]], Y, VENT
            )
    lip = [car.face(True, u, car.shape.sill, 0.0) for u in samples(-0.96, 0.96, 24)]
    trim.grid([[q - 0.1 * Z, q + 0.07 * Z, q + 0.07 * Z - 0.025 * Y, q - 0.1 * Z - 0.025 * Y] for q in lip], Y, CARBON)


def hillclimb(car, p):
    with p.pair():
        box_arches(car, p)
        side(car, p)
        nose(car, p)
        tail(car, p)
    aero(car, p)
    p["Trim"].box(V(car.spec.plate) + 0.019 * Z, (0.394, 0.165, 0.031), 0x151820)
    p["Metal"].box((0, 0.2, car.ends[1] + 0.02), (0.05, 0.025, 0.08), STEEL)
