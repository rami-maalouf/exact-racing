# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pyproj>=3.7,<4", "rasterio>=1.4,<2"]
# ///
"""Print how far the walls of Miami stand from the middle of the road, for deck/survey/miami-course.js.

Run uv run tools/miami/road.py first. READ holds what I read by eye: from the laser of February 2024 where the walls
of the race already stood, else from the radar picture of the race weekend of 2023 (these carry a true). A reading
snaps to the laser where a wall stands within a metre of it. FIELDS are the open fields outside of the tight corners."""

from textwrap import wrap

import numpy as np
from road import CACHE, cloud, normals, unroll

# metres of the lap on the traced line, metres from the middle.
READ = {
    -1: [
        (0, 10.3), (380, 10), (440, 30), (460, 20), (480, 14.5), (490, 13), (505, 11.5), (515, 13), (530, 9.5), (540, 8.3),
        (580, 7.9), (596, 8.5), (604, 11), (616, 15), (628, 20), (640, 29), (650, 26, 1), (680, 19), (700, 13), (720, 9.5), (740, 8),
        (845, 7.4), (860, 8.4, 1), (1130, 8.4, 1), (1286, 8.4, 1), (1448, 12.5), (1460, 9.5), (1475, 8), (1610, 7.7), (1640, 11),
        (1668, 13.8), (1690, 12.5), (1705, 9), (1715, 11), (1735, 8.5), (1745, 7.7), (1800, 7.7), (1830, 8.6, 1), (2100, 8.6, 1),
        (2290, 8.3, 1), (2330, 7.2), (2383, 7.2), (2400, 7.5), (2720, 7.5), (2750, 8.2, 1), (2910, 8.2, 1), (2920, 13.5, 1),
        (2960, 12.5, 1), (3000, 11, 1), (3040, 10, 1), (3095, 10, 1), (3120, 14, 1), (3140, 15.5, 1), (3165, 17, 1), (3180, 16, 1),
        (3200, 14), (3215, 8.8), (3230, 7.8), (3310, 7.8), (3360, 7.2), (3420, 6.7), (3448, 7, 1), (3465, 6.5, 1), (3475, 7.5),
        (3490, 9.5), (3500, 8.5), (3530, 8.5), (3560, 7.8), (3575, 7), (3590, 6.3), (3620, 7), (3640, 7, 1), (3660, 6.6), (4000, 6.6),
        (4026, 7), (4033, 12.4), (4050, 12), (4075, 10), (4090, 8.4), (4105, 7.6), (4285, 7.5), (4292, 13.5), (4310, 10), (4325, 8.2),
        (4345, 7.7), (4540, 7.6), (4680, 7), (4760, 7), (4870, 8), (4905, 9.5), (4932, 11.5), (4945, 8), (4960, 8.2), (5005, 9),
        (5020, 11.5), (5040, 13.8), (5060, 14.7), (5080, 13.8), (5100, 11.5), (5120, 9.8), (5155, 10.5), (5165, 15.5, 1),
        (5180, 12.8, 1), (5200, 11.7, 1), (5325, 11.2, 1), (5350, 9), (5368, 9.2), (5376, 11), (5398, 10.4),
    ],
    1: [
        (0, 9.5), (235, 9.5), (260, 9.5, 1), (372, 9.8, 1), (380, 15, 1), (388, 21, 1), (400, 23.5, 1), (425, 23, 1), (440, 17, 1),
        (450, 15), (460, 12.5), (470, 9.5), (480, 7.8), (490, 7.4), (500, 8), (510, 12), (518, 18), (530, 23), (540, 20), (560, 15.5),
        (580, 12), (600, 10), (620, 8.8), (640, 8.1), (672, 8, 1), (690, 9), (705, 7.7), (760, 7), (840, 7.2), (860, 8, 1), (1130, 8.6, 1),
        (1144, 20, 1), (1160, 28, 1), (1200, 29, 1), (1240, 32, 1), (1280, 31, 1), (1310, 24), (1330, 18), (1345, 13), (1358, 9.5),
        (1372, 7.6), (1415, 7), (1430, 7.7), (1440, 9.5), (1450, 13), (1465, 20), (1672, 30), (1680, 23), (1690, 15), (1700, 11.5),
        (1730, 9.6), (1760, 8), (1800, 7.2), (1840, 7.2), (1880, 7.6, 1), (2290, 7.8, 1), (2325, 12, 1), (2360, 12.5), (2385, 10),
        (2395, 9), (2440, 7.3), (2720, 7), (2748, 7), (2830, 8.6, 1), (2850, 12, 1), (2950, 13, 1), (3055, 14, 1), (3224, 17.5),
        (3240, 13), (3250, 9.5), (3262, 7.7), (3300, 7.2), (3320, 8), (3360, 7), (3400, 6.5), (3432, 6.3), (3465, 9), (3475, 12),
        (3485, 17), (3492, 19, 1), (3500, 16, 1), (3512, 13, 1), (3528, 11), (3536, 8), (3550, 6.6), (3572, 6), (3585, 10, 1),
        (3595, 11, 1), (3605, 9), (3615, 7), (3630, 6, 1), (3650, 5.2), (4060, 5.2), (4085, 6.5), (4110, 7), (4460, 7), (4640, 7), (4690, 7.6),
        (4740, 6.9), (4880, 6.6), (4892, 8.5), (4938, 9), (4948, 7.8), (5000, 8.7), (5040, 10.3), (5058, 13), (5065, 20, 1),
        (5100, 21.5, 1), (5130, 26, 1), (5160, 28.5, 1), (5200, 33, 1), (5250, 36, 1), (5288, 36, 1), (5298, 12, 1), (5312, 10.5, 1),
        (5345, 9.4),
    ],
}  # fmt: skip
# the far walls of the open fields as seen from above, with the part of the lap that looks at them.
FIELDS = [
    (-1, 382, 440, [(576475, 2871317), (576576, 2871250), (576621, 2871224), (576625, 2871221), (576612, 2871203), (576598, 2871195),
                    (576562, 2871188), (576520, 2871178), (576506, 2871161)]),
    (-1, 1288, 1440, [(575940, 2871095), (575856, 2871102), (575794, 2871092), (575746, 2871163), (575738, 2871178)]),
    (1, 1466, 1670, [(575759, 2871189), (575728, 2871202), (575692, 2871217), (575597, 2871196), (575588, 2871200), (575573, 2871160),
                     (575566, 2871162), (575564, 2871123), (575571, 2871084), (575585, 2871055), (575600, 2871028), (575685, 2871035)]),
    (1, 3060, 3222, [(576960, 2871117), (577081, 2871190), (577104, 2871216), (577086, 2871241), (577075, 2871236), (577055, 2871221),
                     (577035, 2871217), (577010, 2871226), (576984, 2871243), (576975, 2871250)]),
    (1, 4893, 4928, [(575830, 2871546), (575745, 2871547), (575700, 2871544), (575701, 2871536), (575746, 2871528), (575772, 2871515), (575800, 2871490)]),
]  # fmt: skip
FAR = 60  # nobody runs farther than this, and the outside of a bend has room for it.


