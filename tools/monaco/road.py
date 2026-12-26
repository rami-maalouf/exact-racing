# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "pillow", "pyproj"]
# ///
"""Measure the streets of the Circuit de Monaco. Run COAST_DATA=<folder> uv run tools/monaco/road.py.

The route is the open outline of f1-circuits. Both barriers were read by eye on the air photograph of ign france, or
estimated where it does not show them, see SEEN and GUESSED, and the heights are its laser survey. No survey from the air
sees the road in the tunnel. Its middle there is the axis of bd topo, right to 2.5 m, and its height is an estimate: a
smooth curve that leaves both portals with their measured height and slope.

Writes deck/survey/monaco.js and keeps the plan in lambert 93 beside the data for the other tools."""

import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d as gauss, map_coordinates, median_filter
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools/coast"))
import geo  # noqa: E402

DATA = Path(os.environ["COAST_DATA"])
LENGTH, STATIONS = 3337, 1669
BOX = (1055700, 6302200, 1057100, 6303900)  # west, south, east, north
OUTLINE = "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/mc-1929.geojson"
ROOM = 0.6  # from the edge of the road to the face of the barrier
# the fia papers say where the sectors end, and how far before turn 5 and turn 13 that is. so the line lies here.
TURN5, TURN13 = 1051 + 60, 2470 + 70

# metres along the outline, then the left and the right barrier from it, read by eye on the air photograph where the
# edge of the street is plain. where trees or a roof hide it, or the race leaves the street, GUESSED has an estimate
# from published widths of 9 to 10 m.
SEEN = [
    (60, -6.4, 4.2), (80, -6.0, 4.2), (100, -5.5, 4.2), (120, -5.2, 4.3), (200, -5.0, 4.3), (225, -4.8, 4.2),
    (250, -3.8, 4.0), (270, -3.8, 4.0), (300, -3.6, 4.0), (330, -4.0, 4.3), (345, -4.8, 4.6), (360, -5.0, 5.0),
    (380, -5.0, 5.1), (400, -5.5, 5.0), (420, -5.9, 4.9), (440, -6.0, 4.7), (460, -5.6, 4.0), (470, -5.0, 3.9),
    (540, -5, 5.1), (560, -4.4, 5.3), (580, -4.4, 4.9), (600, -4.7, 5.4), (620, -5.4, 5.6), (992, -4.8, 5.4),
    (1010, -5.0, 5.4), (1030, -5.8, 5.2), (1045, -6.0, 3.9), (1115, -5.5, 3.9), (1130, -5.5, 4.6),
    (1150, -5.5, 4.5), (1160, -5.4, 3.5), (1190, -5.2, 3.5), (1400, -4.4, 4.8), (1440, -4.0, 4.8),
    (1470, -3.8, 5.5), (1485, -3.2, 6.2), (1500, -3.0, 6.8), (1550, -3.2, 7.0), (1600, -3.2, 6.5),
    (1625, -3.3, 6.0), (1700, -3.5, 5.5), (1770, -3.5, 5.5), (1850, -1.2, 8.0), (1920, -1.0, 8.0),
    (1960, -0.6, 8.0), (2020, -2.8, 6.9), (2040, -2.3, 6.9), (2070, -2.6, 6.9), (2170, -4.0, 6.8),
    (2240, -3.8, 7.0), (2400, -4.1, 6.8), (2575, -4.0, 6.8), (2670, -3.6, 5.4), (2700, -4.7, 5.0),
    (2750, -5.4, 4.5), (2800, -5.5, 4.2), (2850, -5.4, 4.4), (2900, -4.6, 4.3), (2950, -5.4, 4.5),
    (3000, -5.7, 4.3), (3030, -5.5, 4.1), (3060, -5.6, 4.8), (3110, -4.8, 4.6), (3130, -4.7, 4.2),
    (3170, -4.4, 4.1), (3190, -4.4, 4.7), (3260, -4.2, 5.3),
]
GUESSED = [
    (0, -5, 5.5), (20, -5.5, 6), (40, -6.1, 5), (150, -5.0, 4.3), (490, -5, 4.5), (520, -5, 4.7),
    (640, -5.25, 5.25), (970, -5.25, 5.25), (1200, -4.7, 4.7), (1245, -4.7, 4.7), (1262, -3.9, 4.7),
    (1270, -4.4, 4.8), (1635, -4.7, 4.7), (1690, -4.7, 4.7), (1785, -4.6, 4.6), (1840, -4.6, 4.6),
    (1990, -1.5, 7.6), (2085, -4.5, 6), (2100, -4.5, 5.5), (2117, -5, 4.6), (2130, -5, 5), (2150, -4.6, 5.5),
    (2600, -5.0, 6.5), (2625, -5.5, 6), (2650, -4.8, 5.2), (3080, -5.4, 4.7), (3230, -4.5, 5.0), (3300, -4.3, 5.5),
]
EDGES = sorted(SEEN + GUESSED)
TUNNEL = (622, 988)  # where a roof hides the road


