"""Sport, saloon and utility trim, laid out on the actual body panels."""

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
)

VENT = 0x090D12
SLATE = 0x343D47
CHROME = 0xBAC3CA
LENS = 0x3E0D14


def fascia(car, p, front):
    """Build a stack of fascia patches from left-to-right vertical sections."""
    trim, metal = p["Trim"], p["Metal"]
    sign = 1 if front else -1
    normal = sign * Z
    gt, suv = car.gt, car.suv
    s = car.shape.sill
    light = p["Headlight" if front else "Brakelight"]
    steps = car.count(4, 2, 1)

    def inset(keys, tint, depth=0.013, dest=trim, bevel=False):
        cuts = refine(keys, steps)

        # match the flat plate pad and corner radius of the bumper.
        def sheet(lift):
            return [[car.face(front, u, y, lift) for y in (lower, upper)] for u, lower, upper in cuts]

        grid = sheet(depth)
        dest.grid(grid, normal, tint)
        if bevel:
            inner = sheet(-0.002)
            for edge in (0, 1):
                trim.grid([[a[edge], b[edge]] for a, b in zip(grid, inner)], Y if edge else -Y, SLATE)
            for edge in (0, -1):
                trim.grid([grid[edge], inner[edge]], X, BLACK)

    if front and gt:
        # outboard cooling intakes flank a lower divided radiator.
        inset(
            [(0, 0.163, 0.333), (0.255, 0.164, 0.321), (0.422, 0.181, 0.292), (0.547, 0.279, 0.28)],
            VENT,
            0.014,
            bevel=True,
        )
        inset(
            [(0.444, 0.173, 0.186), (0.646, 0.161, 0.302), (0.93, 0.177, 0.337), (0.967, 0.201, 0.285)],
            VENT,
            0.022,
            bevel=True,
        )
        for y in [0.196, 0.232, 0.268]:
            inset(
                [(0.644, y, y + 0.009), (0.817, y + 0.003, y + 0.014), (0.924, y + 0.02, y + 0.026)],
                SLATE,
                0.033,
            )
        for y in [0.192, 0.217, 0.242, 0.267, 0.292]:
            inset([(0, y, y + 0.005), (0.318, y, y + 0.005), (0.409, y - 0.015, y - 0.011)], 0x222932, 0.017)
        inset([(0.477, 0.171, 0.177), (0.554, 0.209, 0.251), (0.651, 0.302, 0.307)], SLATE, 0.036)
        inset([(0.134, 0.287, 0.31), (0.204, 0.217, 0.255), (0.286, 0.163, 0.192)], 0x22262D, 0.027)
    elif front and suv:
        inset(
            [(0, 0.482, 0.825), (0.383, 0.49, 0.819), (0.589, 0.631, 0.798), (0.63, 0.711, 0.796)],
            VENT,
            0.012,
            bevel=True,
        )
        inset([(0, 0.773, 0.807), (0.379, 0.773, 0.811), (0.609, 0.762, 0.789)], STEEL, 0.025, metal)
        for i in range(5):
            u = 0.038 + i * 0.095
            inset([(u, 0.512 + 0.023 * i, 0.745), (u + 0.036, 0.512 + 0.023 * i, 0.745)], SLATE, 0.021)
        inset(
            [(0.565, 0.682, 0.791), (0.693, 0.595, 0.812), (0.924, 0.603, 0.811), (0.98, 0.711, 0.782)],
            BLACK,
            0.019,
            bevel=True,
        )
        inset([(0.574, 0.774, 0.794), (0.749, 0.758, 0.788), (0.961, 0.772, 0.798)], WHITE, 0.033, light)
        inset(
            [(0.765, 0.737, 0.744), (0.814, 0.664, 0.733), (0.904, 0.65, 0.746), (0.94, 0.711, 0.748)],
            0x667687,
            0.031,
            metal,
        )
        inset([(0.683, 0.679, 0.704), (0.754, 0.678, 0.709)], WHITE, 0.035, light)
        inset([(0.86, 0.644, 0.709), (0.891, 0.636, 0.71)], WHITE, 0.036, light)
        inset(
            [(0, 0.237, 0.433), (0.529, 0.218, 0.432), (0.874, 0.244, 0.491), (0.991, 0.272, 0.509)],
            CARBON,
            0.015,
            bevel=True,
        )
        inset([(0, 0.244, 0.306), (0.476, 0.246, 0.304), (0.625, 0.321, 0.347)], STEEL, 0.031, metal)
        inset([(0.698, 0.333, 0.414), (0.856, 0.35, 0.448), (0.933, 0.383, 0.453)], VENT, 0.034)
        inset([(0.736, 0.374, 0.391), (0.902, 0.401, 0.423)], WHITE, 0.038, light)
    elif front:
        inset(
            [(0, 0.377, 0.638), (0.306, 0.376, 0.619), (0.476, 0.485, 0.616), (0.541, 0.566, 0.605)],
            BLACK,
            0.017,
            bevel=True,
        )
        for i in range(8):
            u = 0.028 + i * 0.053
            y = 0.385 + max(0, i - 5) * 0.037
            inset([(u, y, 0.606), (u + 0.012, y, 0.606)], 0x50545B, 0.029, metal)
        inset([(0, 0.607, 0.636), (0.349, 0.601, 0.626), (0.58, 0.587, 0.598)], CHROME, 0.031, metal)
        inset(
            [(0.467, 0.547, 0.606), (0.656, 0.516, 0.646), (0.885, 0.55, 0.661), (0.983, 0.618, 0.663)],
            VENT,
            0.022,
            bevel=True,
        )
        inset(
            [(0.512, 0.587, 0.603), (0.676, 0.602, 0.628), (0.903, 0.636, 0.654), (0.967, 0.648, 0.665)],
            WHITE,
            0.032,
            light,
        )
        inset([(0.611, 0.536, 0.552), (0.786, 0.551, 0.563), (0.899, 0.588, 0.601)], WHITE, 0.032, light)
        for u in [0.648, 0.747]:
            inset([(u, 0.569, 0.592), (u + 0.052, 0.571, 0.598)], 0x8494A6, 0.032, metal)
        inset([(0, 0.199, 0.328), (0.434, 0.21, 0.327), (0.581, 0.279, 0.293)], VENT, 0.02, bevel=True)
        inset(
            [(0.572, 0.258, 0.271), (0.747, 0.211, 0.429), (0.895, 0.226, 0.462), (0.947, 0.303, 0.449)],
            BLACK,
            0.021,
            bevel=True,
        )
        for y in [0.253, 0.31, 0.367]:
            inset([(0.744, y, y + 0.014), (0.924, y + 0.034, y + 0.046)], SLATE, 0.035)
        inset([(0.434, 0.212, 0.227), (0.747, 0.199, 0.211), (0.906, 0.214, 0.235)], CHROME, 0.026, metal)
    elif gt:
        inset(
            [
                (0, 0.598, 0.759),
                (0.359, 0.579, 0.747),
                (0.696, 0.556, 0.714),
                (0.924, 0.613, 0.703),
                (0.991, 0.661, 0.68),
            ],
            VENT,
            0.011,
            bevel=True,
        )
        inset(
            [
                (0, 0.687, 0.734),
                (0.368, 0.672, 0.722),
                (0.643, 0.625, 0.705),
                (0.932, 0.653, 0.697),
                (0.994, 0.667, 0.688),
            ],
            LENS,
            0.023,
        )
        inset(
            [
                (0, 0.705, 0.717),
                (0.325, 0.691, 0.707),
                (0.645, 0.661, 0.69),
                (0.897, 0.668, 0.689),
                (0.979, 0.671, 0.683),
            ],
            WHITE,
            0.031,
            light,
        )
        inset([(0.371, 0.666, 0.668), (0.647, 0.622, 0.642), (0.84, 0.641, 0.65)], WHITE, 0.032, light)
        inset(
            [(0.297, 0.366, 0.527), (0.632, 0.336, 0.52), (0.869, 0.376, 0.546), (0.941, 0.484, 0.531)],
            VENT,
            0.014,
            bevel=True,
        )
        for y in [0.397, 0.436, 0.477]:
            inset(
                [(0.32, y, y + 0.006), (0.631, y - 0.021, y - 0.011), (0.882, y + 0.018, y + 0.024)],
                SLATE,
                0.019,
            )
        inset(
            [(0, 0.131, 0.343), (0.518, 0.121, 0.324), (0.833, 0.15, 0.312), (0.993, 0.176, 0.274)],
            0x141922,
            0.017,
            bevel=True,
        )
        for x in [0.126, 0.328, 0.555, 0.773]:
            pt = car.face(front, x, 0.211, 0.038)
            trim.box(pt, (0.024, 0.202, 0.15), 0x222631, -0.23)
        inset([(0.633, 0.288, 0.303), (0.861, 0.282, 0.301)], 0x9E111F, 0.032)
    elif suv:
        inset(
            [(0, 0.994, 1.072), (0.638, 0.989, 1.069), (0.927, 0.992, 1.064), (0.984, 1.021, 1.059)],
            CARBON,
            0.014,
            bevel=True,
        )
        inset(
            [(0.563, 0.961, 1.049), (0.789, 0.901, 1.061), (0.923, 0.791, 1.053), (0.987, 0.832, 1.046)],
            BLACK,
            0.027,
            bevel=True,
        )
        inset(
            [(0.581, 0.974, 1.039), (0.753, 0.961, 1.041), (0.924, 0.871, 1.038), (0.963, 0.896, 1.032)],
            LENS,
            0.032,
        )
        inset([(0.608, 1.01, 1.031), (0.79, 0.985, 1.026), (0.947, 0.98, 1.025)], WHITE, 0.039, light)
        for u in [0.813, 0.875, 0.938]:
            y = 0.929 - (u - 0.813) * 0.588
            inset([(u, y, 0.977), (u + 0.027, y - 0.003, 0.986)], WHITE, 0.041, light)
        inset(
            [(0, 0.227, 0.493), (0.478, 0.22, 0.479), (0.653, 0.226, 0.526), (0.975, 0.276, 0.555)],
            CARBON,
            0.014,
            bevel=True,
        )
        inset([(0, 0.223, 0.309), (0.504, 0.23, 0.31), (0.658, 0.302, 0.385)], 0x8A949C, 0.038, metal)
        inset([(0.667, 0.439, 0.487), (0.835, 0.461, 0.509), (0.934, 0.48, 0.53)], 0x941325, 0.03)
        inset([(0, 0.534, 0.561), (0.433, 0.533, 0.556), (0.709, 0.569, 0.582)], STEEL, 0.014, metal)
    else:
        inset(
            [
                (0.216, 0.819, 0.941),
                (0.473, 0.793, 0.914),
                (0.791, 0.764, 0.88),
                (0.953, 0.804, 0.858),
                (0.992, 0.832, 0.853),
            ],
            BLACK,
            0.013,
            bevel=True,
        )
        inset(
            [(0.23, 0.838, 0.929), (0.512, 0.811, 0.894), (0.763, 0.787, 0.864), (0.927, 0.825, 0.857)],
            LENS,
            0.021,
        )
        inset(
            [(0.241, 0.896, 0.917), (0.494, 0.864, 0.886), (0.734, 0.83, 0.857), (0.971, 0.841, 0.857)],
            WHITE,
            0.027,
            light,
        )
        inset(
            [(0.283, 0.86, 0.866), (0.459, 0.815, 0.833), (0.725, 0.797, 0.82), (0.864, 0.824, 0.831)],
            WHITE,
            0.027,
            light,
        )
        inset(
            [(0, 0.171, 0.343), (0.455, 0.156, 0.346), (0.761, 0.168, 0.371), (0.992, 0.201, 0.408)],
            CARBON,
            0.017,
            bevel=True,
        )
        inset([(0.541, 0.357, 0.382), (0.861, 0.379, 0.412)], 0x972537, 0.025)
        inset([(0, 0.304, 0.319), (0.431, 0.307, 0.326), (0.627, 0.326, 0.346)], STEEL, 0.027, metal)
    # a folded splitter follows the body rather than crossing the corners.
    rib = [car.face(front, u, s, 0.035) for u in samples(0, 1, car.count(23, 13, 5))]
    trim.grid(
        [
            [
                a - 0.115 * normal,
                a + 0.025 * normal,
                a + 0.032 * normal - 0.037 * Y,
                a - 0.115 * normal - 0.037 * Y,
            ]
            for a in rib
        ],
        normal,
        CARBON,
    )
    if gt:
        metal.tube([a + 0.032 * normal - 0.021 * Y for a in rib], 0.006, 0x6C7078, 5)
    if not front:
        # rolled chrome edges, dark tailpipes and smaller inner liners.
        x, y = (0.461, 0.441) if gt else ((0.663, 0.343) if suv else (0.629, 0.249))
        for centre in [x, x + 0.151] if gt else [x]:
            a = car.face(False, centre, 0.369, 0.049)
            x0 = a.x
            z0 = a.z if not gt else a.z - 0.012
            r = 0.067 if gt else 0.059
            for d1, d2, radius, shade in [(0, 0.145, r, 0xA7AAAB), (-0.002, 0.004, r - 0.01, 0x070A0F)]:
                metal.tube(
                    [(x0, y, z0 + d1), (x0, y, z0 + d2)], radius, shade, car.count(26, 14, 7), caps=True
                )
        # narrow rear corner lenses extending onto the quarter panel.
        h = 0.668 if gt else (1.019 if suv else 0.832)
        z0 = car.ends[0]
        end = z0 + (0.37 if suv else 0.323)
        for material, d, shift, tint in [(trim, 0.054, 0.006, LENS), (light, 0.012, 0.012, WHITE)]:
            material.grid(
                [
                    [car.flank(z, h + 0.043 * t + k * d * (1 - 0.76 * t), shift) for k in [-1, 1]]
                    for t in samples(0, 1, car.count(15, 8, 3))
                    for z in [mix(z0, end, t)]
                ],
                X,
                tint,
            )


