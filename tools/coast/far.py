# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "scipy", "pillow", "openexr"]
# ///
# the far coast, from open data to one picture and one light mesh.
#   COAST_DATA=<folder> uv run tools/coast/far.py gather             find what the driver can see, and fetch it
#   COAST_DATA=<folder> uv run tools/coast/far.py dress              give every point its material
#   blender -b -P tools/coast/far_render.py -- <folder> <strip>      draw one strip of it, see strips.py
#   COAST_DATA=<folder> uv run tools/coast/far.py pack               write deck/aurelia/far.webp and far.json
import json, pathlib, sys, time
import numpy as np
from scipy import ndimage as nd
from geo import data, fetch
from place import SEA, centre, far, pieces, road
from strips import strips

STEP, HALF = 12, 9000
start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)

def world():
    axis = np.arange(-HALF, HALF, STEP) + STEP / 2
    x, z = np.meshgrid(centre[0] + axis, centre[1] + axis)
    return x, z, far(x, z).astype(np.float32)

def seen(heights, eyes):
    """the cells that some driver can see over the far land itself. nearer hills only hide more."""
    mark = np.zeros(heights.shape, bool)
    bearing = np.radians(np.arange(0, 360, 0.08))
    way = [420.0]
    while way[-1] < 12500: way.append(way[-1] * 1.0035 + 2)
    way = np.array(way)
    for ex, ez in eyes:
        x, z = ex + np.sin(bearing)[:, None] * way, ez - np.cos(bearing)[:, None] * way
        c = np.clip(((x - centre[0] + HALF) / STEP).astype(int), 0, heights.shape[1] - 1)
        r = np.clip(((z - centre[1] + HALF) / STEP).astype(int), 0, heights.shape[0] - 1)
        h = heights[r, c]
        rise = (h - 2.4) / way
        ahead = np.maximum.accumulate(np.concatenate([np.full((len(bearing), 1), -1.0), rise[:, :-1]], 1), 1)
        shown = (rise >= ahead - 0.0009) & (h > SEA + 0.3)
        mark[r[shown], c[shown]] = True
    return mark

