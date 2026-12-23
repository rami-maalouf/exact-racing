# runs in blender: a square of mown lawn from above, under an open sky.
#   blender -b -P tools/flora/lawn.py
# the picture holds the light of each blade against the mean of the lawn, so the game can
# give it the green of any place. it repeats without a seam.
import math, pathlib, sys

import bpy
import numpy as np

SIDE, PIXELS, MEAN = 1.25, 512, 0.25
out = pathlib.Path(__file__).resolve().parents[2] / "deck/circuits/lawn.webp"
dice = np.random.default_rng(11)


def waves(x, y, count, low, high):
    """soft noise that repeats with the lawn, from minus one to one."""
    total = np.zeros_like(x)
    for _ in range(count):
        a, k = dice.uniform(0, 2 * np.pi), dice.uniform(low, high)
        i, j = round(k * np.cos(a)), round(k * np.sin(a))
        total += np.sin(2 * np.pi * (i * x + j * y) / SIDE + dice.uniform(0, 6.28))
    return total / np.sqrt(count / 2) / 2.2


def ribbons(x, y, long, wide, lean, tint, top):
    """blades that bend over as they rise. the mower cut them all at one height."""
    n = len(x)
    a, turn = dice.uniform(0, 2 * np.pi, n), dice.uniform(0, 2 * np.pi, n)
    t = np.array([0, 0.4, 0.75, 1.0])[:, None]
    bend = lean * (0.35 + 0.65 * t)
    step = np.diff(np.concatenate([np.zeros((1, 1)), t]), axis=0) * long
    reach, rise = np.cumsum(np.sin(bend) * step, 0), np.minimum(np.cumsum(np.cos(bend) * step, 0), top)
    middle = np.stack([x + np.cos(a) * reach, y + np.sin(a) * reach, rise], -1)
    side = np.stack([np.cos(turn), np.sin(turn), 0 * turn], -1) * wide[:, None] / 2 * np.array([0.8, 1, 0.8, 0.3])[:, None, None]
    left, right = middle - side, middle + side
    faces = np.stack([left[:-1], right[:-1], right[1:], left[1:]], 2).reshape(-1, 4, 3)
    # the foot of a blade is pale, and its tip is dry where the mower cut it.
    shade = np.array([[1.25, 1.1, 0.95]]) * np.where(np.arange(3)[:, None, None] == 0, 1, [0.8, 0.95, 1.05])
    return faces, (tint[None] * shade[:, :1]).reshape(-1, 3)


n = 82000
x, y = dice.uniform(0, SIDE, (2, n))
lump = waves(x, y, 14, 3, 8)
keep = dice.random(n) < 0.7 + 0.35 * lump
x, y, lump = x[keep], y[keep], lump[keep]
kind = waves(x, y, 12, 3, 8) + dice.normal(0, 0.5, len(x))
fresh, blue, pale, straw = np.array([[0.052, 0.112, 0.018], [0.040, 0.085, 0.024], [0.098, 0.145, 0.032], [0.17, 0.145, 0.062]])
tint = np.where(kind[:, None] > 0.35, pale, np.where(kind[:, None] < -0.5, blue, fresh))
tint = np.where(dice.random((len(x), 1)) < 0.04, straw, tint) * dice.uniform(0.65, 1.4, (len(x), 1))
long = 0.052 * dice.uniform(0.55, 1.35, len(x)) * (1 + 0.45 * lump)
faces, tints = ribbons(x, y, long, dice.uniform(0.0024, 0.005, len(x)), dice.uniform(0.25, 1.35, len(x)), tint, 0.045)

# clover: three round leaves on a stalk.
m = 3500
u, v = dice.uniform(0, SIDE, (2, m))
there = dice.random(m) < 0.35 + 0.5 * waves(u, v, 7, 2, 5)
u, v = u[there], v[there]
high, turn = dice.uniform(0.026, 0.046, len(u)), dice.uniform(0, 2 * np.pi, len(u))
petals = []
for k in range(3):
    a = turn + k * 2.094
    way, over = np.stack([np.cos(a), np.sin(a), 0.25 + 0 * a], -1) * 0.009, np.stack([-np.sin(a), np.cos(a), 0 * a], -1) * 0.0052
    root = np.stack([u, v, high], -1)
    petals.append(np.stack([root, root + way * 0.6 + over, root + way, root + way * 0.6 - over], 1))
leaf = np.array([0.045, 0.105, 0.025]) * dice.uniform(0.8, 1.3, (len(u), 1))
faces, tints = np.concatenate([faces, *petals]), np.concatenate([tints, *[leaf] * 3])

# what leaves the square on one side comes back on the other.
copies, colours = [faces], [tints]
for i in (-1, 0, 1):
    for j in (-1, 0, 1):
        moved = faces + [i * SIDE, j * SIDE, 0]
        near = (moved[..., 0].max(1) > -0.08) & (moved[..., 0].min(1) < SIDE + 0.08) & (moved[..., 1].max(1) > -0.08) & (moved[..., 1].min(1) < SIDE + 0.08)
        if i or j:
            copies.append(moved[near]), colours.append(tints[near])
