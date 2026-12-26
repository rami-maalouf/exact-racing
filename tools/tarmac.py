# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2.2,<3", "pillow", "scipy>=1.14,<2"]
# ///
"""Read the wear of the real tarmac from open aerial photographs.

New sections, joints, patches, the rubbered line and skid marks become one grey strip per circuit in deck/circuits.
Half grey is the usual tone of that lap. The lap is folded into rows of 1360 m with three texels per metre along the
road and four across. The road shader in deck/circuits/road.js reads it back. Costa Aurelia is not a real place, so its
cars wear the road where the shortest bends and the braking zones are.

uv run tools/tarmac.py <folder for the photographs> [spa spielberg silverstone ... aurelia]
"""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, maximum_filter, median_filter, uniform_filter1d

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parents[1]
ALONG, ACROSS, SPAN, WIDTH = 3, 4, 1360, 4096
SIDE = 16
D = (np.arange(2 * SIDE * ACROSS) + 0.5) / ACROSS - SIDE
# metres of the game to metres of the national grid, fitted to the painted edges of the road. shade lists the stations
# where a bridge or a tree hides the tarmac.
PLACES = {
    "spa": {
        "turn": -0.00013713618,
        "scale": 1.001560585,
        "move": (-263839.890764, 127260.991110),
        "shade": [(146, 156), (798, 804), (813, 829), (3897, 3914), (4420, 4442), (5772, 5794)],
    },
    "spielberg": {
        "turn": 0.00197404769,
        "scale": 0.680858929325,
        "move": (-1127245.709241, 4068031.513417),
        "shade": [],
    },
    # web mercator stretches this place a little more to the north than to the east. shade: gantries, bridges and the pit building.
    "suzuka": {
        "frame": ((1.217574, 0.000025, 15199409.138), (-0.000103, 1.223109, -4142839.137)),
        "shade": [(36, 46), (212, 252), (302, 326), (336, 374), (3380, 3390), (4407, 4417), (4521, 4531), (5334, 5352), (5752, 5772)],
        # the range that tarmac can have. in the deep shade of the pit building and of trees it is darker.
        "tone": (0.5, 1.7),
    },
    # the frame of tools/survey.py. tone is the range that tarmac can have: deep shade is darker, a kerb or paint is brighter.
    "interlagos": {
        "turn": 0,
        "scale": 1.0011925,
        "move": (-327059.822676, 7386395.354746),
        "shade": [(321, 333)],
        "tone": (0.45, 1.6),
    },
    # the frame of tools/survey.py. the picture has a hole at turn eleven.
    "austin": {
        "turn": 0,
        "scale": 1.0022332,
        "move": (-632190.600433, 3341805.442210),
        "shade": [(2560, 2660)],
    },
    # two weeks after the race of 2018, with leaves on the trees. the new tarmac of the hairpin has a tone of 0.38.
    "montreal": {
        "turn": 0,
        "scale": 0.9998431,
        "move": (-302977.710489, 5039228.460466),
        "shade": [],
        "tone": (0.3, 1.5),
    },
    # may of 2024, in the middle of the works: the black tarmac of that year already lies, and there is no rubber on it.
    "monza": {
        "turn": 0,
        "scale": 1.0000609,
        "move": (-521922.479320, 5051751.418897),
        "shade": [(254, 350), (3590, 3622)],
        "tone": (0.45, 1.6),
    },
    # the picture of the usda of november 2025. shade: the start gantry, the foot bridges and the ramps of the motorway.
    "miami": {
        "turn": 0,
        "scale": 1.0011682,
        "move": (-576892.300234, 2874808.976286),
        "shade": [
            (142, 154), (260, 276), (590, 606), (850, 866), (1150, 1166), (1442, 1458), (1730, 1746), (2282, 2298), (2570, 2586), (2997, 3013), (3362, 3378),
            (3498, 3538), (3626, 3668), (4574, 4590), (5280, 5296),
        ],
        "tone": (0.6, 1.5),
    },
}


def fetch(url):
    return urlopen(Request(url, headers={"User-Agent": "aerial-survey-client/1.0"}), timeout=120).read()


def wallonia(low, high):
    """spring 2026 at 0.2 m, without leaves on the trees."""
    size, step = 4000, 0.2
    tiles = [(x, y) for x in np.arange(low[0], high[0], size * step) for y in np.arange(low[1], high[1], size * step)]

    def tile(at):
        x, y = at
        box = f"{x},{-y - size * step},{x + size * step},{-y}"
        return fetch(
            "https://geoservices.wallonie.be/arcgis/rest/services/IMAGERIE/ORTHO_2026_PRINTEMPS/MapServer/export"
            f"?bbox={box}&bboxSR=31370&imageSR=31370&size={size},{size}&format=jpg&f=image"
        )

    return tiles, tile, size, step, low


