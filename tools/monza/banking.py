# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "scipy>=1.14,<2", "rasterio>=1.4,<2", "requests", "pyproj>=3.7,<4", "pillow>=11,<13"]
# ///
"""Read the old oval of Monza out of the laser model and the picture of 2024.

    uv run tools/monza/banking.py

writes deck/circuits/monza/oval.js: for every ten metres of the old road its inner and its outer edge and the heights
across it. The way was read by eye from the picture. The laser gives the exact edge of the steep parts and every height.
tools/monza/survey.py loads the files first.
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
import rasterio
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d, map_coordinates, median_filter

ROOT = Path(os.environ.get("LAND") or Path(__file__).resolve().parents[2] / "artifacts/land") / "monza"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from survey import FRAMES  # noqa: E402

frame = FRAMES["monza"]
# metres of the game, along the middle of the old road. the outside of each bend is on its left.
ways = {
    "north": [(74, -640), (77, -665), (84, -725), (91.5, -770), (104, -825), (121, -870), (141, -912), (172, -955), (206, -995), (248, -1027), (300, -1052), (350, -1064),
              (410, -1069), (470, -1063), (530, -1045), (585, -1017), (630, -979), (662, -943), (690, -898), (712, -842), (728, -790), (733, -735), (731, -680), (727, -625), (719, -560), (711, -480), (703, -400)],
    "south": [(150, 690), (110, 645), (73, 602), (40, 560), (17, 520), (2, 480), (-13, 450), (-20, 420), (-25, 390), (-27, 350), (-29, 318), (-30, 305)],
}
WIDTH = 10.6
ACROSS = np.array([0, 0.25, 0.5, 0.75, 1.0])


def sample(name, x, z, band=1):
    with rasterio.open(ROOT / f"{name}.tif") as file:
        e, n = frame["east"] + x / frame["scale"], frame["north"] - z / frame["scale"]
        c, r = ~file.transform * (e, n)
        left, top = int(c.min()) - 3, int(r.min()) - 3
        window = rasterio.windows.Window(left, top, int(c.max()) - left + 5, int(r.max()) - top + 5)
        return map_coordinates(file.read(band, window=window, boundless=True).astype(float), [r - 0.5 - top, c - 0.5 - left], order=1)


def trace(points):
    points = np.array(points, float)
    along = np.r_[0, np.cumsum(np.hypot(*np.diff(points, axis=0).T))]
    curve = CubicSpline(along, points)
    s = np.linspace(0, along[-1], round(along[-1] / 5) + 1)
    p, t = curve(s), curve(s, 1)
    t /= np.hypot(*t.T)[:, None]
    # positive is the outside.
    out = np.c_[t[:, 1], -t[:, 0]]
    d = np.arange(-14, 14.01, 0.5)
    at = p[:, None] + out[:, None] * d[None, :, None]
    ground = sample("ground", at[..., 0], at[..., 1])
    low = np.min([np.roll(ground, k, 0) for k in (-1, 0, 1)], 0)
    # the top of the steep part, where the ground falls again behind the rail.
    near = np.abs(d) <= 9
    steep = low[:, near].max(1) - np.median(low[:, (d > -9) & (d < -5)], 1) > 1.5
    top = np.where(steep, d[near][low[:, near].argmax(1)], np.nan)
    known = np.isfinite(top)
    edge = np.interp(s, s[known], top[known]) if known.any() else np.full(len(s), WIDTH / 2)
    edge = np.where(known, median_filter(edge, 9), 0)
    # where the old road is flat, the reading of the picture stays.
    edge = np.where(known, edge, WIDTH / 2)
    edge = gaussian_filter1d(edge, 3)
    side = edge[:, None] - WIDTH * (1 - ACROSS[None])
    spots = p[:, None] + out[:, None] * side[..., None]
    height = sample("ground", spots[..., 0], spots[..., 1])
    return s, spots, median_filter(height, (5, 1)), steep


def main():
    text = (Path(__file__).resolve().parents[2] / "deck/survey/monza.js").read_text()
    numbers = [float(v) for v in text[text.index("[") + 1 : text.rindex("]")].replace("\n", "").split(",") if v.strip()]
    lap = np.array(numbers).reshape(-1, 5)
    road = np.c_[lap[:, 0], lap[:, 1]] / 1000
    parts = {}
    for name, points in ways.items():
        s, spots, height, steep = trace(points)
        # the laser model has no bridge over the lap: there the deck runs straight from one bank to the other.
        crossing = np.array([np.hypot(*(road - q).T).min() for q in spots[:, 2]]) < 13
        crossing &= s > 300
        if crossing.any():
            for k in range(height.shape[1]):
                height[crossing, k] = np.interp(s[crossing], s[~crossing], height[~crossing, k])
        height = gaussian_filter1d(height, 1.2, axis=0)
        parts[name] = np.c_[spots[:, 0], spots[:, -1], height][::2]
        print(name, len(parts[name]), "steep", round(float(steep.mean()), 2), "bridge at", s[crossing].round().tolist(), "highest side", round(float((height[:, -1] - height[:, 0]).max()), 1))
    rows = {k: [[round(float(v), 2) for v in row] for row in v] for k, v in parts.items()}
    body = ",\n".join(f"  {k}: [\n" + ",\n".join("    " + json.dumps(r) for r in v) + ",\n  ]" for k, v in rows.items())
    (Path(__file__).resolve().parents[2] / "deck/circuits/monza/oval.js").write_text(
        "// written by tools/monza/banking.py from the laser model of the ministry and the picture of agea, both cc by 4.0.\n"
        "// the old oval, every ten metres: x and z of its inner edge, x and z of its outer edge, and five heights from inside to outside.\n"
        f"export const oval = {{\n{body},\n}};\n"
    )


main()
