# /// script
# dependencies = ["numpy", "pillow"]
# ///
"""Bake deck/puffs.webp: four puffs of smoke or dust that the sun can light from any side.

Each puff is a small cloud of noise in three dimensions. Light from six sides goes through
it, and the camera looks at it from the front. The picture keeps, for each pixel, how much
of the light arrives on average (blue), how much more arrives from the right (red) and from
above (green), and how much of the background the puff covers (alpha).

Run: uv run tools/puffs.py
"""

from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 128
rng = np.random.default_rng(11)


def smooth(shape, cells):
    """Smooth random values, with this many cells on each side."""
    grid = rng.random((cells + 1,) * 3)
    out = grid
    for axis, n in enumerate(shape):
        x = np.linspace(0, cells, n, endpoint=False)
        i, t = x.astype(int), x % 1
        t = t * t * (3 - 2 * t)
        t = t.reshape([-1 if a == axis else 1 for a in range(3)])
        out = np.take(out, i, axis) * (1 - t) + np.take(out, i + 1, axis) * t
    return out


def puff():
    shape = (SIZE, SIZE, SIZE // 2)
    y, x, z = np.meshgrid(*(np.linspace(-1, 1, n) for n in shape), indexing="ij")
    billow = sum(abs(2 * smooth(shape, 3 * 2**k) - 1) / 1.7**k for k in range(5)) / 1.9
    wisp = sum(smooth(shape, 4 * 2**k) / 1.9**k for k in range(4)) / 1.9
    # billows push the edge of a ball in and out. it is a little wider than it is tall.
    r = np.sqrt((x / 0.98) ** 2 + (y / 0.94) ** 2 + z**2)
    body = np.clip((0.86 - r - 0.62 * billow + 0.24 * wisp) * 3.2, 0, 1)
    density = body * (0.35 + 0.65 * wisp) * np.clip((1 - np.hypot(x, y)) * 6, 0, 1)

    def through(axis, forward, strength=9.0):
        d = density if forward else np.flip(density, axis)
        light = np.exp(-strength * np.cumsum(d, axis) / density.shape[axis])
        return light if forward else np.flip(light, axis)

    # light that has bounced inside the cloud fills its shade.
    def lit(axis, forward):
        return 0.72 * through(axis, forward) + 0.28 * through(axis, forward, 2.0)

    seen = np.exp(-11.0 * np.cumsum(density, 2) / density.shape[2])
    weight = seen * density
    total = weight.sum(2) + 1e-6

    def view(light):
        return (weight * light).sum(2) / total

    left, right = view(lit(1, True)), view(lit(1, False))
    top, bottom = view(lit(0, True)), view(lit(0, False))
    front, back = view(lit(2, True)), view(lit(2, False))
    mean = (left + right + top + bottom + front + back) / 6
    cover = 1 - seen[:, :, -1]
    return np.stack([0.5 + 0.5 * (right - left), 0.5 + 0.5 * (top - bottom), mean, cover], 2)


tiles = [puff() for _ in range(4)]
atlas = np.vstack([np.hstack(tiles[:2]), np.hstack(tiles[2:])])
path = Path(__file__).parent.parent / "deck" / "puffs.webp"
Image.fromarray((np.clip(atlas, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(path, quality=72, method=6, alpha_quality=60, exact=True)
print(path.name, path.stat().st_size // 1024, "KB")