def details(car, p):
    badges(car, p)
    with p.pair():
        side_details(car, p)
        fascia(car, p, False)
        fascia(car, p, True)
    if car.gt:
        kit(car, p)
    p["Trim"].box(V(car.spec.plate) + Z * 0.019, (0.394, 0.205, 0.031), 0x151820)


def side_details(car, p):
    paint, metal, trim = p["Paint"], p["Metal"], p["Trim"]
    gt, suv = car.gt, car.suv
    sill = car.shape.sill
    seal = 0x23242A
    # mirrors have a painted upper shell, black gasket and recessed silver.
    stem = car.canopy(0.902, 0.119, 1)
    x, y, z = stem + V((0.193, 0.09, -0.075))
    trim.tube(
        [stem - 0.042 * X, (x - 0.116, y - 0.026, z + 0.034), (x - 0.028, y - 0.011, z)],
        (0.026, 0.043),
        CARBON,
        9,
    )
    for material, dy0, dy1, col in [(trim, -0.067, -0.009, CARBON), (paint, -0.009, 0.069, WHITE)]:
        material.loft(
            [
                (z - 0.069, 0.119, y + dy0, y + dy1, x),
                (z + 0.015, 0.131, y + dy0, y + dy1, x),
                (z + 0.081, 0.082, y + 0.65 * dy0, y + 0.68 * dy1, x - 0.026),
                (z + 0.094, 0.038, y + 0.29 * dy0, y + 0.34 * dy1, x - 0.031),
            ],
            col,
            power=0.611,
            sides=12,
        )
    metal.loft(
        [(z - 0.076, 0.107, y - 0.048, y + 0.047, x), (z - 0.071, 0.109, y - 0.052, y + 0.052, x)],
        0x65757F,
        power=0.58,
        sides=14,
    )
    metal.tube(
        [(x + 0.127, y - 0.009, z), (x + 0.094, y - 0.008, z + 0.055), (x + 0.038, y - 0.008, z + 0.083)],
        0.006,
        CHROME,
        6,
    )

    def seam(points):
        trim.tube(points, 0.003 if not car.mobile else 0.004, seal, 4)

    def side(z, t, off=0.006):
        return car.flank(z, mix(sill, car.section(z)[1], t), off)

    def draw(keys):
        seam([side(z, t) for t, z in refine(keys, car.count(5, 3, 1))])

    # door cut lines follow the lower return of the stamping and run into
    # the A and B pillars. the rear opening runs around the wheelhouse.
    start = -0.582 if gt else -0.153
    front = 0.831 if gt else (0.676 if suv else 0.901)
    rear = -0.754 if suv else -0.774
    low = 0.148 if suv else 0.111
    draw(
        [
            (low, front - 0.098),
            (0.168 if not suv else 0.212, front - 0.026),
            (0.491, front + 0.007),
            (0.88, front),
            (1, front - 0.041),
        ]
    )
    draw([(low, start + 0.089), (0.238, start + 0.019), (0.864, start - 0.033), (1, start - 0.032)])
    seam([side(z, low) for z in samples(start + 0.081, front - 0.092, car.count(18, 7, 1))])
    if not gt:
        draw(
            [
                (low, rear + 0.123),
                (0.247, rear + 0.039),
                (0.528, rear - 0.04),
                (0.744, rear - 0.219),
                (0.896, rear - 0.514),
                (1, rear - 0.574),
            ]
        )
        seam([side(z, low) for z in samples(rear + 0.121, start + 0.113, car.count(8, 4, 1))])
    for z in [start + 0.158] if gt else [start + 0.174, rear - 0.3]:
        # dark inset and flush machined grip.
        for shade, w, d in [(BLACK, 0.019, 0.009), (0x51596B if gt else CHROME, 0.011, 0.024)]:
            metal.tube(
                [side(z + t, 0.876, d) for t in [-0.093, -0.067, 0.059, 0.093]],
                (w, 0.007),
                shade,
                7,
                caps=True,
            )
    if gt:

        def scoop(keys, shade, offset):
            trim.grid(
                [
                    [side(z, t, offset) for t in samples(a, b, car.count(11, 6, 2))]
                    for z, a, b in refine(keys, car.count(6, 4, 2))
                ],
                X,
                shade,
            )

        scoop(
            [
                (-0.949, 0.247, 0.683),
                (-0.854, 0.19, 0.812),
                (-0.726, 0.302, 0.81),
                (-0.409, 0.567, 0.732),
                (-0.147, 0.643, 0.661),
            ],
            SLATE,
            0.013,
        )
        scoop(
            [
                (-0.911, 0.299, 0.68),
                (-0.834, 0.261, 0.78),
                (-0.731, 0.38, 0.773),
                (-0.411, 0.641, 0.705),
                (-0.228, 0.652, 0.663),
            ],
            VENT,
            0.023,
        )
        trim.tube(
            [
                side(z, t, 0.023)
                for z, t in refine([(-0.881, 0.238), (-0.83, 0.334), (-0.545, 0.617), (-0.206, 0.651)], 5)
            ],
            (0.012, 0.021),
            CARBON,
            7,
        )
        scoop(
            [(0.716, 0.235, 0.254), (0.822, 0.299, 0.357), (0.898, 0.458, 0.667), (0.934, 0.553, 0.71)],
            CARBON,
            0.014,
        )
    if not car.mobile:
        # pressed panel joints along the bonnet and rear lid.
        seam(
            [
                car.hood(z, u) + Y * 0.004
                for z, u in refine(
                    [
                        (1.006, 0.641),
                        (1.257, 0.564),
                        (1.835, 0.472),
                        (car.ends[1] - 0.11, 0.421),
                        (car.ends[1] - 0.066, 0.333),
                    ],
                    6,
                )
            ]
        )
        seam([car.hood(car.ends[1] - 0.066, u) + Y * 0.004 for u in samples(0, 0.333, 7)])
        seam(
            [
                car.hood(z, u) + Y * 0.006
                for z, u in refine(
                    [(car.ends[0] + 0.071, 0.362), (-1.959, 0.543), (-1.774 if not suv else -1.817, 0.722)], 6
                )
            ]
        )
    if suv:
        trim.grid(
            [[side(z, 0, 0.033), side(z, 0.135, 0.018)] for z in samples(rear, front + 0.084, 13)],
            X,
            0x20242B,
        )