def even(line, step=1.0):
    ring = np.vstack([line, line[:1]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))]
    u = np.arange(round(s[-1] / step)) * s[-1] / round(s[-1] / step)
    return np.stack([np.interp(u, s, ring[:, k]) for k in range(ring.shape[1])], -1)


def right(line, reach=2):
    ahead = np.roll(line, -reach, 0) - np.roll(line, reach, 0)
    ahead /= np.linalg.norm(ahead, axis=1)[:, None]
    return np.c_[ahead[:, 1], -ahead[:, 0]]


def bend(line):
    # as tools/courses.js works it out, positive to the right.
    side = right(line)
    h = np.arctan2(side[:, 1], side[:, 0])
    turn = np.roll(h, 2) - np.roll(h, -2)
    return np.arctan2(np.sin(turn), np.cos(turn)) / 8


def outline():
    file = DATA / "outline.json"
    if not file.exists():
        file.write_bytes(urllib.request.urlopen(OUTLINE, timeout=60).read())
    lambert = Transformer.from_crs(4326, 2154, always_xy=True)
    line = np.array([lambert.transform(*c) for c in json.loads(file.read_bytes())["features"][0]["geometry"]["coordinates"]])
    if np.allclose(line[0], line[-1]):
        line = line[:-1]
    return gauss(even(line), 3, axis=0, mode="wrap")


def through(route):
    """the route on the axis of the map where a roof hides the road. each point keeps its number, because the readings use it."""
    file = DATA / "roads.json"
    if not file.exists():
        west, south, east, north = BOX
        query = urllib.parse.urlencode({"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": "BDTOPO_V3:troncon_de_route", "SRSNAME": "EPSG:2154", "BBOX": f"{west},{south},{east},{north},EPSG:2154", "OUTPUTFORMAT": "application/json", "COUNT": 5000})
        request = urllib.request.Request("https://data.geopf.fr/wfs/ows?" + query, headers={"User-Agent": "terrain-fetch/1.0"})
        file.write_bytes(urllib.request.urlopen(request, timeout=60).read())
    buried = [np.array(f["geometry"]["coordinates"])[:, :2] for f in json.loads(file.read_bytes())["features"] if f["properties"]["position_par_rapport_au_sol"] == "-1"]
    axis = np.concatenate([np.stack([np.interp(np.arange(0, 1, 0.02), [0, 1], [a[k], b[k]]) for k in (0, 1)], -1) for line in buried for a, b in zip(line, line[1:])])
    side, where, shift = right(route, 3), [], []
    for i in range(TUNNEL[0] + 12, TUNNEL[1] - 12):
        away = axis - route[i]
        out = away @ side[i]
        level = np.abs(away @ [-side[i][1], side[i][0]]) < 1.2
        if (level & (np.abs(out) < 14)).any():
            where.append(i)
            shift.append(min(out[level], key=abs))
    print(f"the map moves the tunnel by {min(shift):.1f} to {max(shift):.1f} m, at {len(where)} of {TUNNEL[1] - TUNNEL[0]} points")
    move = np.interp(np.arange(len(route)), [TUNNEL[0], *where, TUNNEL[1]], [0, *shift, 0])
    return route + gauss(move, 6)[:, None] * side


def trace(route):
    """the middle between the barriers every two metres, and half of the width of the road there."""
    left, across = (gauss(np.interp(np.arange(len(route)), *np.array(EDGES, float).T[[0, k]], period=len(route)), 3, mode="wrap") for k in (1, 2))
    # where a guess is narrower than any street of the lap, the road keeps the width of the narrowest one.
    half = np.maximum((across - left) / 2 - ROOM, 4.1)
    line = even(np.c_[route + ((left + across) / 2)[:, None] * right(route, 3), half], 2)
    line, half = gauss(line[:, :2], 1.5, axis=0, mode="wrap"), line[:, 2]
    # no car could follow a middle with a radius under ten metres. the hairpin is a half circle, which only gets
    # tighter when it is smoothed, so it stays out of this.
    for _ in range(60):
        sharp = np.abs(bend(line)) > 0.097
        if not sharp.any():
            break
        ease = np.clip(2 * gauss(sharp.astype(float), 2, mode="wrap"), 0, 1)[:, None]
        line = line + ease * (gauss(line, 1.5, axis=0, mode="wrap") - line)
    return line, half


