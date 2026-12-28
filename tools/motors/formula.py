"""The open wheel chassis. All stations and the four contact patches are in metres."""

from math import cos, pi, sin

from geometry import (
    BLACK,
    CARBON,
    STEEL,
    WHITE,
    V,
    X,
    Y,
    Z,
    decal,
    mix,
    refine,
    samples,
    signed,
    spline,
    through,
)

DARK = 0x10141D
LIME = 0xD4FF42


# the wishbones use the same cross-sections as the painted nose and rear fairing.
MONOCOQUE = refine(
    [
        (-1.925, 0.103, 0.252, 0.488),
        (-1.212, 0.205, 0.115, 0.533),
        (-0.632, 0.333, 0.106, 0.603),
        (-0.371, 0.386, 0.122, 0.597),
        (0.204, 0.351, 0.147, 0.574),
        (0.55, 0.318, 0.179, 0.669),
        (0.858, 0.31, 0.216, 0.682),
        (1.372, 0.256, 0.288, 0.63),
        (1.701, 0.222, 0.252, 0.533),
        (2.034, 0.186, 0.205, 0.39),
        (2.434, 0.136, 0.132, 0.231),
        (2.537, 0.12, 0.116, 0.19),
        (2.572, 0.083, 0.12, 0.17),
        (2.586, 0.035, 0.125, 0.153),
    ],
    3,
)
GEARBOX = [(-2.23, 0.072, 0.145, 0.45), (-1.86, 0.139, 0.154, 0.563), (-1.15, 0.196, 0.121, 0.546)]


def floor(parts):
    trim, metal = parts["Trim"], parts["Metal"]
    trim.box((0, 0.074, 0.034), (0.37, 0.047, 3.49), DARK)
    trim.box((0, 0.051, 0.034), (0.33, 0.018, 3.48), 0x775446)
    # the floor opens up into a diffuser ahead of the rear axle.
    kick = [
        (-2.223, 0.592, 0.264),
        (-2.046, 0.561, 0.221),
        (-1.32, 0.485, 0.112),
        (-1.221, 0.837, 0.092),
        (-0.64, 0.917, 0.077),
        (0.38, 0.937, 0.079),
        (0.95, 0.931, 0.093),
        (1.185, 0.82, 0.141),
    ]
    for sign in (-1, 1):
        for upper in (False, True):
            trim.grid(
                [
                    [
                        (sign * width * t, h + 0.032 * upper + t**5 * 0.013, z)
                        for t in [0, 0.35, 0.76, 0.95, 1]
                    ]
                    for z, width, h in kick
                ],
                Y if upper else -Y,
                0x21242B,
            )
        trim.grid([[(sign * w, y + d + 0.013, z) for d in [0, 0.032]] for z, w, y in kick], X * sign, CARBON)
        edge = [(sign * w, y + 0.041, z) for z, w, y in kick[2:]]
        metal.tube(edge, 0.009, 0x585D6B, 5)
    for i in range(-3, 4):
        trim.grid([[(i * 0.178, h + d, z) for d in [-h + 0.06, 0.044]] for z, _, h in kick[:3]], X, 0x191D26)
    for right in (-1, 1):
        for x in (0.39, 0.54, 0.694, 0.85):
            trim.grid(
                [
                    [(right * (x + d), y, z) for y in (0.071, h)]
                    for z, d, h in [(0.51, -0.1, 0.125), (0.88, -0.022, 0.23), (1.195, 0.011, 0.309)]
                ],
                X,
                CARBON,
            )
        for i in range(3):
            z = -1.15 + i * 0.19
            trim.grid(
                [
                    [
                        (right * (x + t * 0.065), y, z + t * 0.153)
                        for x, y in [(0.822, 0.124), (0.894, 0.185), (0.929, 0.173)]
                    ]
                    for t in [0, 1]
                ],
                Y,
                CARBON,
            )
    trim.box((0, 0.282, -2.212), (1.183, 0.032, 0.027), 0x373943)
    # the gearbox fairing, exhaust surround, titanium lip and rain light matrix.
    trim.loft(
        GEARBOX,
        CARBON,
        power=0.59,
    )
    for radius, colour in [(0.098, 0x635750), (0.087, 0xA39885)]:
        metal.tube([(0, 0.462, -2.011), (0, 0.483, -2.223)], radius, colour, 32)
    metal.tube([(0, 0.483, -2.224), (0, 0.483, -2.246)], 0.093, 0xAB9873, 36, caps=True)
    trim.tube([(0, 0.483, -2.247), (0, 0.483, -2.249)], 0.084, 0x07090C, 32, caps=True)
    trim.box((0, 0.28, -2.24), (0.122, 0.169, 0.024), 0x330A09)
    for i in range(-2, 3):
        for j in range(-3, 4):
            parts["Brakelight"].box((i * 0.023, 0.28 + j * 0.023, -2.255), (0.017, 0.017, 0.009))