def kit(car, p):
    from formula import wing_skin

    trim, metal, wing = p["Trim"], p["Metal"], p["Wing"]
    # a twin-stay carbon wing and end fences belong to the track model.
    with p.pair():
        profile = [
            (-1.699, 0.836),
            (-1.741, 0.941),
            (-1.885, 1.181),
            (-1.861, 1.213),
            (-1.802, 1.231),
            (-1.821, 1.279),
            (-1.963, 1.249),
            (-1.979, 1.142),
            (-1.85, 0.958),
            (-1.904, 0.824),
        ]
        wing.solid(*[[(x, y, z) for z, y in profile] for x in [0.433, 0.465]], CARBON)
        for y, z in [(0.939, -1.801), (1.213, -1.916)]:
            wing.tube([(0.457, y, z), (0.471, y, z)], 0.017, 0xA5A39E, 10, caps=True)
        wing.box((0.441, 0.86, -1.788), (0.097, 0.032, 0.254), BLACK)
        section = [
            (-2.203, 1.324),
            (-2.181, 1.167),
            (-1.862, 1.089),
            (-1.797, 1.117),
            (-1.816, 1.193),
            (-1.916, 1.277),
        ]
        wing.solid(*[[(x, y, z) for z, y in section] for x in [0.961, 0.975]], 0x16191D)
        for n in range(3):
            z = -2.176 + n * 0.039
            wing.polygon(
                [
                    (0.977, 1.203, z),
                    (0.977, 1.208, z + 0.022),
                    (0.977, 1.265, z + 0.059),
                    (0.977, 1.263, z + 0.036),
                ],
                X,
                0xDCDED2,
            )

        # brake duct across the front wing, dark slats and heat outlets.
        def port(keys):
            trim.grid(
                [[car.hood(z, u) + Y * 0.009 for u in samples(a, b, 6)] for z, a, b in refine(keys, 4)],
                Y,
                VENT,
            )

        port([(1.333, 0.121, 0.404), (1.531, 0.132, 0.383), (1.844, 0.239, 0.289)])
        for i in range(5):
            z = 1.381 + 0.063 * i
            trim.grid(
                [
                    [car.hood(s, u) + Y * 0.015 for u in samples(0.142 + 0.011 * i, 0.393 - 0.014 * i, 6)]
                    for s in [z, z + 0.021]
                ],
                Y,
                0x33363D,
            )
        port([(1.119, 0.694, 0.842), (1.259, 0.683, 0.843), (1.522, 0.717, 0.827)])
        for i in range(6):
            z = 1.154 + 0.058 * i
            metal.tube(
                [car.hood(z, u) + Y * 0.014 for u in samples(0.697, 0.849, 5)], (0.008, 0.011), SLATE, 5
            )
        # blade daylight lamps following the rising shoulder.
        for section, mat, col, h in [
            (
                [(1.841, 0.799, 0.828), (2.023, 0.561, 0.894), (2.184, 0.492, 0.917), (2.241, 0.497, 0.83)],
                trim,
                0x1A202C,
                0.007,
            ),
            ([(1.904, 0.811, 0.832), (2.091, 0.721, 0.846), (2.167, 0.611, 0.751)], metal, 0x838A90, 0.013),
            (
                [(1.892, 0.831, 0.843), (2.186, 0.838, 0.88), (2.224, 0.577, 0.85)],
                p["Headlight"],
                WHITE,
                0.018,
            ),
        ]:
            mat.grid(
                [[car.hood(z, u) + h * Y for u in samples(a, b, 8)] for z, a, b in refine(section, 6)], Y, col
            )
        for k in range(3):
            u = 0.605 + k * 0.077
            p["Headlight"].grid(
                [
                    [car.hood(z, t) + Y * 0.022 for t in [u, u + 0.047]]
                    for z in [2.121 - 0.024 * k, 2.19 - 0.022 * k]
                ],
                Y,
                WHITE,
            )
        trim.tube(
            [car.hood(-2.158, u) + Y * 0.018 for u in samples(0, 0.925, 18)],
            (0.021, 0.041),
            CARBON,
            7,
            caps=True,
        )
        # rear axle heat vents and longitudinal engine cover rails.
        trim.tube(
            [car.hood(z, 0.682) + Y * 0.014 for z in samples(-2.107, -1.279, 16)], (0.021, 0.026), 0x2A2C35, 6
        )
        for z in samples(-2.04, -1.419, 9):
            trim.grid(
                [[car.hood(s, u) + Y * 0.017 for u in samples(0, 0.578, 8)] for s in [z, z + 0.046]],
                Y,
                0x161921,
            )
    for i in [0, 1]:
        spans = [
            (
                x,
                1.152 + 0.042 * i + 0.045 * x * x,
                -1.816 - 0.217 * i - 0.061 * x * x,
                0.235 if not i else 0.081,
                0.047 if not i else 0.036,
            )
            for x in samples(-0.965, 0.965, 21)
        ]
        wing_skin(wing, spans, 0x1F2229)
        wing.tube([(x, y + r, z - d) for x, y, z, d, r in spans], 0.008, 0x808085, 6)
    for sign in [-1, 1]:

        def on_door(z, t, sign=sign):
            point = car.flank(z, mix(car.shape.sill, car.section(z)[1], t), 0.014)
            point.x *= sign
            return point

        decal(
            p,
            [[on_door(z, t) for z in samples(0.526, 0.112, 14)] for t in samples(0.261, 0.815, 13)],
            sign * X,
            6,
            sign < 0,
        )
        decal(
            p,
            [[on_door(z, t) for z in samples(0.563, -0.447, 19)] for t in [0.119, 0.206]],
            sign * X,
            7,
            sign < 0,
        )
    decal(
        p,
        [[car.hood(z, u) + 0.008 * Y for u in samples(-0.373, 0.373, 13)] for z in samples(2.126, 1.877, 5)],
        Y,
        0,
    )


