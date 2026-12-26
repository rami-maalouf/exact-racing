# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "opencv-python-headless"]
# ///
# the sky of each circuit, from a photograph with the full range of light.
# the sun comes out of the picture, because the game draws it as a light: sky,
# shade, reflections and haze then agree to the degree.
#   SKIES=<folder for the photographs> uv run tools/sky.py [spa spielberg ...]
# writes deck/sky/<circuit>.webp, what the eye sees, deck/sky/<circuit>.bin, the soft light, and its line in deck/sky.js.
# without a name it makes all.
import json, os, pathlib, re, sys, urllib.request
import cv2
import numpy as np
from scipy.optimize import nnls

deck = pathlib.Path(__file__).resolve().parent.parent / "deck"
photographs = pathlib.Path(os.environ["SKIES"])

# flip: mirror the photograph. halo: how much of the glow close to the sun
# comes back. white: the colour of a cloud in the sun becomes neutral. blue: what the blue
# of the sky gets for each unit of it, so that clouds keep their colour.
# bright: one is a white surface that faces the sun. a cloud hides the sun of farm_field, so there the brightest clouds
# set the scale. air: how much brighter
# the lowest sky is than the part above it. fill: the light of the whole sky
# on flat ground, which photographs show as dark blue in the shade. ground: the light that comes up from the land.
skies = {
    "spa": dict(photo="sunflowers", white=(0.97, 0.95, 1.05), blue=(-0.12, 0.0, 0.6), bright=1.2, air=(1.25, 1.35, 1.5), fill=(0.215, 0.27, 0.385), ground=(0.09, 0.1, 0.06)),
    "spielberg": dict(photo="kloofendal_48d_partly_cloudy", white=(1.0, 1.02, 0.98), blue=(-0.05, 0.13, 0.45), bright=1.5, air=(1.3, 1.35, 1.4), fill=(0.22, 0.275, 0.38), ground=(0.13, 0.15, 0.08)),
    "aurelia": dict(photo="wasteland_clouds", flip=True, halo=0.6, white=(1.0, 0.92, 0.95), blue=(-0.05, -0.1, 0.4), bright=0.024, air=(1.15, 1.15, 1.2), fill=(0.2, 0.24, 0.32), ground=(0.07, 0.07, 0.07)),
    # no photograph shows this place without its brands, so the night is made: the dark above, the glow of the city that
    # the low air catches, more of it where the strip lies, and the brightest stars. what shines but is not sky, the rows
    # of lamps and the signs, only shows in the mirror of the cars: height in degrees, width, brightness and colour.
    "vegas": dict(
        above=(0.0012, 0.0022, 0.0065), glow=(0.058, 0.04, 0.036), city=(195, 0.5), fill=(0.245, 0.247, 0.262), ground=(0.12, 0.118, 0.115),
        lamps=[(52, 5, 5.0, (1, 1.02, 1.05), 10), (14, 6, 0.8, (1, 0.72, 0.42), 7), (8, 5, 0.7, (0.95, 0.3, 0.75), 5), (10, 5, 0.6, (0.25, 0.6, 1), 4)],
    ),
    "monaco": dict(photo="kloofendal_43d_clear", white=(1.0, 1.0, 1.0), blue=(-0.05, 0.1, 0.4), bright=1.5, air=(1.25, 1.3, 1.35), fill=(0.2, 0.25, 0.35), ground=(0.15, 0.14, 0.12)),
    "silverstone": dict(photo="farm_field", white=(0.98, 0.98, 1.02), blue=(-0.1, 0.05, 0.5), bright=0.0045, air=(1.25, 1.3, 1.35), fill=(0.23, 0.275, 0.37), ground=(0.11, 0.13, 0.06)),
    "suzuka": dict(photo="kloofendal_43d_clear", white=(1.0, 1.0, 1.0), blue=(-0.05, 0.1, 0.45), bright=1.5, air=(1.3, 1.35, 1.4), fill=(0.21, 0.27, 0.385), ground=(0.12, 0.12, 0.07)),
    "interlagos": dict(photo="kloofendal_38d_partly_cloudy", white=(1.0, 1.02, 0.98), blue=(-0.05, 0.13, 0.45), bright=1.5, air=(1.0, 1.03, 1.1), fill=(0.22, 0.27, 0.37), ground=(0.12, 0.125, 0.08)),
    "austin": dict(photo="rustig_koppie", white=(1.0, 1.05, 0.95), blue=(0.0, 0.05, 0.08), bright=7, air=(1.7, 1.2, 0.88), fill=(0.2, 0.25, 0.36), ground=(0.16, 0.145, 0.09)),
    "montreal": dict(photo="autumn_field", white=(1.0, 1.0, 1.0), blue=(0.0, 0.0, 0.08), bright=2.9, air=(1.4, 0.97, 0.85), fill=(0.215, 0.265, 0.37), ground=(0.1, 0.12, 0.07)),
    "monza": dict(photo="kloofendal_43d_clear", flip=True, white=(1.0, 1.0, 1.0), blue=(-0.05, 0.1, 0.42), bright=1.2, air=(1.3, 1.33, 1.36), fill=(0.22, 0.27, 0.37), ground=(0.1, 0.12, 0.06)),
    "miami": dict(photo="kloofendal_48d_partly_cloudy", flip=True, white=(1.0, 1.02, 0.98), blue=(-0.05, 0.16, 0.42), bright=1.5, air=(1.35, 1.38, 1.4), fill=(0.23, 0.285, 0.385), ground=(0.15, 0.17, 0.15)),
}
PICTURE, EDGE, RANGE = 2048, 0.49, 5  # pixels, where the horizon lies, and the brightest ratio
LOW, HIGH = 0.5, 6.5  # below this height the photographs hold no sky, only a smear
NEAR = (40, 300)  # the glow close to the sun, as powers of the cosine
WIDE = 6  # the glow of the low air
luma = np.array([0.2126, 0.7152, 0.0722])


