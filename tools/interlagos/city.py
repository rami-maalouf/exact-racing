# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2.2,<3", "opencv-python-headless>=4.11,<5", "pyproj>=3.7,<4", "rasterio>=1.4,<2", "requests>=2.32,<3", "scipy>=1.15,<2"]
# ///
"""Choose the houses of São Paulo that a driver at Interlagos can see, and write their plans for deck/circuits/blocks.js.

INTERLAGOS=<folder of survey.py> LAND=<folder> uv run tools/interlagos/city.py

The plans and the heights are measured (the map of the city). The kind of a house and the colour of its walls are a
choice by its size. Thirty thousand houses stand around the lap, but the bowl and its trees hide most of them."""

import gzip
import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import survey as lands  # noqa: E402

KEY = "interlagos"
PLANS = Path(os.environ["INTERLAGOS"])
OUT = lands.ROOT / "deck/survey/interlagos-city-land.bin"
STYLES = ["suburb", "tower", "plain", "office", "terrace", "garden", "glass", "bare"]
CELL, REACH, RAYS = 2.0, 2700, 2880  # metres, metres and directions of the look around
FAR_CELL, FAR_REACH = 25.0, 8000
EYE = 3.0  # the camera behind a car
CROWN = 0.7  # how much of its height a tree hides, because light comes through its top

frame = lands.FRAMES[KEY]
rows = np.array([float(n) for n in (lands.ROOT / f"deck/survey/{KEY}.js").read_text().split("[")[1].split("]")[0].strip().strip(",").split(",")]).reshape(-1, 5)
road = lands.centre(KEY)  # east and north
high = rows[:, 2] / 1000


def game(xy):
    return (np.asarray(xy) - [frame["east"], frame["north"]]) * [frame["scale"], -frame["scale"]]


def plans(name, least):
    out = []
    for house in json.loads((PLANS / (name + ".json")).read_text()):
        if house["height"] and house["height"] >= least:
            out.append((float(house["height"]), np.array(house["rings"][0], float)[:-1, :2]))
    return out


def area(ring):
    return abs(np.sum(ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1])) / 2


class Sheet:
    """heights over a square of the map."""

    def __init__(self, name):
        self.data, self.west, self.north, self.step = lands.grid(KEY, name)

    def at(self, xy):
        j = np.clip(np.round((xy[..., 0] - self.west) / self.step).astype(int), 0, self.data.shape[1] - 1)
        i = np.clip(np.round((self.north - xy[..., 1]) / self.step).astype(int), 0, self.data.shape[0] - 1)
        return self.data[i, j]


def seen(corners, tops, sheet, reach, step, shy):
    """how large the part of each corner is that somebody on the lap sees over the land, as the tangent of an angle."""
    turn = np.linspace(-np.pi, np.pi, RAYS, endpoint=False)
    far = np.arange(step, reach, step)
    out = np.zeros(len(corners))
    for k in range(0, len(road), 15):
        eye = road[k]
        spots = np.stack([eye[0] + np.outer(np.cos(turn), far), eye[1] + np.outer(np.sin(turn), far)], -1)
        level = high[k] + EYE
        # the drop of the earth is under a metre at three kilometres, and five at eight.
        rise = (sheet.at(spots) - far**2 / 1.47e7 - level) / far
        rise = np.maximum.accumulate(rise, 1)
        way = corners - eye
        away = np.hypot(*way.T)
        ray = np.round((np.arctan2(way[:, 1], way[:, 0]) + np.pi) / (2 * np.pi) * RAYS).astype(int) % RAYS
        cell = np.round(away / step).astype(int) - 1 - shy
        near = away < reach - step
        horizon = np.where(cell >= 0, rise[ray, np.clip(cell, 0, len(far) - 1)], -np.inf)
        over = (tops - away**2 / 1.47e7 - level) / np.maximum(away, 1) - horizon
        out = np.maximum(out, np.where(near, over, 0))
    return out