def ray(origin, way, wall):
    """how far a ray goes until it meets the wall."""
    a, b = np.array(wall[:-1], float) - origin, np.array(wall[1:], float) - origin
    side = np.array([-way[1], way[0]])
    u, v = a @ side, b @ side
    with np.errstate(divide="ignore", invalid="ignore"):
        t = u / (u - v)
        reach = np.where((t >= 0) & (t <= 1), a @ way + t * ((b - a) @ way), np.inf)
    return min(reach[reach > 4], default=np.inf)


def thin(table, error=0.25):
    """the fewest points that keep the shape."""
    keep, stack = {0, len(table) - 1}, [(0, len(table) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        s, d = table[a : b + 1].T
        off = abs(d - np.interp(s, s[[0, -1]], d[[0, -1]]))
        # a field far away needs less.
        k = int(np.argmax(off / (1 + np.maximum(d - 10, 0) * 0.15)))
        if off[k] > error * (1 + max(d[k] - 10, 0) * 0.15):
            keep.add(a + k)
            stack += [(a, a + k), (a + k, b)]
    return table[sorted(keep)]


if __name__ == "__main__":
    with np.load(CACHE / "road.npz") as file:
        line, along, scale = file["line"], file["along"], float(file["scale"])
    _, s, d = unroll(line, cloud()[2][:, :2], 45)
    right = normals(line)
    for side, name in ((-1, "left"), (1, "right")):
        at, away = [], []
        for station, distance, *radar in READ[side]:
            near = (abs(s - station) < 1.5) & (abs(side * d - distance) < 1)
            if not radar and near.sum() >= 4:
                distance = float(np.median(side * d[near]))
            at.append(station), away.append(distance)
        table = np.stack([np.arange(len(line)), np.interp(np.arange(len(line)), at, away, period=len(line))], 1)
        for where, a, b, wall in FIELDS:
            if where == side:
                table[a : b + 1, 1] = [min(ray(line[i], side * right[i], wall), FAR) for i in range(a, b + 1)]
        # behind the middle of a bend the lines across the road cross each other. a wall there stands before the middle.
        bend = side * ((np.roll(line, -4, 0) - 2 * line + np.roll(line, 4, 0)) * right).sum(1) / 16
        tight = np.max([np.roll(bend, k) for k in range(-16, 17)], 0)
        table[:, 1] = np.minimum(table[:, 1], 0.8 / np.maximum(tight, 1e-4))
        table = thin(np.vstack([table, [len(line), table[0, 1]]]))
        table[:, 0] = np.interp(table[:, 0], np.arange(len(along)), along) * scale
        # a wall is written once for each metre, and the last row closes the lap.
        rows = {round(a): f"{b:.1f}".removesuffix(".0") for a, b in table}
        lines = wrap(" ".join(f"[{a},_{b}]," for a, b in rows.items()), 112)
        print(f"  {name}: {{\n    walls: [\n      " + "\n      ".join(lines).replace("_", " ") + "\n    ],")