def sun_of(circuit):
    text = (deck / "light.js").read_text()
    bearing, height = map(float, re.search(circuit + r": \{\s*bearing: ([\d.]+),\s*height: ([\d.]+)", text).groups())
    b, h = np.radians([bearing, height])
    return np.array([np.sin(b) * np.cos(h), np.sin(h), -np.cos(b) * np.cos(h)]), b


def photograph(name):
    path = photographs / f"{name}.hdr"
    if not path.exists():
        urllib.request.urlretrieve(f"https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/8k/{name}_puresky_8k.hdr", path)
    return cv2.imread(str(path), cv2.IMREAD_UNCHANGED)[..., ::-1]


def around(width):
    """every direction of a picture that wraps the whole sphere, and the angle that each pixel covers."""
    height = width // 2
    up = (0.5 - (np.arange(height) + 0.5) / height) * np.pi
    turn = (np.arange(width) + 0.5) / width * 2 * np.pi
    ways = np.stack([np.cos(up)[:, None] * np.cos(turn), np.repeat(np.sin(up)[:, None], width, 1), np.cos(up)[:, None] * np.sin(turn)], -1)
    return ways, np.repeat(np.cos(up)[:, None] * (2 * np.pi / width) * (np.pi / height), width, 1)


def look(picture, ways, turn=0.0):
    height, width, _ = picture.shape
    wide = np.concatenate([picture[:, -2:], picture, picture[:, :2]], 1)
    x = ((np.arctan2(ways[..., 2], ways[..., 0]) + turn) / (2 * np.pi)) % 1 * width - 0.5 + 2
    y = (0.5 - np.arcsin(np.clip(ways[..., 1], -1, 1)) / np.pi) * height - 0.5
    return cv2.remap(wide, x.astype(np.float32), y.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
glow = lambda lobes, near: sum(np.maximum(near, 0)[..., None] ** n * c for n, c in zip(NEAR, lobes))


class Sky:
    def __init__(self, circuit):
        self.recipe = recipe = skies[circuit]
        self.sun, bearing = sun_of(circuit)
        self.big = photograph(recipe["photo"])
        if recipe.get("flip"):
            self.big = self.big[:, ::-1].copy()
        self.small = cv2.resize(self.big, (1024, 512), interpolation=cv2.INTER_AREA)
        ways, angle = around(1024)
        light = self.small @ luma
        disc = light > light.max() / 2
        there = (ways * (light * angle * disc)[..., None]).sum((0, 1))
        self.there = there / np.linalg.norm(there)
        near = ways @ self.there
        off = np.degrees(np.arccos(np.clip(near, -1, 1)))
        # one is a white surface that faces the sun of the photograph.
        beam = ((self.small - np.median(self.small[(off > 3) & (off < 4.5)], 0)).clip(0) * (angle * (off < 3))[..., None]).sum((0, 1))
        self.scale = recipe["bright"] * np.pi / (beam @ luma)
        # heading and angle run the same way round, a quarter turn apart.
        self.turn = np.arctan2(self.there[2], self.there[0]) - (bearing - np.pi / 2)

        # what the sun adds to the sky close to it, seen between the clouds.
        c = self.colours(self.small, ways, 0)
        up = np.degrees(np.arcsin(ways[..., 1]))
        spans = np.arange(3, 42, 1.0)
        seen = np.array([np.percentile(c[(abs(off - a) < 0.6) & (up > HIGH)], 40, axis=0) for a in spans])
        seen = np.minimum.accumulate((seen - seen[-6:].mean(0)).clip(0), 0)
        rows = np.maximum(np.cos(np.radians(spans)), 0)[:, None] ** np.array(NEAR)
        hue = seen[spans < 12].mean(0)
        self.glow = nnls(rows, seen @ luma)[0][:, None] * hue / (hue @ luma) * recipe.get("halo", 1)

        ring = (off > 9) & (off < 13) & (up > HIGH)
        self.beside = np.median((c - glow(self.glow, near))[ring], 0)

        # the lowest sky: one colour all around, and a warm part below the sun.
        band = (up > HIGH) & (up < HIGH + 4)
        toward = np.maximum(np.cos(np.arctan2(ways[..., 2], ways[..., 0]) - np.arctan2(self.there[2], self.there[0])), 0) ** WIDE
        c = np.minimum(c - glow(self.glow, near), 1.2)[band]
        self.air = np.median(c[toward[band] < 0.05], 0) * np.array(recipe["air"])
        self.warm = (np.median(c[toward[band] > 0.8], 0) - self.air).clip(0)

    def colours(self, picture, ways, turn):
        c = look(picture, ways, turn).astype(np.float64) * self.scale * np.array(self.recipe["white"])
        return c + (c[..., 2:] - c[..., :1]).clip(0) * np.array(self.recipe["blue"])

    def __call__(self, ways, fine=False):
        """the sky without its sun, in the directions of the world."""
        c = self.colours(self.big if fine else self.small, ways, self.turn)
        turn = np.arctan2(ways[..., 2], ways[..., 0]) + self.turn
        flat = np.sqrt(np.maximum(1 - ways[..., 1] ** 2, 0))
        near = flat * np.cos(turn) * self.there[0] + ways[..., 1] * self.there[1] + flat * np.sin(turn) * self.there[2]
        c = np.maximum(c - glow(self.glow, near), 0.6 * np.minimum(c, self.air))
        # the disc burnt out what is around it, so the sky beside it goes there.
        burnt = step(np.cos(np.radians(11)), np.cos(np.radians(6)), near)[..., None]
        c = c * (1 - burnt) + self.beside * burnt
        peak = (c @ luma)[..., None]
        c = c * np.where(peak > 1.3, 1.3 / np.maximum(peak, 1e-6), 1)
        toward = np.maximum(np.cos(turn - np.arctan2(self.there[2], self.there[0])), 0)[..., None] ** WIDE
        clear = step(LOW, HIGH, np.degrees(np.arcsin(np.clip(ways[..., 1], -1, 1))))[..., None]
        return (self.air + self.warm * toward) * (1 - clear) + c * clear


class Night:
    """the same questions as to a photograph, for a sky without a sun."""

    def __init__(self, circuit):
        self.recipe = recipe = skies[circuit]
        self.sun = sun_of(circuit)[0]
        self.glow = np.zeros((2, 3))
        self.dome = np.array(recipe["glow"])
        # the air beside the road is thinner than the haze over the whole city.
        self.air, self.warm = 0.35 * self.dome, np.zeros(3)
        random = np.random.default_rng(3)
        stars = random.normal(size=(1500, 3))
        self.stars = stars / np.linalg.norm(stars, axis=1, keepdims=True)
        self.bright = 0.03 + 0.5 * random.random(1500) ** 6

    def __call__(self, ways, fine=False):
        toward, more = self.recipe["city"]
        up = np.degrees(np.arcsin(np.clip(ways[..., 1], 0, 1)))[..., None]
        turn = np.arctan2(ways[..., 0], -ways[..., 2])[..., None] - np.radians(toward)
        city = 1 + more * np.maximum(np.cos(turn), 0) ** 2
        c = np.array(self.recipe["above"]) + self.dome * city * (0.9 * np.exp(-up / 6) + 0.1 * np.exp(-up / 20))
        if fine:
            size = ways.shape[0]
            for (x, y, z), bright in zip(self.stars, self.bright):
                if y > 0.2:
                    at = ((0.5 + EDGE * np.array([z, x]) / (1 + y)) * size).astype(int)
                    c[at[0] - 1 : at[0] + 1, at[1] - 1 : at[1] + 1] += bright * min(1, 2 * (y - 0.2))
        return c

    def mirror(self, ways):
        """the lamps around the road, for whatever shines."""
        up = np.degrees(np.arcsin(np.clip(ways[..., 1], -1, 1)))
        turn = np.arctan2(ways[..., 0], -ways[..., 2])
        c = np.zeros(ways.shape)
        for i, (height, wide, bright, hue, count) in enumerate(self.recipe["lamps"]):
            row = np.exp(-(((up - height) / wide) ** 2)) * (0.5 + 0.5 * np.cos(count * turn + 1.3 * i)) ** 3
            c += row[..., None] * bright * np.array(hue)
        return c


def faces(size, border=0):
    """the directions of the texels of a cube, in the order of the graphics card."""
    a = 2 * (np.arange(-border, size + border) + 0.5) / size - 1
    t, s = np.meshgrid(a, a, indexing="ij")
    one = np.ones_like(s)
    sides = [(one, -t, -s), (-one, -t, s), (s, one, t), (s, -one, -t), (s, -t, one), (-s, -t, -one)]
    ways = np.stack([np.stack(side, -1) for side in sides])
    return ways / np.linalg.norm(ways, axis=-1, keepdims=True)


def place(ways):
    """the face of a cube that a direction meets, and where."""
    size = np.abs(ways)
    x, y, z = np.moveaxis(ways, -1, 0)
    axis = size.argmax(-1)
    face = 2 * axis + (np.take_along_axis(ways, axis[..., None], -1)[..., 0] < 0)
    most = size.max(-1)
    return face, (np.choose(face, [-z, z, x, x, x, -x]) / most + 1) / 2, (np.choose(face, [-y, -y, z, -z, -y, -y]) / most + 1) / 2


def cube(level, ways):
    """read a cube as the graphics card does, across the edges of its faces."""
    size = level.shape[1]
    face, s, t = place(faces(size, 1))
    wide = level[face, np.clip((t * size).astype(int), 0, size - 1), np.clip((s * size).astype(int), 0, size - 1)]
    face, s, t = place(ways)
    s, t = s * size + 0.5, t * size + 0.5
    i, j = np.clip(s.astype(int), 0, size), np.clip(t.astype(int), 0, size)
    s, t = (s - i)[..., None], (t - j)[..., None]
    return (wide[face, j, i] * (1 - s) + wide[face, j, i + 1] * s) * (1 - t) + (wide[face, j + 1, i] * (1 - s) + wide[face, j + 1, i + 1] * s) * t


def mirrored(out, ways, light, angle, rough):
    """the light that a surface of this roughness sends along each direction."""
    a2, result = rough**4, []
    flat, weights, light = (a.reshape(-1, *a.shape[2:]).astype(np.float32) for a in (ways, angle, light))
    for part in np.array_split(out.reshape(-1, 3).astype(np.float32), max(1, out.size // 1500)):
        facing = part @ flat.T
        w = np.maximum(facing, 0) / ((1 + facing) / 2 * (a2 - 1) + 1) ** 2 * weights
        result.append(w @ light / w.sum(1, keepdims=True))
    return np.concatenate(result).reshape(out.shape)


def packed(c):
    """three nine bit fractions with one shared exponent, which every graphics card can filter."""
    power = np.floor(np.log2(np.maximum(c.max(-1), 1e-4))) + 1
    power += np.round(c.max(-1) / 2.0 ** (power - 9)) >= 512
    r, g, b = np.moveaxis(np.round(c / 2.0 ** (power - 9)[..., None]).astype(np.uint32), -1, 0)
    return r | g << 9 | b << 18 | (power + 15).astype(np.uint32) << 27


def harmonics(ways, light, angle):
    x, y, z = np.moveaxis(ways, -1, 0)
    shapes = [0.282095 + 0 * x, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)]
    return np.array([(light * (shape * angle)[..., None]).sum((0, 1)) for shape in shapes])


def build(circuit):
    recipe = skies[circuit]
    sky = (Sky if "photo" in recipe else Night)(circuit)
    ways, angle = around(512)
    plain = sky(ways)
    land = step(1.0, -2.0, np.degrees(np.arcsin(ways[..., 1])))[..., None]
    whole = (plain + glow(sky.glow, ways @ sky.sun)) * (1 - land) + np.array(recipe["ground"]) * land

    if "lamps" in recipe:
        whole = whole + sky.mirror(ways)

    # the first level is the ground tone of the picture. the others are what
    # rough surfaces mirror, with the glow of the sun and the land below.
    levels = [mirrored(faces(16), ways, plain, angle, 0.36)] + [mirrored(faces(16 >> k), ways, whole, angle, k / 4) for k in range(1, 5)]
    fill = (whole * (ways[..., 1].clip(0) * angle)[..., None]).sum((0, 1)) / np.pi
    shape = harmonics(ways, whole, angle) * np.array(recipe["fill"]) / fill

    # seen from below, with the horizon near the edge of the picture. it holds
    # the most pixels there, and it has no seam.
    a = ((np.arange(PICTURE * 2) + 0.5) / (PICTURE * 2) - 0.5) / EDGE
    z, x = np.meshgrid(a, a, indexing="ij")
    r2 = np.maximum(x * x + z * z, 1e-9)
    y = np.maximum((1 - r2) / (1 + r2), 0)
    ways = np.stack([x, y, z], -1) * np.stack([np.where(r2 > 1, r2**-0.5, 1 + y)] * 3, -1)
    ways[..., 1] = y
    less = lambda a: cv2.resize(a.astype(np.float32), (PICTURE, PICTURE), interpolation=cv2.INTER_AREA)
    ratio = np.clip(less(sky(ways, True)) / cube(levels[0], less(ways)) / RANGE, 0, 1)
    shown = np.where(ratio < 0.0031308, ratio * 12.92, 1.055 * ratio ** (1 / 2.4) - 0.055)
    path = deck / "sky" / f"{circuit}.webp"
    path.parent.mkdir(exist_ok=True)
    cv2.imwrite(str(path), (shown[..., ::-1] * 255 + 0.5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 82])
    numbers = lambda a: np.round(a, 3).tolist()
    soft = np.concatenate([packed(level).reshape(-1) for level in levels]).astype("<u4").tobytes()
    print(circuit, "air", numbers(sky.air), "warm", numbers(sky.warm), "glow", numbers(sky.glow), "fill", numbers(fill), path.stat().st_size // 1024, "KB")
    path.with_suffix(".bin").write_bytes(soft)
    return dict(air=numbers(sky.air), warm=numbers(sky.warm), glow=numbers(sky.glow), shape=numbers(shape))


if __name__ == "__main__":
    file = deck / "sky.js"
    made = dict(re.findall(r"^  (\w+): (.*),$", file.read_text(), re.M))
    made |= {circuit: json.dumps(build(circuit)) for circuit in sys.argv[1:] or skies}
    rows = "".join(f"  {circuit}: {made[circuit]},\n" for circuit in skies if circuit in made)
    file.write_text(f"// made by tools/sky.py. the soft light of each sky is in deck/sky/<circuit>.bin.\nexport const skies = {{\n{rows}}};\n")