def austria(low, high):
    """the open map of austria in web mercator tiles, about 0.2 m."""
    world, level = 20037508.342789244, 19
    side = 2 * world / 2**level
    a, b = (np.floor((v + world) / side).astype(int) for v in (low, high))
    tiles = [(x, y) for x in range(a[0], b[0] + 1) for y in range(a[1], b[1] + 1)]
    url = "https://mapsneu.wien.gv.at/basemap/bmaporthofoto30cm/normal/google3857"
    places = [(x * side - world, y * side - world) for x, y in tiles]
    return places, lambda at: fetch(f"{url}/{level}/{round((at[1] + world) / side)}/{round((at[0] + world) / side)}.jpeg"), 256, side / 256, a * side - world


def japan(low, high):
    """the open picture of the national survey in web mercator tiles, about 0.5 m."""
    world, level = 20037508.342789244, 18
    side = 2 * world / 2**level
    a, b = (np.floor((v + world) / side).astype(int) for v in (low, high))
    tiles = [(x, y) for x in range(a[0], b[0] + 1) for y in range(a[1], b[1] + 1)]
    url = "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto"
    places = [(x * side - world, y * side - world) for x, y in tiles]
    return places, lambda at: fetch(f"{url}/{level}/{round((at[0] + world) / side)}/{round((at[1] + world) / side)}.jpg"), 256, side / 256, a * side - world


def paulo(folder):
    """the picture of the city of são paulo of 2020 at 0.1 m, cc by-sa 4.0. tools/interlagos/survey.py keeps it."""
    sheet = np.load(folder / "air-2020.npy", mmap_mode="r")
    return np.moveaxis(sheet, 0, -1), np.array([326440, -7378480]), 0.1


def texas(low, high):
    """the picture of the state of january 2021 at 0.15 m, cc0."""
    size, step = 2000, 0.15
    tiles = [(x, y) for x in np.arange(low[0], high[0], size * step) for y in np.arange(low[1], high[1], size * step)]
    url = "https://imagery.geographic.texas.gov/server/rest/services/StratMap/StratMap21_NCCIR_CapArea_Brazos_Kerr/ImageServer/exportImage"

    def tile(at):
        x, y = at
        box = f"{x},{-y - size * step},{x + size * step},{-y}"
        return fetch(f"{url}?bbox={box}&bboxSR=26914&imageSR=26914&size={size},{size}&bandIds=0,1,2&format=png&f=image")

    return tiles, tile, size, step, low


def quebec(folder):
    """the picture of the province of june 2018 at 0.2 m, cc by 4.0. tools/montreal/survey.py keeps it as an array."""
    sheet = np.load(folder / "picture-2018.npy", mmap_mode="r")
    return np.moveaxis(sheet, 0, -1), np.array([302000, -5042100]), 0.2


def lombardy(folder):
    """the picture of agea of 2024 at 0.4 m, cc by 4.0. tools/monza/survey.py keeps it as an array."""
    sheet = np.load(folder / "picture-2024.npy", mmap_mode="r")
    at = json.loads((folder / "picture-2024.json").read_text())
    return np.moveaxis(sheet, 0, -1), np.array(at["corner"]), at["step"]


def florida(folder):
    """the picture of the usda of 17 november 2025 at 0.3 m, public domain. tools/miami/survey.py keeps it."""
    return np.asarray(Image.open(folder / "air-2025.tif"))[..., :3], np.array([575047.8, -2872600.2]), 0.3


def photograph(key, low, high, folder):
    if key == "miami":
        return florida(folder)
    if key == "interlagos":
        return paulo(folder)
    if key == "montreal":
        return quebec(folder)
    if key == "monza":
        return lombardy(folder)
    places, tile, size, step, corner = {"spa": wallonia, "spielberg": austria, "suzuka": japan, "austin": texas}[key](low, high)
    file = folder / f"{key}-aerial.png"
    if not file.exists():
        at = np.rint((np.array(places) - corner) / step).astype(int)
        sheet = Image.new("RGB", tuple((at.max(0) + size).tolist()))
        with ThreadPoolExecutor(4) as pool:
            for where, data in zip(at.tolist(), pool.map(tile, places)):
                sheet.paste(Image.open(BytesIO(data)), tuple(where))
        sheet.save(file, compress_level=1)
    return np.asarray(Image.open(file)), corner, step