def gather():
    line = road()
    x, z, h = world()
    say("coarse land ready, highest", round(float(h.max())))
    mark = seen(h, line[::80, 1:3])
    say("seen from the lap:", round(mark.sum() * STEP * STEP / 1e6, 2), "square kilometres")
    wide = nd.binary_dilation(mark, iterations=3)
    np.savez_compressed(data / "world.npz", h=h, mark=mark, wide=wide)
    blocks, side = [], 400
    for p in pieces:
        r, c = np.nonzero(wide)
        gx, gz = x[r, c], z[r, c]
        keep = p.share(gx, gz) > 0.02
        e, n = p.source(gx[keep], gz[keep])
        for i, j in sorted(set(zip((e // side).astype(int), (n // side).astype(int)))):
            px, pz = p.game((i + 0.5) * side, (j + 0.5) * side)
            away = np.hypot(px - centre[0], pz - centre[1])
            blocks.append((p.name, int(i), int(j), side, 1.0 if away < 2300 else 2.0 if away < 4300 else 5.0))
    count = {s: sum(1 for b in blocks if b[4] == s) for s in (1.0, 2.0, 5.0)}
    say(len(blocks), "blocks", count, "points", round(sum((b[3] / b[4]) ** 2 for b in blocks) / 1e6, 1), "million")
    (data / "blocks.json").write_text(json.dumps(blocks))
    for k, (name, i, j, side, step) in enumerate(blocks):
        box = (i * side - 4 * step, j * side - 4 * step, (i + 1) * side + 4 * step, (j + 1) * side + 4 * step)
        for kind in ("top", "coarse", "photo", "cover"): fetch(kind, *box, step)
        if k % 25 == 0: say("fetched", k)
    say("all fetched")

# classes of the land cover map, with the colour of the material in linear light and how much of the variation of the photo stays.
cover = {
    "pine": ((18, 100, 33), (0.050, 0.066, 0.026), 0.55),
    "leaf": ((76, 145, 41), (0.072, 0.088, 0.032), 0.55),
    "brush": ((181, 195, 53), (0.105, 0.105, 0.047), 0.75),
    "grass": ((140, 215, 106), (0.150, 0.140, 0.062), 0.7),
    "field": ((222, 207, 85), (0.210, 0.170, 0.080), 0.6),
    "vine": ((176, 130, 144), (0.130, 0.110, 0.052), 0.7),
    "earth": ((152, 119, 82), (0.330, 0.240, 0.145), 0.8),
    "rock": ((187, 176, 150), (0.430, 0.310, 0.185), 0.85),
    "paved": ((166, 170, 183), (0.300, 0.270, 0.230), 0.6),
    "house": ((206, 112, 121), (0.360, 0.170, 0.095), 0.75),
    "water": ((51, 117, 161), (0.090, 0.120, 0.120), 0.2),
    "none": ((255, 255, 255), (0.200, 0.160, 0.110), 0.4),
}
names = list(cover)

def dress():
    """one set of points for each block: place, colour of the material, and what it is."""
    blocks = json.loads((data / "blocks.json").read_text())
    with np.load(data / "world.npz") as w: wide = w["wide"]
    out = data / "dressed"
    out.mkdir(exist_ok=True)
    palette = np.array([cover[n][0] for n in names], np.float32)
    # the mean of the photograph in each class, over every block of a piece.
    total, count = np.zeros((2, len(names), 3)), np.zeros((2, len(names), 1))
    loaded = []
    for name, i, j, side, step in blocks:
        box = (i * side - 4 * step, j * side - 4 * step, (i + 1) * side + 4 * step, (j + 1) * side + 4 * step)
        photo = (fetch("photo", *box, step) / 255.0) ** 2.2
        kind = np.argmin(((fetch("cover", *box, step)[..., None, :].astype(np.float32) - palette) ** 2).sum(-1), -1)
        k = [p.name for p in pieces].index(name)
        for c in range(len(names)):
            m = kind == c
            total[k, c] += photo[m].sum(0); count[k, c] += m.sum()
        loaded.append((photo.astype(np.float32), kind.astype(np.uint8), box))
    mean = total / np.maximum(count, 1)
    say("share of each class", {n: round(float(count[:, c].sum() / count.sum()), 3) for c, n in enumerate(names)})
    for number, ((name, i, j, side, step), (photo, kind, box)) in enumerate(zip(blocks, loaded)):
        k = [p.name for p in pieces].index(name)
        piece = pieces[k]
        top, coarse = fetch("top", *box, step), fetch("coarse", *box, step)
        # laser heights where they exist. the sea reads as small waves around zero there.
        h = np.where((top < -0.5) | (np.abs(top - coarse) > 60), coarse, top)
        sea = (coarse < 0.6) & (h < 1.2)
        # a lone spike is a bird or a wire.
        calm = nd.median_filter(h, 3)
        h = np.where(np.abs(h - calm) > 9, calm, h)
        rows, cols = h.shape
        e = box[0] + (np.arange(cols) + 0.5) * step
        n = box[3] - (np.arange(rows) + 0.5) * step
        E, N = np.meshgrid(e, n)
        gx, gz = piece.game(E, N)
        share = piece.share(gx, gz)
        y = np.where(sea, -7.0, h * share) + SEA
        aim, keep = np.array([cover[n][1] for n in names])[kind], np.array([cover[n][2] for n in names])[kind][..., None]
        light = photo.mean(-1, keepdims=True) / np.maximum(mean[k][kind].mean(-1, keepdims=True), 1e-4)
        tint = photo / np.maximum(photo.mean(-1, keepdims=True), 1e-4) / np.maximum(mean[k][kind] / np.maximum(mean[k][kind].mean(-1, keepdims=True), 1e-4), 1e-4)
        colour = aim * np.clip(light, 0.25, 3.2) ** keep * np.clip(tint, 0.6, 1.6) ** 0.6
        col = np.clip(((gx - centre[0] + HALF) / STEP).astype(int), 0, wide.shape[1] - 1)
        row = np.clip(((gz - centre[1] + HALF) / STEP).astype(int), 0, wide.shape[0] - 1)
        marks = np.dstack([kind == names.index("house"), (kind == names.index("rock")) | (kind == names.index("earth")), (kind == names.index("pine")) | (kind == names.index("leaf"))])
        # blender: x east, y north, z up, from the middle of the circuit.
        np.savez(out / f"{number}.npz", place=np.dstack([gx - centre[0], centre[1] - gz, y]).astype(np.float32), colour=np.clip(colour, 0, 1).astype(np.float32), marks=marks.astype(np.float32), wide=wide[row, col] & ~nd.binary_erosion(sea, iterations=2), piece=k, step=step)
        if number % 80 == 0: say("dressed", number)
    # the rest of the land, only to throw its shadow and to close the ground behind the ridges.
    with np.load(data / "world.npz") as w: h, wide = w["h"], w["wide"]
    x = np.arange(-HALF, HALF, STEP) + STEP / 2
    bare = (h > SEA - 4) & ~nd.binary_erosion(wide, iterations=2)
    np.savez(data / "rest.npz", h=h[::2, ::2] - 5.0, x=x[::2].astype(np.float32), bare=bare[::2, ::2])
    say("done")

# the light of the evening, as in deck/light.js.
SUNLIGHT, SKYLIGHT = np.array([1.3, 0.94, 0.56]), np.array([0.22, 0.245, 0.3])
WIDE = 3072
EYE = 1.9

def read(name):
    import OpenEXR
    channels = OpenEXR.File(str(data / name)).channels()
    return channels["RGBA"].pixels.astype(np.float32)

def shrink(image, w, h):
    """the mean of all pixels that fall in each new one."""
    from PIL import Image
    return np.dstack([np.asarray(Image.fromarray(image[..., c]).resize((w, h), Image.BOX)) for c in range(image.shape[2])])

def picture(name, strip, rows):
    """a strip in the light of the evening. its height is even in the tangent, so a mesh can use it without any angle."""
    sun, sky = read(f"far-{name}-sun.exr"), read(f"far-{name}-sky.exr")
    low, high = strip["rise"]
    fine = rows * 4
    slope = np.linspace(np.tan(np.radians(high)), np.tan(np.radians(low)), fine, endpoint=False)
    line = (high - np.degrees(np.arctan(slope))) / (high - low) * sun.shape[0] - 0.5
    at = np.meshgrid(line, np.arange(sun.shape[1]), indexing="ij")
    pull = lambda image: np.dstack([nd.map_coordinates(image[..., c], at, order=1, mode="nearest") for c in range(image.shape[2])]).astype(np.float32)
    sun, sky = shrink(pull(sun), WIDE, rows), shrink(pull(sky), WIDE, rows)
    alpha = sky[..., 3]
    # both renders are multiplied by their own cover.
    colour = (sun[..., :3] * SUNLIGHT + sky[..., :3] * SKYLIGHT) / np.maximum(alpha, 1e-3)[..., None]
    # the land runs on into the empty part, so no sky colour bleeds into its edge.
    row, col = nd.distance_transform_edt(alpha < 0.5, return_distances=False, return_indices=True)
    colour = np.where((alpha < 0.5)[..., None], colour[row, col], colour)
    # land hides land here, but from another place on the road the eye looks between the two. so nothing is open under
    # a ridge, down to just below the horizon.
    under = np.maximum.accumulate(alpha > 0.5, axis=0) & (np.linspace(slope[0], slope[-1], rows)[:, None] > -0.004)
    return colour, np.where(under, 1.0, alpha)

def rings(strip, seen, step=0.8, grow=1.055):
    """the shape of a strip: for each bearing and distance, how steeply the eye looks up to the land there."""
    (ex, ez), (west, east), (near, reach) = strip["eye"], strip["bearing"], strip["reach"]
    way = [max(near, 620.0)]
    while way[-1] < min(reach, 9200): way.append(way[-1] * grow)
    way = np.array(way)
    bearing = np.linspace(west, east, round((east - west) / step) + 1)
    top, mark = np.full((len(way), len(bearing)), -99.0), np.zeros((len(way), len(bearing)), bool)
    for a in np.linspace(-0.5, 0.5, 5) * step:
        for d in np.linspace(-0.5, 0.5, 5):
            b, w = np.radians(bearing + a), way[:, None] * grow**d
            x, z = ex + np.sin(b) * w, ez - np.cos(b) * w
            # the highest land in the cell, so that no ridge of the picture falls off the mesh.
            top = np.maximum(top, far(x, z))
            c = np.clip(((x - centre[0] + HALF) / STEP).astype(int), 0, seen.shape[1] - 1)
            r = np.clip(((z - centre[1] + HALF) / STEP).astype(int), 0, seen.shape[0] - 1)
            mark |= seen[r, c]
    return way, bearing, top, mark

def pack():
    with np.load(data / "world.npz") as w: seen = nd.binary_dilation(w["mark"], iterations=2)
    out = pathlib.Path(__file__).resolve().parents[2] / "deck/aurelia"
    sheets, meshes, y = [], [], 0
    rows = {"east": 320, "hills": 256, "peaks": 296}
    for name, strip in strips.items():
        colour, alpha = picture(name, strip, rows[name])
        low, high = (float(np.tan(np.radians(v))) for v in strip["rise"])
        way, bearing, top, mark = rings(strip, seen)
        # one step is 1/800 of a slope. zero is land that nobody sees, or sea.
        rise = (np.maximum(top, SEA - 6) - EYE) / way[:, None] + 0.004
        level = np.where(mark & (top > SEA + 0.1), np.clip(np.round((rise + 0.02) * 800), 1, 255), 0).astype(int)
        # a cell is drawn when one of its corners is seen, so the others need a height too.
        near_seen = nd.binary_dilation(level > 0, np.ones((3, 3)))
        level = np.where((level == 0) & near_seen, np.clip(np.round((rise + 0.02) * 800), 1, 255), level).astype(int)
        # the sky above the highest corner and the rows below the horizon stay at home.
        row = lambda slope: (high - slope) / (high - low) * rows[name]
        first, last = max(int(row(level.max() / 800 - 0.02)) - 3, 0), min(int(row(-0.004)) + 4, rows[name])
        low, high = high - last / rows[name] * (high - low), high - first / rows[name] * (high - low)
        meshes.append(dict(eye=strip["eye"], bearing=strip["bearing"], first=round(float(way[0]), 1), grow=1.055, across=len(bearing), y=y, rows=last - first, low=round(low, 5), high=round(high, 5), level=level.ravel().tolist()))
        sheets.append((colour[first:last], alpha[first:last])); y += last - first
        say(name, "mesh", len(way), "x", len(bearing), "seen", int((level > 0).sum()), "rows", first, "to", last)
    colour, alpha = np.concatenate([c for c, _ in sheets]), np.concatenate([a for _, a in sheets])
    save(out / "far.webp", colour, alpha, 72)
    for m in meshes: m["y"], m["rows"] = m["y"] / y, m["rows"] / y
    (out / "far.json").write_text(json.dumps(meshes, separators=(",", ":")))
    # the same land once more as a small ring for the water, which mirrors it: every bearing, up to a slope of 0.25.
    ring, cover = np.zeros((32, 512, 3)), np.zeros((32, 512))
    bearing, rise = np.meshgrid((np.arange(512) + 0.5) / 512 * 360, 0.25 - (np.arange(32) + 0.5) / 32 * 0.25)
    for (colour, alpha), strip in reversed(list(zip(sheets, meshes))):
        (west, east), low, high = strip["bearing"], strip["low"], strip["high"]
        across, down = ((bearing - west) % 360) / (east - west), (high - rise) / (high - low)
        inside = (across < 1) & (down > 0) & (down < 1)
        blur = lambda a: nd.uniform_filter(a, (alpha.shape[0] / 28, alpha.shape[1] / (east - west) * 0.7))
        pull = lambda a: nd.map_coordinates(blur(a), [down * alpha.shape[0] - 0.5, across * alpha.shape[1] - 0.5], order=1, mode="nearest")
        a = np.where(inside, pull(alpha), 0)
        ring = ring * (1 - a[..., None]) + np.dstack([pull(colour[..., c] * alpha) for c in range(3)]) * inside[..., None]
        cover = cover * (1 - a) + a
    save(out / "mirror.webp", ring / np.maximum(cover, 1e-3)[..., None], cover, 80)

def save(path, colour, alpha, quality):
    from PIL import Image
    encoded = np.where(colour <= 0.0031308, colour * 12.92, 1.055 * np.maximum(colour, 1e-6) ** (1 / 2.4) - 0.055)
    image = Image.fromarray((np.clip(np.dstack([encoded, alpha]), 0, 1) * 255).round().astype(np.uint8), "RGBA")
    image.save(path, quality=quality, alpha_quality=70, method=6)
    say("wrote", path.name, image.size, path.stat().st_size, "bytes")

if __name__ == "__main__":
    data.mkdir(parents=True, exist_ok=True)
    {"gather": gather, "dress": dress, "pack": pack}[sys.argv[1]]()