def badges(car, p):
    trim, metal = p["Trim"], p["Metal"]
    gt, suv = car.gt, car.suv
    for front in [False, True]:
        y = (0.415 if gt else 0.674 if suv else 0.499) if front else (0.78 if gt else 1.031 if suv else 0.88)
        q = car.face(front, 0, y, 0.053 if not front else 0.037)
        n = Z if front else -Z
        for d in [-1, 0, 1]:
            a = q + X * (0.039 * d) - 0.023 * Y
            metal.polygon(
                [a - 0.026 * X, a - 0.006 * X, a + 0.026 * X + 0.048 * Y, a + 0.006 * X + 0.048 * Y],
                n,
                0xDCDEDF,
            )
    if not gt:
        # seams along the boot lid, a recessed pull and rear window heater.
        def around(y, u, lift=0.007):
            return car.face(False, u, y, lift)

        height = 0.624 if suv else 0.474
        outer = 0.816 if suv else 0.732
        with p.pair():
            line = [
                around(y, u)
                for u, y in refine(
                    [
                        (0, height),
                        (0.485, height),
                        (0.624, height + 0.021),
                        (outer - 0.031, height + 0.113),
                        (outer, height + 0.153),
                    ],
                    4,
                )
            ]
            line.extend(around(y, outer) for y in samples(height + 0.17, 1.043 if suv else 0.826, 8))
            trim.tube(line, 0.0033, 0x33373C, 5)
            if not suv:
                trim.tube([around(y, 0.278, 0.033) for y in samples(0.798, 0.963, 6)], 0.004, BLACK, 5)
            y = car.spec.plate[1] + 0.125
            metal.grid(
                [[around(y + d, x, 0.023) for d in [0, 0.019]] for x in samples(0, 0.249, 6)], -Z, 0x727E87
            )
            # a red brake strip follows the upper glass seal.
            p["Brakelight"].grid(
                [[car.canopy(0, t, u, 0.011) for u in samples(0, 0.308, 6)] for t in [0.872, 0.918]],
                -Z,
                WHITE,
            )
        if suv:
            trim.tube([car.canopy(0, 0.17, u, 0.017) for u in samples(-0.652, 0.107, 11)], 0.013, CARBON, 6)
            trim.tube([car.canopy(0, 0.13, 0.07, 0.013), car.canopy(0, 0.17, -0.307, 0.022)], 0.017, BLACK, 6)
        if not car.mobile:
            for t in samples(0.269, 0.772, 7):
                trim.tube(
                    [car.canopy(0, t, u, 0.003) for u in samples(-0.883, 0.883, 16)], 0.001, 0x27282B, 4
                )