def lines(light, d, half):
    """how far the painted edge lines of the photograph lie from those of the game."""
    calm = uniform_filter1d(light, 13, axis=0, mode="wrap")
    ridge = calm - 0.5 * (np.roll(calm, 2, 1) + np.roll(calm, -2, 1))
    found = []
    for side in (-1, 1):
        off = d[None] - side * (half[:, None] - 0.12)
        score = np.where(abs(off) < 0.9, ridge - 0.03 * abs(off), -1)
        best = off[np.arange(len(off)), score.argmax(1)]
        found.append(uniform_filter1d(median_filter(best, 121, mode="wrap"), 60, mode="wrap"))
    return found


def fill(tone, good):
    """close the holes with the tarmac around them, first from nearby and then from further along the road."""
    done = np.where(good, tone, 0.0)
    for reach in (1, 2, 4, 8, 16, 32):
        size = (reach * ALONG, max(0.8, reach * ACROSS / 5))
        weight = gaussian_filter(good.astype(float), size, mode=("wrap", "nearest"))
        near = gaussian_filter(np.where(good, tone, 0.0), size, mode=("wrap", "nearest")) / np.maximum(weight, 1e-6)
        hole = (done == 0) & (weight > 0.12)
        done[hole] = near[hole]
    return np.where(done == 0, 1.0, done)


def photographed(key, points, folder):
    """the tone of the road along the lap, on a grid of ALONG by ACROSS texels per metre, from the real circuit."""
    place = PLACES[key]
    n = len(points)
    # two metres from one station to the next, or a little more where the lap has an odd length.
    way = np.diff([[points[k % n][name] for name in "xyz"] for k in range(n + 1)], axis=0)
    lap = round(float(np.sqrt((way**2).sum(1)).sum()))
    s = np.arange(lap * ALONG) / ALONG
    i = np.arange(-2, n + 2)
    at = lambda name: np.interp(s, i * lap / n, [points[k % n][name] for k in i])
    h = np.interp(s, np.arange(n + 1) * lap / n, np.unwrap([points[k % n]["h"] for k in range(n + 1)]))
    half = at("half")
    if "frame" in place:
        real = lambda x, z: np.stack([a * x + b * z + c for a, b, c in place["frame"]], -1)
    else:
        cs, sn = np.cos(place["turn"]), np.sin(place["turn"])
        real = lambda x, z: np.stack(
            [
                (cs * (x - place["move"][0]) + sn * (z - place["move"][1])) / place["scale"],
                (-sn * (x - place["move"][0]) + cs * (z - place["move"][1])) / place["scale"],
            ],
            -1,
        )
    road = real(at("x"), at("z"))
    photo, corner, step = photograph(key, road.min(0) - 60, road.max(0) + 60, folder)

    def look(across):
        where = real(at("x")[:, None] + across * np.cos(h)[:, None], at("z")[:, None] + across * np.sin(h)[:, None])
        u, v = np.moveaxis((where - corner) / step - 0.5, -1, 0)
        colour = np.stack([map_coordinates(photo[..., c], [v, u], order=1) for c in range(3)], -1) / 255
        return np.where(colour <= 0.04045, colour / 12.92, ((colour + 0.055) / 1.055) ** 2.4) @ [0.2126, 0.7152, 0.0722]

    # stretch the photograph a little, so that its painted edges meet those of the game.
    left, right = lines(look(np.broadcast_to(D, (len(s), len(D)))), D, half)
    t = np.clip(0.5 + D[None] / (2 * half[:, None]), 0, 1)
    light = look(D + left[:, None] * (1 - t) + right[:, None] * t)

    # only the tarmac counts. leave out paint, cars and the shade of bridges and trees.
    inside = abs(D)[None] < half[:, None] - 0.6
    first, last = inside.argmax(1), len(D) - 1 - inside[:, ::-1].argmax(1)
    light = np.take_along_axis(light, np.clip(np.arange(len(D))[None], first[:, None], last[:, None]), 1)
    usual = median_filter(light, (14 * ALONG + 1, 4 * ACROSS + 1), mode="wrap")
    odd = (light > 1.2 * usual) | (light < 0.7 * usual)
    for a, b in place["shade"]:
        odd[(s > a) & (s < b)] = True
    dark, bright = np.median(light[inside]) * np.array(place.get("tone", (0, np.inf)))
    odd |= (light < dark) | (light > bright)
    good = ~maximum_filter(odd, (7, 5), mode=("wrap", "nearest"))
    print(f"{good[inside].mean():.0%} of the road at {key} is visible")
    return fill(light / np.median(light[good & inside]), good)