def pickup(station, level):
    # start inside the local section, including where the nose drops
    # forward of the front axle and the gearbox narrows at the tail.
    width, low, high = spline(MONOCOQUE if station > 0 else GEARBOX, station)
    return V((width * 0.65, mix(low, high, level), station))


def suspension(parts, spec):
    trim, metal = parts["Trim"], parts["Metal"]
    with parts.pair():
        for axle, z in enumerate(spec.axles):
            wheel = spec.track[axle] - spec.widths[axle] / 2 + 0.006
            centre = spec.radius

            trim.tube(
                [(wheel - 0.058, centre, z), (wheel + 0.039, centre, z)], 0.181, 0x20232B, 26, caps=True
            )
            trim.tube([(wheel - 0.064, centre, z), (wheel - 0.058, centre, z)], 0.133, DARK, 20, caps=True)
            for level, height in [(0.22, -0.141), (0.76, 0.135)]:
                for dz in (-0.408, 0.258):
                    start = pickup(z + dz, level)
                    joint = (wheel - 0.025, centre + height, z)
                    trim.tube([start, joint], (0.016, 0.046), CARBON, 8)

            # the adjuster sleeve and its lock rings follow the pushrod.
            a = pickup(z - 0.19, 0.79)
            b = V((wheel - 0.038, centre - 0.124, z))
            trim.tube([a, b], (0.019, 0.026), CARBON, 10)
            for lo, hi, r, tint in [
                (0.35, 0.459, 0.027, STEEL),
                (0.35, 0.364, 0.03, 0x52565A),
                (0.444, 0.459, 0.03, 0x585A5D),
            ]:
                metal.tube([mix(a, b, lo), mix(a, b, hi)], r, tint, 10)
            trim.tube([pickup(z - 0.121, 0.405), (wheel - 0.025, 0.298, z - 0.066)], 0.016, BLACK, 8)
            if z < 0:
                trim.tube([(0.075, centre, z), (wheel, centre, z)], 0.034, 0x30333B, 12)
            # the intake is open at the front of the upright.
            trim.box((wheel - 0.025, 0.413, z + 0.13), (0.099, 0.121, 0.174), CARBON)
            trim.box((wheel - 0.025, 0.418, z + 0.218), (0.078, 0.08, 0.003), 0x070A0D)


def wing_skin(surface, sections, colour=WHITE):
    # each section is x, leading height, leading z, chord and rise.
    def foil(x, y, z, chord, rise, t, side):
        chord_y = rise * (0.48 * t + 0.52 * t * t)
        thickness = 0.002 + 0.052 * chord * max(0, sin(t * pi)) ** 0.57
        return (x, y + chord_y + thickness * side, z - chord * t)

    for sign in (1, -1):
        surface.grid(
            [[foil(*r, t, sign) for t in [0, 0.095, 0.31, 0.59, 0.93, 1]] for r in sections], Y * sign, colour
        )
    for end in (0, 1):
        surface.grid([[foil(*r, end, s) for s in [-1, 1]] for r in sections], Z * (1 - 2 * end), colour)