def simple(ring, fine):
    return cv2.approxPolyDP((ring - ring[0]).astype(np.float32)[:, None], fine, True)[:, 0] + ring[0]


def dress(tall, size, luck, away):
    """what kind of house it is. only its plan and its height are measured."""
    if tall > 18 and away > 300:
        return "tower"
    if tall > 18:
        return ("terrace", "plain", "terrace", "garden", "plain", "glass")[int(luck * 6)]
    if size > 700:
        return "office"
    if size < 45 or tall < 3:
        return "bare"
    return "suburb"


def main():
    ground, tops = Sheet("ground"), Sheet("tops")
    near, tall = plans("houses-near", 2.4), plans("houses-tall", 20)
    # the surface that hides things: the ground, most of each tree and all houses.
    surface = ground.data + CROWN * (tops.data - ground.data)
    foot = [float(ground.at(ring).min()) for _, ring in near]
    for (height, ring), base in zip(near, foot):
        spots = np.round((ring - [ground.west, ground.north]) * [1, -1] / ground.step).astype(np.int32)
        cv2.fillPoly(surface, [spots], base + height)
    ground.data, plain = surface, ground.data
    tree = cKDTree(road)
    count = [len(ring) for _, ring in near]
    first = np.r_[0, np.cumsum(count)]
    corners = np.concatenate([ring for _, ring in near])
    top = np.repeat([base + height for (height, _), base in zip(near, foot)], count)
    view = seen(corners, top, ground, REACH, CELL, 3)
    view = np.array([view[a:b].max() for a, b in zip(first, first[1:])])
    ground.data = plain
    out = []
    for n in np.flatnonzero(view > LEAST):
        height, ring = near[n]
        away = tree.query(ring)[0].min()
        if away < CLEAR or area(ring) < 12:
            continue
        out.append((n, foot[n], foot[n] + height, simple(ring, 0.5 if away < 300 else 1.2), away))
    print(len(near), "houses near the lap,", len(out), "of them in sight")
    # the towers of the city beyond, over the wide survey.
    wide, crowns = Sheet("wide-ground"), Sheet("wide-tops")
    box = [ground.west + 5, ground.north - 4100 + 5, ground.west + 4095, ground.north - 5]
    far = [(h, r) for h, r in tall if not (box[0] < r[:, 0].mean() < box[2] and box[1] < r[:, 1].mean() < box[3])]
    base = np.array([float(wide.at(ring).min()) for _, ring in far])
    middles = np.array([ring.mean(0) for _, ring in far])
    view = seen(middles, base + [h for h, _ in far], crowns, FAR_REACH, FAR_CELL, 1)
    kept = np.flatnonzero(view > LEAST)
    for n in kept:
        height, ring = far[n]
        out.append((100000 + n, base[n], base[n] + height, simple(ring, 2.5), 3000))
    print(len(far), "towers beyond,", len(kept), "of them in sight")
    table = []
    for n, low, up, ring, away in out:
        if len(ring) < 3:
            continue
        luck = n * 7919 % 101 / 101
        style = dress(up - low, area(ring), luck, away)
        spots = np.round(game(ring) * 10).astype(int).tolist()
        table.append([STYLES.index(style), int(n) * 31 % 97, int(away < 90), round(float(low) * 10), round(float(up) * 10), *sum(spots, [])])
    raw = json.dumps(table, separators=(",", ":")).encode()
    head = json.dumps({"styles": STYLES, "parts": {"houses": len(raw)}}, separators=(",", ":")).encode()
    OUT.write_bytes(gzip.compress(head + b"\n" + raw, 9, mtime=0))
    print(len(table), "houses with", sum((len(r) - 5) // 2 for r in table), "corners,", OUT.stat().st_size // 1024, "KB")


LEAST = 0.0004  # about half a pixel of a tall screen
CLEAR = 45  # metres from the road: what stands nearer belongs to the circuit, and its own file builds it

if __name__ == "__main__":
    main()