faces, tints = np.concatenate(copies), np.concatenate(colours)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def look(name, through):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    end, matt, thin, mix, tint = (nodes.new("ShaderNode" + kind) for kind in ("OutputMaterial", "BsdfDiffuse", "BsdfTranslucent", "MixShader", "Attribute"))
    tint.attribute_name = "tint"
    mix.inputs[0].default_value = through
    for shader, slot in ((matt, 1), (thin, 2)):
        links.new(tint.outputs["Color"], shader.inputs[0])
        links.new(shader.outputs[0], mix.inputs[slot])
    links.new(mix.outputs[0], end.inputs[0])
    return material


def solid(name, faces, tints, material):
    count, mesh = len(faces), bpy.data.meshes.new(name)
    mesh.vertices.add(count * 4)
    mesh.vertices.foreach_set("co", faces.astype(np.float32).ravel())
    mesh.loops.add(count * 4)
    mesh.loops.foreach_set("vertex_index", np.arange(count * 4, dtype=np.int32))
    mesh.polygons.add(count)
    mesh.polygons.foreach_set("loop_start", np.arange(0, count * 4, 4, dtype=np.int32))
    mesh.polygons.foreach_set("loop_total", np.full(count, 4, np.int32))
    layer = mesh.attributes.new("tint", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.repeat(np.concatenate([tints, np.ones((count, 1))], 1), 4, 0).astype(np.float32).ravel())
    mesh.update()
    mesh.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))


solid("grass", faces, tints, look("leaf", 0.4))
edge = np.linspace(-0.1, SIDE + 0.1, 89)
i, j = np.meshgrid(edge, edge, indexing="ij")
bed = np.stack([i, j, 0 * i], -1)
soil = np.stack([bed[:-1, :-1], bed[1:, :-1], bed[1:, 1:], bed[:-1, 1:]], 2).reshape(-1, 4, 3)
solid("soil", soil, np.array([[0.05, 0.04, 0.02]]) * dice.uniform(0.6, 1.4, (len(soil), 1)), look("soil", 0))

world = bpy.data.worlds.new("sky")
scene.world, world.use_nodes = world, True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
lens = bpy.data.cameras.new("eye")
lens.type, lens.ortho_scale = "ORTHO", SIDE
camera = bpy.data.objects.new("eye", lens)
camera.location = (SIDE / 2, SIDE / 2, 3)
scene.collection.objects.link(camera)
scene.camera = camera
scene.render.engine = "CYCLES"
devices = bpy.context.preferences.addons["cycles"].preferences
devices.compute_device_type = "METAL"
devices.get_devices()
for device in devices.devices:
    device.use = device.type == "METAL"
scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = "GPU", 256, False
scene.render.resolution_x = scene.render.resolution_y = PIXELS * 2
scene.view_settings.view_transform = "Raw"
scene.render.image_settings.file_format, scene.render.image_settings.color_depth = "OPEN_EXR", "16"
raw = pathlib.Path(sys.argv[sys.argv.index("--") + 1]) if "--" in sys.argv else pathlib.Path(bpy.app.tempdir)
scene.render.filepath = str(raw / "lawn.exr")
bpy.ops.render.render(write_still=True)

image = bpy.data.images.load(scene.render.filepath)
light = np.array(image.pixels[:], np.float32).reshape(PIXELS, 2, PIXELS, 2, 4).mean((1, 3))[..., :3]
light /= light.mean((0, 1))
light = (light + light @ np.array([[0.3], [0.6], [0.1]])) / 2
# the slowest changes would show the repeat, and the survey knows them better.
soft = np.fft.rfft2(light, axes=(0, 1))
wave = np.hypot(np.fft.fftfreq(PIXELS)[:, None], np.fft.rfftfreq(PIXELS)) * PIXELS
soft *= np.clip(wave / 12, 0.15, 1)[..., None]
soft[0, 0] = PIXELS * PIXELS
light = np.fft.irfft2(soft, axes=(0, 1)) * MEAN
light = np.clip(light, 0, 1)
stored = np.where(light < 0.0031308, 12.92 * light, 1.055 * light ** (1 / 2.4) - 0.055)
picture = bpy.data.images.new("lawn", PIXELS, PIXELS)
picture.colorspace_settings.name = "Non-Color"
picture.pixels.foreach_set(np.concatenate([stored, np.ones((PIXELS, PIXELS, 1))], -1).astype(np.float32).ravel())
picture.file_format, picture.filepath_raw = "WEBP", str(out)
picture.save(quality=60)
print("lawn", len(faces), "faces", out.stat().st_size, "bytes", "spread", light.std((0, 1)).round(3), flush=True)