def wings(parts):
    paint, trim, blade = parts["Paint"], parts["Trim"], parts["Blade"]
    with parts.pair():
        shape = refine(
            [
                (0, 0.075, 2.65),
                (0.153, 0.083, 2.642),
                (0.537, 0.144, 2.591),
                (0.74, 0.132, 2.544),
                (0.848, 0.085, 2.52),
                (0.921, 0.109, 2.507),
            ],
            3,
        )
        for i in range(3):
            chords = [0.25, 0.161, 0.118]
            rows = [
                (
                    x,
                    y + (0, 0.061, 0.126)[i] * (1 - 0.39 * (x / 0.94) ** 2),
                    z - (0, 0.216, 0.344)[i],
                    chords[i],
                    (0.061, 0.074, 0.107)[i] * (1 - x * 0.4),
                )
                for x, y, z in shape
            ]
            wing_skin(blade, rows, CARBON)
            if i != 1:
                blade.tube([(x, y + r, z - d) for x, y, z, d, r in rows], 0.006, DARK, 5)
        for x, h in [(0.268, 0.104), (0.64, 0.127)]:
            blade.tube([(x, h, 2.356), (x, h + 0.182, 2.225)], (0.01, 0.023), BLACK, 6)
        plate = [
            (2.645, 0.108),
            (2.651, 0.163),
            (2.615, 0.232),
            (2.406, 0.353),
            (2.282, 0.39),
            (2.068, 0.392),
            (2.023, 0.28),
            (2.061, 0.114),
        ]
        paint.solid(*[[(x, y, z) for z, y in plate] for x in [0.912, 0.935]])
        trim.box((0.93, 0.109, 2.339), (0.112, 0.015, 0.616), 0x1C2028)
        # the rear endplate extends behind the flap and tapers into the diffuser.
        back = [
            (-1.766, 0.797),
            (-1.789, 0.927),
            (-1.846, 0.961),
            (-2.373, 0.979),
            (-2.377, 0.804),
            (-2.204, 0.418),
            (-2.034, 0.418),
        ]
        paint.solid(*[[(x, y, z) for z, y in back] for x in [0.596, 0.617]])
        trim.box((0.606, 0.383, -2.103), (0.026, 0.075, 0.166), DARK)
        for i in range(7):
            parts["Brakelight"].box((0.606, 0.808 + i * 0.025, -2.38), (0.016, 0.018, 0.012))
        post = [
            (-1.785, 0.406),
            (-1.914, 0.704),
            (-1.857, 0.739),
            (-1.79, 0.76),
            (-1.867, 0.774),
            (-2.033, 0.764),
            (-1.935, 0.442),
        ]
        trim.solid(*[[(x, y, z) for z, y in post] for x in [0.107, 0.131]], CARBON)
        wing_skin(
            blade, [(x, 0.729 + 0.111 * x * x, -1.806, 0.34, 0.089) for x in samples(0, 0.599, 12)], CARBON
        )
        trim.tube([(0.15, 0.354, -2.039), (0.596, 0.688, -2.102)], (0.018, 0.037), BLACK, 8)

    # the front flap badges follow its curvature and point at the grandstand.
    def badge(x, t):
        y, z = spline(shape, abs(x))
        rise = (0.126 * (1 - 0.39 * (x / 0.94) ** 2)
                + 0.107 * (1 - abs(x) * 0.4) * (0.48 * t + 0.52 * t * t))
        thickness = 0.002 + 0.00614 * sin(t * pi) ** 0.57
        return (x, y + rise + thickness + 0.005, z - 0.344 - 0.118 * t)

    for side in (-1, 1):
        xs = samples(0.49 * side - 0.296, 0.49 * side + 0.296, 18)
        decal(parts, [[badge(x, t) for x in xs] for t in samples(0.04, 0.97, 5)], Y, 4)

    # carbon flap and the identification markings follow the same camber.
    def flap(x, t, offset=0):
        return (x, 0.809 + 0.132 * t + x * x * 0.081, -2.126 - 0.221 * t - offset)

    xs = samples(0.599, -0.599, 26)
    blade.grid([[flap(x, t) for x in xs] for t in [0, 1]], -Z, DARK)
    blade.tube([flap(x, 1) for x in xs], 0.006, DARK, 6)
    decal(parts, [[flap(x, v, 0.003) for x in xs] for v in [0.04, 0.97]], -Z, 0)


