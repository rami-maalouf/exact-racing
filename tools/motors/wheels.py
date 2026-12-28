"""Build one wheel per axle. Local positive x points out of the wheel."""

from math import cos, sin, tau

from geometry import BLACK, CARBON, X, samples


def radial(x, r, a):
    return (x, r * cos(a), r * sin(a))


def turn(surface, profile, colour, facets, *, smooth=True, uv=None):
    rows = [[radial(x, r, tau * i / facets) for i in range(facets)] for x, r in profile]
    surface.grid(rows, wrap=True, colour=colour, smooth=smooth, uv=uv)


def spoke(surface, a, section, depth, colour):
    front = [radial(x, r, a + b) for x, r, b in section]
    back = [(x - depth, y, z) for x, y, z in front]
    surface.solid(back, front, colour)


def make_wheel(parts, spec, axle, small):
    formula = spec.name == "formula"
    wide = spec.name == "vector"
    n = 36 if small else 56
    rim, tyre = parts["Rim"], parts["Rubber"]
    r = spec.radius
    w = spec.widths[axle] * 0.5
    lip = 0.235 if formula else (0.26 if wide else 0.24)
    # the rounded shoulder carries onto the tread. shallow channels break
    # up the highlights without using a separate material or a bump map.
    profile = [
        (-w + 0.006, lip),
        (-w, lip + 0.037),
        (-w, r - 0.038),
        (-w + 0.005, r - 0.017),
        (-w + 0.017, r - 0.005),
        (-w + 0.032, r),
    ]
    if not (small or formula):
        for centre in [-w * 0.42, 0, w * 0.42]:
            profile += [(centre - 0.006, r), (centre, r - 0.008), (centre + 0.006, r)]
    profile += [(-x, radius) for x, radius in reversed(profile[:6])]
    # the centre of the texture wraps around the tread. the narrow strips
    # on either edge cover the curved shoulders and the face of each bead.
    side = [0.0, 0.04, 0.077, 0.11, 0.14, 0.17]
    across = side + [0.5 + 0.39 * x / w for x, _ in profile[6:-6]] + [1 - u for u in reversed(side)]
    turn(tyre, profile, 0x25272B if formula else 0x22252A, n, uv=lambda i, j: (across[i], j / n))
    turn(tyre, [(w - 0.005, lip + 0.012), (w - 0.004, lip + 0.008)], 0x34363A, n)
    turn(rim, [(-w + 0.011, 0.003), (-w + 0.011, lip), (w, lip)], CARBON, n, smooth=False)
    turn(rim, [(w - 0.012, lip - 0.015), (-w + 0.01, lip - 0.015)], 0x272930, n)
    if formula:
        turn(rim, [(w + 0.002, lip), (w + 0.001, lip - 0.013)], 0x23252A, n)
        # the rounded carbon annulus surrounds six pairs of recessed alloy spokes.
        turn(
            rim,
            [
                (w - 0.004, 0.226),
                (w - 0.001, 0.207),
                (w - 0.003, 0.169),
                (w - 0.01, 0.157),
                (w - 0.055, 0.156),
                (w - 0.055, 0.009),
            ],
            0x1C1F24,
            n,
        )
        for i in range(6):
            for sign in (-1, 1):
                section = [(0.048, 0.10), (0.158, 0.11), (0.158, 0.20), (0.075, 0.32), (0.051, 0.48)]
                face = [(w - 0.01, d, sign * angle) for d, angle in section]
                spoke(rim, i * tau / 6, face, 0.019, 0x33353A)
        turn(rim, [(w - 0.029, 0.063), (w - 0.008, 0.052), (w - 0.008, 0.032)], 0x2B2D32, 24)
        nut = w - 0.002
        # one radial uv island follows the tyre, the rim and the removable cover.
        p = parts["Lettering"]
        radii = [r - 0.036, lip, 0.158, 0.038]
        offsets = [0.001, 0.004, 0.001, -0.006]
        p.grid(
            [[radial(w + x, d, j * tau / n) for j in range(n)] for d, x in zip(radii, offsets)],
            wrap=True,
            uv=lambda i, j: (
                0.5 - radii[i] * sin(j * tau / n) / (2 * r),
                0.5 + radii[i] * cos(j * tau / n) / (2 * r),
            ),
        )
    else:
        turn(
            rim,
            [(w - 0.006, lip), (w, lip - 0.005), (w, lip - 0.009), (w - 0.01, lip - 0.015)],
            0xA2ABB1 if not wide else 0x7C8086,
            n,
        )
        disk = w - 0.063
        turn(
            rim,
            [
                (disk - 0.016, 0.201),
                (disk, 0.201),
                (disk, 0.107),
                (disk + 0.017, 0.085),
                (disk + 0.018, 0.005),
            ],
            0x737777,
            n,
            smooth=False,
        )
        if not small:
            for i in range(24):
                a = i * tau / 24
                for d in [0.147, 0.182]:
                    rim.polygon(
                        [
                            radial(disk + 0.001, d + u, a + v + d * 3)
                            for u, v in [(-0.005, -0.029), (0.005, -0.029), (0.005, 0.029), (-0.005, 0.029)]
                        ],
                        X,
                        0x242426,
                    )
        caliper = parts["Calliper"]
        # this brake stays bolted to the upright and never spins with the rim.
        pad = [
            (disk + 0.024, d, a)
            for d, a in [
                (0.157, -0.42),
                (0.19, -0.34),
                (0.209, -0.16),
                (0.209, 0.25),
                (0.188, 0.41),
                (0.153, 0.44),
                (0.138, 0.24),
                (0.14, -0.24),
            ]
        ]
        spoke(caliper, 1.57 if not axle else -1.57, pad, 0.081, 0xDA3523 if wide else 0x65676B)
        spokes = 5 if spec.name != "highland" else 6
        for i in range(spokes):
            a = i * tau / spokes
            for sign in (-1, 1):
                if spec.name == "highland":
                    section = [(0.06, 0.008), (lip - 0.007, 0.11), (lip - 0.008, 0.32), (0.06, 0.31)]
                elif wide:
                    section = [
                        (0.059, 0.018),
                        (0.116, 0.075),
                        (lip - 0.01, 0.299),
                        (lip - 0.01, 0.366),
                        (0.114, 0.228),
                        (0.055, 0.34),
                    ]
                else:
                    section = [
                        (0.06, 0.02),
                        (0.165, 0.045),
                        (lip - 0.012, 0.174),
                        (lip - 0.01, 0.275),
                        (0.06, 0.38),
                    ]
                points = [(w - 0.015 + 0.063 * d, d, sign * b) for d, b in section]
                spoke(rim, a, points, 0.026, 0x737981 if wide else 0xB9BEC5)
                if not small:
                    edge = [(x + 0.0015, d, b) for x, d, b in points]
                    face = [radial(x, d, a + b) for x, d, b in edge]
                    rim.polygon(face, X, 0x9A9DA3 if wide else 0xD0D6DF)
        nut = w - 0.003
        turn(rim, [(w - 0.028, 0.071), (nut, 0.061), (nut, 0.031)], 0x434850, 24)
        for angle in samples(0, tau, 5)[:-1]:
            x, y, z = radial(nut, 0.045, angle)
            rim.tube([(x, y, z), (x + 0.006, y, z)], 0.008, 0xBABCC2, 6, caps=True)
    size = 0.042 if formula else 0.033
    turn(
        rim,
        [(nut - 0.035, size), (nut, size), (nut + 0.006, size * 0.81)],
        0xBCC0C5 if formula else 0xB5BABF,
        12,
        smooth=False,
    )
    if formula:
        # a toothed steel socket with a dark channel around the spindle.
        socket = [
            (0.006, 0.0345, 0.0345, 0xCDD0D1),
            (0.006, 0.031, 0.017, 0x171920),
            (0.012, 0.012, 0.012, 0xA2A4A8),
            (0.013, 0.002, 0.002, 0x44464B),
        ]
        rim.grid(
            [
                [radial(nut + x, high if j % 2 else low, j * tau / 20) for j in range(20)]
                for x, high, low, _ in socket
            ],
            colour=lambda i, j: socket[i][3],
            wrap=True,
            smooth=False,
        )
    else:
        turn(rim, [(nut + 0.006, size * 0.82), (nut + 0.006, 0.002)], BLACK, 24)
    turn(rim, [(-w + 0.011, 0.199), (-w + 0.011, 0.005)], BLACK, 24)
