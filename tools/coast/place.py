# where the real coasts stand around the circuit. game axes: x east, z south, y up, in metres.
import json, pathlib, subprocess
import numpy as np
from scipy import ndimage as nd
from geo import fetch

SEA = -2.8
SUN = np.array([-0.8565, 0.2756, 0.4364])  # bearing 243, 16 degrees high, as in deck/light.js
centre = np.array([261.0, 36.0])            # the middle of the circuit

def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

def road():
    """station, x, z, heading and bend of the middle of the road, every metre."""
    code = 'import { circuits } from "./tools/courses.js"; const t = circuits[0], rows = []; for (let s = 0; s < t.length; s++) { const p = t.at(s); rows.push([s, p.x, p.z, p.h, p.bend]); } console.log(JSON.stringify(rows));'
    root = pathlib.Path(__file__).resolve().parents[2]
    return np.array(json.loads(subprocess.run(["bun", "-e", code], cwd=root, check=True, capture_output=True, text=True).stdout))

class Piece:
    """a real coast. `at` is the place of the map that comes under the middle of the circuit, and `turn` is clockwise in degrees."""
    def __init__(self, name, at, turn, keep):
        self.name, self.at, self.turn, self.keep = name, np.array(at, float), np.radians(turn), keep
        self._coarse = None
    def source(self, x, z):
        e, n = x - centre[0], centre[1] - z
        c, s = np.cos(self.turn), np.sin(self.turn)
        return self.at[0] + e * c - n * s, self.at[1] + e * s + n * c
    def game(self, east, north):
        e, n = east - self.at[0], north - self.at[1]
        c, s = np.cos(self.turn), np.sin(self.turn)
        return centre[0] + e * c + n * s, centre[1] - (-e * s + n * c)
    def share(self, x, z):
        """how much of this piece stands at a place. both fade where they meet in the north-east, and near the circuit."""
        dx, dz = x - centre[0], z - centre[1]
        return self.keep(np.degrees(np.arctan2(dx, -dz))) * smooth(560, 900, np.hypot(dx, dz))
    def coarse(self, x, z, step=12, half=9000):
        if self._coarse is None:
            cx, cy = np.round(self.at / 100) * 100
            self._box = (cx - half, cy + half)
            self._coarse = fetch("coarse", cx - half, cy - half, cx + half, cy + half, step)
        px, py = self.source(x, z)
        c, r = (px - self._box[0]) / step - 0.5, (self._box[1] - py) / step - 0.5
        return nd.map_coordinates(self._coarse, [r, c], order=1, mode="constant", cval=-1.0)

# the golden cliff of cap canaille at cassis stands across the bay in the east.
cliff = Piece("cliff", (905700, 6236300), 27, lambda b: smooth(38, 62, b) * (1 - smooth(172, 182, np.abs(b))))
# the ridges between menton and monaco stand in the north and step down to the sea in the north-west.
ridges = Piece("ridges", (1062700, 6307700), 80, lambda b: (1 - smooth(30, 75, b)) * smooth(-100, -70, b))
pieces = [cliff, ridges]
# the old town of menton stands over the first corner, with its quay along the road.
town = Piece("town", (1063062, 6308201), 105, lambda b: 1.0)

def far(x, z):
    """the height of the far land, with the sea floor below it."""
    return np.maximum.reduce([np.where(p.coarse(x, z) > 0.4, p.coarse(x, z) * p.share(x, z), -9.0) for p in pieces]) + SEA
