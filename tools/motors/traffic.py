"""Single-draw copies for parked cars and instanced street traffic."""

from math import tau

from coachwork import Shell
from geometry import BLACK, CARBON, STEEL, Part, Parts, V, X, Y
from trim import fascia
from wheels import radial, turn


def running_gear(spec, axle):
    wheel = Part()
    x, r = spec.widths[axle] / 2, spec.radius
    lip = r * 0.665
    turn(
        wheel,
        [(-x, 0), (-x, r - 0.022), (-x + 0.026, r), (x - 0.025, r), (x, r - 0.023), (x, lip)],
        0x212329,
        16,
    )
    turn(wheel, [(x, lip), (x, lip - 0.018)], 0xA3A9AD, 16)
    turn(wheel, [(x - 0.018, lip - 0.018), (x - 0.018, 0)], 0x252730, 16)
    turn(wheel, [(x + 0.002, 0.056), (x + 0.005, 0)], 0x626671, 8)
    n = 6 if spec.name == "highland" else 5
    for i in range(n):
        for side in [-1, 1]:
            a = i * tau / n
            wheel.polygon(
                [
                    radial(x - 0.014 + d * 0.062, d, a + side * b)
                    for d, b in [(0.035, 0), (0.035, 0.49), (lip, 0.34), (lip, 0.131)]
                ],
                X,
                0xBCC2C7,
            )
    return wheel


def traffic_model(spec):
    # use the same shoulder, arch, mirrors and glass coordinates, with
    # fewer subdivisions and baked trim. wheel ids avoid a spatial guess.
    shell = Shell(spec, True, True)
    p = Parts()
    shell.panels(p)
    shell.glasshouse(p)
    with p.pair():
        fascia(shell, p, False)
        fascia(shell, p, True)
        stem = shell.canopy(0.907, 0.122, 1)
        p["Trim"].tube([stem - 0.029 * X, stem + 0.103 * X + 0.071 * Y], 0.035, CARBON, 4)
        p["Paint"].loft(
            [
                (0.02 + stem.z, 0.111, 0.028 + stem.y, 0.144 + stem.y, stem.x + 0.178),
                (0.119 + stem.z, 0.087, 0.038 + stem.y, 0.126 + stem.y, stem.x + 0.169),
            ],
            power=0.55,
            sides=6,
        )
        for z in [-0.771, 0.034 if shell.suv else -0.249]:
            y = shell.section(z)[1] - 0.063
            p["Metal"].box(shell.flank(z, y, 0.013), (0.028, 0.026, 0.155), STEEL)
    p["Trim"].box(V(spec.plate) + 0.019 * V((0, 0, 1)), (0.379, 0.195, 0.023), BLACK)
    result = Part()

    def join(part, kind=0, tint=None, pivot=0, side=1, offset=None):
        if offset is None:
            offset = V()
        start = len(result.points)
        for pos, colour in zip(part.points, part.colours, strict=True):
            # the gltf exporter inverts the second component.
            point = offset + V((side * pos.x, pos.y, pos.z))
            result.point(point, tint or colour, (kind, 1 - pivot * 0.25))
        for face, smooth in zip(part.faces, part.smooth, strict=True):
            ids = [start + i for i in face]
            result.face(ids[::-1] if side < 0 else ids, smooth)

    for key, part in p.items():
        kind = {"Paint": 1, "Headlight": -1, "Brakelight": -2}.get(key, 0)
        tint = {"Headlight": 0xE3EDF0, "Brakelight": 0xE01523}.get(key)
        join(part, kind, tint)
    for axle, z in enumerate(spec.axles):
        wheel = running_gear(spec, axle)
        for i, sign in enumerate([-1, 1]):
            origin = V((sign * spec.track[axle], spec.radius, z))
            join(wheel, pivot=axle * 2 + i + 1, side=sign, offset=origin)
    return result