def hull(parts):
    paint, trim, blade = parts["Paint"], parts["Trim"], parts["Blade"]
    # top of the nose stands proud of the shoulders, then dips into the wing.
    stations = MONOCOQUE
    paint.loft(stations, power=0.635, sides=32)
    nose_end = len(paint.points)

    def nose(x, z, lift=0.0025):
        width, y0, y1 = spline(stations, z)
        f = (1 - abs(x) ** (2 / 0.635)) ** (0.635 * 0.5)
        return (x * width, mix(y0, y1, 0.5 + 0.5 * f) + lift, z)

    with parts.pair():

        trim.tube([(0.229, 0.397, 1.403), (0.226, 0.364, 1.087), (0.245, 0.31, 0.868)], (0.067, 0.013), DARK)
        # a raised shoulder encloses the driver's seat below the halo.
        paint.grid(
            [
                [(x + dx, y - dy, z) for dx, dy in [(-0.055, 0.005), (0, 0), (0.03, 0.024), (0.045, 0.19)]]
                for z, x, y in [
                    (-0.56, 0.145, 0.721),
                    (-0.41, 0.238, 0.755),
                    (-0.19, 0.305, 0.797),
                    (0.12, 0.3, 0.773),
                    (0.39, 0.266, 0.701),
                    (0.63, 0.212, 0.677),
                ]
            ],
            X + Y,
        )
        # a contrasting roll around the shallow cockpit recess.
        rim = [
            (0.291, 0.682, -0.416),
            (0.291, 0.652, -0.28),
            (0.278, 0.643, 0.118),
            (0.248, 0.647, 0.305),
            (0.176, 0.657, 0.47),
            (0.001, 0.665, 0.546),
        ]
        paint.tube(rim, (0.051, 0.063), WHITE, 12)
        trim.tube([(x - 0.038, y + 0.025, z) for x, y, z in rim], 0.031, CARBON, 10)
    decal(
        parts,
        [[nose(x, z, 0.004) for x in samples(-0.465, 0.465, 5)] for z in samples(1.942, 1.70, 7)],
        Y,
        3,
    )
    decal(
        parts, [[nose(x, z, 0.004) for x in samples(-0.47, 0.47, 6)] for z in samples(1.517, 1.179, 7)], Y, 5
    )
    decal(parts, [[nose(x, z) for x in samples(-0.54, 0.54, 5)] for z in samples(1.096, 0.87, 4)], Y, 1)
    # give the nose tip its own badge.
    decal(parts, [[nose(x, z) for x in samples(-0.523, 0.523, 6)] for z in samples(2.38, 2.214, 4)], Y, 6)

    # barrel-shaped cooling spine, roll intake, shark fin and tv pod.
    engine = refine(
        [
            (-1.982, 0.063, 0.333, 0.556),
            (-1.653, 0.134, 0.225, 0.629),
            (-1.386, 0.171, 0.15, 0.649),
            (-1.21, 0.19, 0.16, 0.669),
            (-0.858, 0.243, 0.223, 0.843),
            (-0.498, 0.266, 0.311, 0.969),
            (-0.256, 0.209, 0.425, 0.999),
            (-0.122, 0.162, 0.62, 0.982),
        ],
        3,
    )
    paint.loft(engine, power=0.76)
    fin = [
        (-1.475, 0.56),
        (-1.38, 0.866),
        (-1.16, 0.882),
        (-0.633, 0.974),
        (-0.33, 0.995),
        (-0.48, 0.737),
        (-1.298, 0.505),
    ]
    paint.solid(*[[(x, y, z) for z, y in fin] for x in [-0.012, 0.012]])
    for side in (-1, 1):
        decal(
            parts,
            [[(side * 0.014, y, z) for z in [-1.176, -1.391]] for y in [0.712, 0.866]],
            X * side,
            2,
            side < 0,
        )
    inlet = len(paint.points)
    cover = [
        (0, 0.985), (0.108, 0.979), (0.134, 0.951), (0.132, 0.904),
        (0.044, 0.825), (-0.044, 0.825), (-0.132, 0.904), (-0.134, 0.951), (-0.108, 0.979),
    ]
    mouth = [(x, y, -0.064) for x, y in cover]
    lip = [(x * 1.16, 0.9 + (y - 0.9) * 1.16, -0.136) for x, y in cover]
    paint.solid(lip, mouth, smooth=True, caps=False)
    trim.polygon(mouth, Z, 0x05080A)
    trim.box((0, 0.905, -0.058), (0.014, 0.159, 0.015), CARBON)
    trim.tube([(0, 0.98, -0.18), (0, 1.073, -0.174)], (0.022, 0.05), CARBON)
    trim.box((0, 1.074, -0.178), (0.301, 0.047, 0.131), DARK, 0.052)
    for side in (-1, 1):
        blade.tube(
            [(side * 0.089, 1.07, -0.117), (side * 0.089, 1.07, -0.101)], 0.018, 0x43576B, 12, caps=True
        )
    return nose_end, inlet