def level(line, hidden):
    """the height of the middle and the fall to the right."""
    west, _, _, north = BOX
    ground = geo.fetch("ground", *BOX, 0.5)
    o = np.array([-3.5, -2, 0, 2, 3.5])
    p = line[:, None] + o[None, :, None] * right(line)[:, None]
    rows = map_coordinates(ground, [(north - p[..., 1]) / 0.5 - 0.5, (p[..., 0] - west) / 0.5 - 0.5], order=1)
    fall = np.array([np.polyfit(o, row, 1)[0] for row in rows])
    middle = np.median(rows - fall[:, None] * o, 1)
    # a bridge above or a wall beside the road shows as a step.
    sound = ~hidden & (np.abs(middle - median_filter(middle, 21, mode="wrap")) < 0.35) & (np.ptp(rows - fall[:, None] * o, 1) < 0.5) & (np.abs(fall) < 0.1)
    sound = gauss((~sound).astype(float), 1.5, mode="wrap") < 0.25
    where, count = np.arange(len(line)), len(line)
    fall = gauss(np.interp(where, where[sound], fall[sound], period=count), 5, mode="wrap")
    # the slope at the edge of a gap comes from 20 m of road, not from its last two points.
    calm = gauss(np.interp(where, where[sound], middle[sound], period=count), 3, mode="wrap")
    knots = [k for k in where[sound] if sound[(k + 1) % count] and sound[k - 1]]
    slope = (np.roll(calm, -5) - np.roll(calm, 5)) / 10
    height = calm.copy()
    for a, b in zip(knots, [*knots[1:], knots[0] + count]):
        if b - a < 3:
            continue
        a, b = a - 5, b + 5  # clear of what the smoothing took from inside the gap
        t = np.arange(b - a + 1) / (b - a)
        ends = calm[a % count], slope[(a - 5) % count] * (b - a), calm[b % count], slope[(b + 5) % count] * (b - a)
        height[np.arange(a, b + 1) % count] = (2 * t**3 - 3 * t**2 + 1) * ends[0] + (t**3 - 2 * t**2 + t) * ends[1] + (3 * t**2 - 2 * t**3) * ends[2] + (t**3 - t**2) * ends[3]
    print(f"laser at {sound.mean():.0%} of the lap")
    return gauss(height, 3, mode="wrap"), fall


def main():
    route = through(outline())
    line, half = trace(route)
    along = cKDTree(route).query(line)[1]
    y, fall = level(line, (along > TUNNEL[0]) & (along < TUNNEL[1]))
    # equal steps along the road in space, with the length that the fia gives.
    course = CubicSpline(np.arange(len(line) + 1), np.vstack([np.c_[line, y], [*line[0], y[0]]]), bc_type="periodic")
    at, scale = np.linspace(0, len(line), STATIONS + 1), 1.0
    for _ in range(40):
        gone = np.r_[0, np.cumsum(np.linalg.norm(np.diff(course(at), axis=0) * [scale, scale, 1], axis=1))]
        scale *= LENGTH / gone[-1]
        at = np.interp(np.linspace(0, gone[-1], STATIONS + 1), gone, at)
    at = at[:-1]
    k = np.rint(at).astype(int) % len(line)
    rows = np.c_[course(at), half[k], fall[k], along[k]]
    curve = bend(rows[:, :2])
    peak = lambda a, b, way: max((i for i in range(STATIONS) if a < rows[i, 5] < b), key=lambda i: way * curve[i])
    turn5, turn13 = peak(180, 270, 1), peak(1635, 1675, -1)
    step = LENGTH / STATIONS
    print(f"{LENGTH / scale:.1f} m measured, scale {scale:.5f}. turn 5 to turn 13: {(turn13 - turn5) % STATIONS * step:.0f} m, the papers say {TURN13 - TURN5}")
    first = round(((turn5 - TURN5 / step) + (turn13 - TURN13 / step)) / 2 + STATIONS / 2 * (turn13 < turn5)) % STATIONS
    rows = np.roll(rows, -first, 0)
    np.savez(DATA / "road.npz", rows=rows, scale=scale)
    lines = [f"{round((x - rows[0, 0]) * scale * 1000)}, {round((rows[0, 1] - n) * scale * 1000)}, {round(h * 1000)}, {round(w * 100)}, {round(b * 10000)}," for x, n, h, w, b, _ in rows]
    text = "// east, south and height in millimetres, half width in centimetres and the fall to the right in parts per ten\n// thousand, every two metres. generated by tools/monaco/road.py.\nexport const stations = [\n  " + "\n  ".join(lines) + "\n];\n"
    (ROOT / "deck/survey/monaco.js").write_text(text)


main()