def driven(points):
    """the tone of a road that only exists in the game. rubber lies where the tyres work, and dust everywhere else."""
    n, step = len(points), 2
    bend, path = (np.array([p[name] for p in points]) for name in ("bend", "line"))
    curve = abs(bend + (np.roll(path, 1) - 2 * path + np.roll(path, -1)) / step**2)
    speed = np.minimum(74, np.sqrt(16 / np.maximum(gaussian_filter(curve, 2, mode="wrap"), 1e-5)))
    for _ in range(2):
        for i in range(2 * n, 0, -1):
            speed[(i - 1) % n] = min(speed[(i - 1) % n], np.sqrt(speed[i % n] ** 2 + 2 * step * 13))
        for i in range(2 * n):
            speed[(i + 1) % n] = min(speed[(i + 1) % n], np.sqrt(speed[i % n] ** 2 + 2 * step * 5))
    push = np.gradient(speed**2) / (2 * step)
    work = np.hypot(np.maximum(-push / 13, push / 9), curve * speed**2 / 16)
    s = np.arange(n * step * ALONG) / ALONG
    along = lambda v: np.interp(s, np.arange(n + 1) * step, np.r_[v, v[0]])
    off = abs(D[None] - along(path)[:, None])

    dice = np.random.default_rng(7)
    noise = lambda size: (lambda v: v / v.std())(gaussian_filter(dice.normal(size=off.shape), size, mode=("wrap", "nearest")))
    rubber = np.exp(-((off / 2.3) ** 2)) * along(gaussian_filter(work, 6, mode="wrap"))[:, None] * (1 + 0.25 * noise((60, 0.7)))
    dust = 1 + 0.04 * noise((40, 3)) + 0.03 * noise((9, 1)) + 0.08 * np.clip(off / 5 - 0.6, 0, 1)
    # single cars that locked a wheel before a bend.
    marks = np.zeros_like(off)
    for start in dice.choice(np.flatnonzero(-push > 6), 60):
        length, aside = dice.uniform(14, 46), dice.normal(0, 1.1)
        near = ((s - start * step) % s[-1] < length)[:, None]
        for wheel in (-0.8, 0.8):
            marks += near * np.exp(-(((D[None] - along(path)[:, None] - aside - wheel) / 0.17) ** 2)) * dice.uniform(0.05, 0.22)
    # patches of a later year, laid by hand between two straight cuts.
    for start in dice.uniform(0, s[-1], 14):
        a, b = np.sort(dice.uniform(-7, 7, 2))
        dust[((s - start) % s[-1] < dice.uniform(3, 26))[:, None] & (D > a) & (D < b)] *= dice.uniform(0.76, 0.92)
    return dust * (1 - 0.26 * np.clip(rubber, 0, 1)) * np.exp(-marks)


def save(key, tone):
    grey = np.clip(tone * 128, 0, 255).astype(np.uint8)
    rows = int(np.ceil(len(grey) / ALONG / SPAN))
    sheet = [grey[np.arange(k * SPAN * ALONG - 8, k * SPAN * ALONG - 8 + WIDTH) % len(grey)].T for k in range(rows)]
    file = ROOT / f"deck/circuits/{key}-road.webp"
    Image.fromarray(np.vstack(sheet)).save(file, quality=82, method=6)
    print(f"{file.relative_to(ROOT)} {WIDTH} x {rows * len(D)}, {file.stat().st_size // 1000} kB")


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    survey = json.loads(subprocess.check_output(["bun", "tools/track.mjs", "--survey"], cwd=ROOT))
    wanted = sys.argv[2:] or [
        # a circuit with a tool of its own, as tools/monaco/tarmac.py, is not made here.
        *(k for k in (track["key"] for track in survey) if not (ROOT / f"tools/{k}/tarmac.py").exists()),
        "aurelia",
    ]
    for track in survey:
        if track["key"] not in wanted:
            continue
        if track["key"] in PLACES:
            save(track["key"], photographed(track["key"], track["points"], folder))
            continue
        # no open photograph shows the road of today: silverstone got a new surface after the laser survey of 2019.
        code = f"""import {{ lines }} from "./deck/survey/apex/{track["key"]}.js";
          const paths = Object.values(lines).filter(Array.isArray);
          await Bun.write(Bun.stdout, JSON.stringify(paths[0].map((_, i) => paths.reduce((sum, p) => sum + p[i], 0) / paths.length)))"""
        line = json.loads(subprocess.check_output(["bun", "-e", code], cwd=ROOT))
        save(track["key"], driven([{**p, "line": v} for p, v in zip(track["points"], line)]))
    code = """import { circuits } from "./tools/courses.js"; import { driven } from "./deck/circuits/road.js";
      const [track] = circuits; await Bun.write(Bun.stdout, JSON.stringify(track.points.map((p, i) => ({ ...p, line: driven(track, i) }))))"""
    if "aurelia" in wanted:
        save("aurelia", driven(json.loads(subprocess.check_output(["bun", "-e", code], cwd=ROOT))))