def radiators(parts):
    paint, trim, metal = parts["Paint"], parts["Trim"], parts["Metal"]
    profile = [
        (0.934, 0.052),
        (1, 0.438),
        (0.985, 0.85),
        (0.912, 0.985),
        (0.76, 1),
        (0.5, 0.939),
        (0.276, 0.913),
        (0.118, 0.965),
        (0.017, 0.834),
        (0, 0.594),
        (0.08, 0.167),
        (0.217, 0.04),
        (0.39, 0),
        (0.55, 0.012),
        (0.717, 0.026),
        (0.849, 0.041),
    ]
    # sweep the sill in and down underneath the intake. narrow at the rear
    # to open the channel between the wheel and engine cover.
    sections = refine(
        [
            (-1.482, 0.118, 0.29, 0.223, 0.398),
            (-1.147, 0.134, 0.514, 0.247, 0.405),
            (-0.919, 0.164, 0.714, 0.233, 0.443),
            (-0.642, 0.192, 0.842, 0.236, 0.517),
            (-0.128, 0.244, 0.917, 0.223, 0.609),
            (0.283, 0.26, 0.918, 0.256, 0.653),
            (0.577, 0.247, 0.898, 0.359, 0.665),
            (0.71, 0.28, 0.849, 0.374, 0.662),
            (0.769, 0.318, 0.822, 0.448, 0.643),
        ],
        4,
    )

    def point(z, u, v, off=0, side=1):
        l, r, b, t = spline(sections, z)
        return ((mix(l, r, u) + off) * side, mix(b, t, v), z)

    with parts.pair():
        shell = [[point(z, u, v) for u, v in profile] for z, *_ in sections]
        paint.grid([row[:9] for row in shell], X + Y)
        trim.grid([row[8:] + row[:1] for row in shell], -Y, 0x242730)
        paint.polygon(shell[0], -Z)
        # a rolled flange leads into a recessed black duct.
        brow = [(0.57 + (x - 0.57) * 0.88, 0.558 + (y - 0.558) * 0.765, z + 0.021) for x, y, z in shell[-1]]
        paint.grid([shell[-1], brow], wrap=True)
        tunnel = [(x, y, z - 0.076) for x, y, z in brow]
        trim.grid([brow, tunnel], wrap=True, colour=0x31363D)
        trim.polygon(tunnel, Z, 0x07090C)
        for i in range(5):
            trim.box((0.402 + i * 0.071, 0.591, 0.721), (0.012, 0.062, 0.014), CARBON)
        trim.tube(
            [(0.345, 0.429, 0.654), (0.441, 0.431, 0.802), (0.657, 0.445, 0.795), (0.73, 0.455, 0.756)],
            (0.017, 0.048),
            0x1B1D26,
            9,
        )
        # inset louvres on the shoulder of the cooling ramp.
        for i in range(11):
            z = -0.815 + i * 0.057
            trim.grid(
                [
                    [
                        point(z + 0.083 * t + dz, 0.317 + 0.231 * t, 0.958 + 0.009 * t)
                        for t in samples(0, 1, 3)
                    ]
                    for dz in [0, 0.032]
                ],
                Y,
                DARK,
            )
        # a shadow line separates the fence from the leading edge of the floor.
        for i in range(3):
            trim.tube(
                [(0.513, 0.147 + i * 0.05, 0.893), (0.882, 0.192 + i * 0.068, 0.986)],
                (0.006, 0.028), 0x27282C, 6,
            )
        # the carbon footplate sits outboard of the radiator inlet.
        fence = [(0.414, 0.162), (0.43, 0.293), (0.716, 0.455), (1.006, 0.447),
                 (1.008, 0.167), (0.963, 0.148), (0.49, 0.151)]
        trim.solid(*[[(x, y, z) for z, y in fence] for x in [0.914, 0.933]], 0x242529)
        for x in [0.89, 0.845]:
            trim.box((x, 0.292, 0.98), (0.009, 0.304, 0.114), CARBON)
        trim.tube([(0.932, 0.154, 0.424), (0.932, 0.154, 0.98), (0.932, 0.186, 1.009),
                   (0.932, 0.445, 1.009)], 0.008, BLACK, 5)
        # slim mirror nacelle with a diagonal outrigger and a back-silvered lens.
        trim.tube(
            [(0.256, 0.636, 0.471), (0.551, 0.749, 0.551), (0.732, 0.779, 0.576)], (0.012, 0.029), BLACK
        )
        trim.tube([(0.821, 0.645, 0.552), (0.75, 0.782, 0.587)], (0.008, 0.019), CARBON)
        paint.loft(
            [
                (0.495, 0.111, 0.731, 0.814, 0.702),
                (0.571, 0.12, 0.731, 0.815, 0.702),
                (0.619, 0.079, 0.751, 0.795, 0.697),
            ],
            power=0.52,
            sides=12,
        )
        metal.box((0.702, 0.773, 0.49), (0.194, 0.056, 0.012), 0x657887)
    # close the gap to the floor at the base of the cooling channel.
    sill = len(paint.points)
    with parts.pair():
        paint.grid(
            [
                [point(z, 0.4, 0.09), point(z, 0.35, 0), (mix(l, r, 0.275), 0.11, z)]
                for z, l, r, *_ in sections[1:-6]
            ],
            X,
        )
    for side in (-1, 1):
        decal(
            parts, [[(0.935 * side, y, z) for z in [0.581, 0.965]] for y in [0.171, 0.367]],
            X * side, 7, side > 0,
        )
    return sill


def driver(parts):
    cabin, blade = parts["Cockpit"], parts["Blade"]
    # armoured padding, harness, grips, steering display and gloved hands.
    cabin.ellipsoid((0, 0.631, 0.068), (0.285, 0.086, 0.444), BLACK)
    cabin.ellipsoid((0, 0.69, -0.131), (0.229, 0.125, 0.172), 0x303440)
    cabin.box((0, 0.738, 0.317), (0.254, 0.122, 0.077), BLACK, -0.19)
    cabin.box((0, 0.741, 0.274), (0.159, 0.089, 0.012), 0x3F5659, -0.19)
    with parts.pair():
        cabin.tube([(0.145, 0.757, -0.14), (0.199, 0.682, 0.072), (0.144, 0.717, 0.259)], 0.057, 0x222836, 10)
        cabin.tube([(0.143, 0.776, -0.101), (0.099, 0.684, 0.027)], (0.011, 0.035), 0xAE3F10)
        # each glove closes around a rubber grip: the back of the hand, four fingers and a thumb.
        x, z, glove = 0.141, 0.306, 0xC9CAC4
        cabin.tube([(x, 0.678, z - 0.011), (x, 0.79, z + 0.011)], 0.017, BLACK, 8, caps=True)
        cabin.ellipsoid((x + 0.024, 0.733, z - 0.022), (0.021, 0.045, 0.031), glove, sides=10, steps=5)
        for i, reach in enumerate([0.029, 0.034, 0.035, 0.032]):
            y = 0.701 + 0.0205 * i
            finger = [(x + 0.033, y, z - 0.006), (x + 0.03, y, z + 0.02), (x + 0.008, y, z + reach), (x - 0.02, y, z + 0.021)]
            cabin.tube(finger, 0.0108, glove, 6, axis=Y, caps=True)
        cabin.tube([(x + 0.02, 0.765, z - 0.036), (x - 0.006, 0.777, z - 0.034), (x - 0.028, 0.776, z - 0.02)], 0.0115, glove, 6, axis=Y, caps=True)
    # full-face helmet with a continuous wraparound visor, vents and rubber gasket.
    helmet = refine(
        [
            (-0.27, 0.041, 0.799, 0.881),
            (-0.228, 0.112, 0.722, 0.935),
            (-0.123, 0.149, 0.708, 0.98),
            (-0.03, 0.144, 0.711, 0.964),
            (0.038, 0.118, 0.715, 0.921),
            (0.077, 0.097, 0.729, 0.834),
            (0.091, 0.047, 0.752, 0.796),
        ],
        3,
    )
    cabin.loft(helmet, 0xF1E5BA, power=0.78)
    for low, high, colour in [(0.802, 0.918, BLACK), (0.917, 0.94, LIME)]:
        cabin.grid(
            [
                [
                    (0.159 * signed(sin(a), 0.76), y - 0.017 * cos(a), -0.093 + 0.191 * signed(cos(a), 0.79))
                    for a in samples(-1.669, 1.669, 24)
                ]
                for y in [low, high]
            ],
            Z,
            colour,
        )
    parts["Glass"].grid(
        [
            [
                (0.161 * signed(sin(a), 0.76), y - 0.015 * cos(a), -0.093 + 0.193 * signed(cos(a), 0.79))
                for a in samples(-1.62, 1.62, 32)
            ]
            for y in [0.817, 0.87, 0.902]
        ],
        Z,
        lambda i, j: (0x0A1930, 0x315482, 0x426B87)[i],
    )
    with parts.pair():
        for r, tint in [(0.027, CARBON), (0.015, 0xBFBCC6)]:
            x = 0.159 + (0.027 - r) * 0.3
            cabin.tube([(x - 0.012, 0.85, -0.093), (x, 0.85, -0.093)], r, tint, 12, caps=True)
        cabin.tube(
            [
                (0.058, 0.743, 0.087),
                (0.09, 0.76, 0.046),
                (0.127, 0.765, -0.04),
                (0.141, 0.801, -0.098),
                (0.127, 0.82, -0.193),
            ],
            0.012,
            0x202733,
        )
    cabin.tube(
        [(0, 0.887, -0.253), (0, 0.947, -0.196), (0, 0.967, -0.113), (0, 0.939, -0.006)],
        (0.017, 0.041),
        0x203142,
        12,
        axis=Y,
    )
    # seat the driver low behind the shoulders, in front of the air intake.
    for part in (cabin, parts["Glass"]):
        for p in part.points:
            p.y -= 0.088
            p.z += 0.21
    # continuous halo, with the centre support just behind the nose camera.
    rail = [
        (-0.17, 0.292, 0.727),
        (-0.076, 0.311, 0.788),
        (0.132, 0.308, 0.84),
        (0.359, 0.282, 0.874),
        (0.51, 0.209, 0.882),
        (0.631, 0.105, 0.875),
        (0.674, 0, 0.86),
    ]
    # it goes from shoulder to shoulder in one piece. two halves would show a crease in front of the driver.
    around = lambda keys, up: through(
        [(x, y + up, z) for z, x, y in keys] + [(-x, y + up, z) for z, x, y in reversed(keys[:-1])], 4
    )
    parts["Paint"].tube(around(rail, 0), (0.021, 0.027), WHITE, 10)
    blade.tube(around(rail[2:], 0.019), 0.004, DARK, 6)
    # swap the near pillar with the helmet and wheel in the driver's view.
    cabin.loft(
        [
            (0.627, 0.012, 0.853, 0.881),
            (0.675, 0.021, 0.797, 0.874),
            (0.733, 0.025, 0.666, 0.785),
            (0.776, 0.022, 0.638, 0.681),
        ],
        0x171B24,
        sides=12,
    )


def single_seater(parts, spec):
    floor(parts)
    suspension(parts, spec)
    wings(parts)
    paint = parts["Paint"]
    endplates = len(paint.points)
    nose, inlet = hull(parts)
    pods = len(paint.points)
    sill = radiators(parts)
    halo = len(paint.points)
    driver(parts)

    def project(face, index):
        # use the side of the face, so opposite lettering meets at the centreline.
        # blender's vertical axis is z and the car points down its y axis.
        x, depth, _ = face.center
        across, y, z = paint.points[index]
        u, v = 462.5 + 191.5 * z, 214 - 191.5 * y
        if index < endplates:
            if face.normal.x * x < 0.2:
                u, v = 12, 122
        elif index < nose:
            if depth > -0.69:
                v = 194 + v / 5
            else:
                # follow the same longitudinal seams even where the nose slopes down.
                span, low, high = spline(MONOCOQUE, -depth)
                width, bottom, top = spline(MONOCOQUE, z)
                if face.center.z > (low + high) / 2 and abs(x) < 0.7 * span:
                    v = 55 + 15 * across / width
                elif depth < -1.76:
                    # the nose sides taper to a point directly behind the endplates.
                    u, v = u + 20, 28 - 44 * (y - bottom) / (top - bottom)
        elif index >= halo:
            # the halo gets its own strip above the nose on the paint sheet.
            u, v = u + 210, 22 - 191.5 * (y - 0.72)
        elif index >= sill:
            v = max(171, v - 3)
        elif index >= pods and face.normal.z > 0.69:
            # unlettered shoulder colour over the cooling louvres.
            v = 194 + v / 5
        elif inlet <= index < pods:
            u = max(u, 440)
        return ((16 + u) / 1024, 1 - (20 + v + (256 if x > 0 else 0)) / 512)

    paint.projection = project
