# runs in blender: one bay of one storey for each kind of house front of a city, seen square to the wall.
#   blender -b -P tools/city/bays.py -- <folder> [pixels per bay] [samples]
# writes the light of an open sky on each bay, how far each point stands out of the wall, and what may be painted.
# tools/city/sheet.py packs them for deck/circuits/blocks.js, which finds the shadows of any sun from the depth.
import math, pathlib, random, sys
import bpy, numpy as np

args = sys.argv[sys.argv.index("--") + 1 :]
folder, size, samples = pathlib.Path(args[0]), int(args[1]) if len(args) > 1 else 256, int(args[2]) if len(args) > 2 else 96
W, COLS, GAP, DEEP = 3.2, 5, 11.2, 1.6
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# linear colour, and the mark: 1 the paint of the house, .75 its second paint, .5 stays, .25 a lamp at night, 0 glass.
paints = {
    "wall": ((0.80, 0.80, 0.80), 1.0), "trim": ((0.80, 0.80, 0.80), 0.75), "white": ((0.80, 0.79, 0.76), 0.5), "stone": ((0.56, 0.50, 0.41), 0.5),
    "iron": ((0.035, 0.038, 0.045), 0.5), "metal": ((0.42, 0.43, 0.44), 0.5), "wood": ((0.19, 0.10, 0.05), 0.5), "dark": ((0.02, 0.02, 0.022), 0.5),
    "lamp": ((0.85, 0.72, 0.52), 0.25), "curtain": ((0.52, 0.50, 0.46), 0.25), "glass": ((0.03, 0.04, 0.05), 0.0), "leaf": ((0.05, 0.10, 0.025), 0.5), "bloom": ((0.55, 0.06, 0.14), 0.5),
}
solids = {name: [] for name in paints}
luck = random.Random(5)


class Bay:
    """a bay stands three times in each direction, so that shadows and light come in from its neighbours."""

    def __init__(self, k):
        self.x, self.y = k % COLS * GAP, -(k // COLS) * GAP

    def box(self, paint, x, y, z, w, h, d, tip=0.0):
        c = np.array([[a * w / 2, b * h / 2, e * d / 2] for a in (-1, 1) for b in (-1, 1) for e in (-1, 1)])
        c = np.stack([c[:, 0], c[:, 1] * math.cos(tip) - c[:, 2] * math.sin(tip), c[:, 1] * math.sin(tip) + c[:, 2] * math.cos(tip)], 1)
        for i in (-W, 0, W):
            for j in (-W, 0, W):
                solids[paint].append(c + (self.x + x + i, self.y + y + j, z))

    def wall(self, *holes, paint="wall"):
        xs = sorted({0.0, W, *(v for x, _, w, _ in holes for v in (x - w / 2, x + w / 2))})
        for a, b in zip(xs, xs[1:]):
            spans = [(0.0, W)]
            for x, y, w, h in holes:
                if abs((a + b) / 2 - x) < w / 2:
                    spans = [s for lo, hi in spans for s in ((lo, min(hi, y)), (max(lo, y + h), hi)) if s[1] - s[0] > 1e-3]
            for lo, hi in spans:
                self.box(paint, (a + b) / 2, (lo + hi) / 2, -0.25, b - a, hi - lo, 0.5)

    def glazing(self, x, y, w, h, z=-0.24, bars=1, rows=1, frame="white", veil=0.4):
        self.box("glass", x, y + h / 2, z - 0.03, w, h, 0.02)
        for i in range(bars + 1):
            self.box(frame, x - w / 2 + w * i / bars, y + h / 2, z, 0.06, h, 0.05)
        for i in range(rows + 1):
            self.box(frame, x, y + h * i / rows, z, w, 0.06, 0.05)
        if veil:
            for s in (-1, 1):
                self.box("curtain", x + s * (w / 2 - veil * w / 4), y + h / 2, z - 0.012, veil * w / 2, h, 0.01)

    def rail(self, y, h=1.0, z=0.4, x=W / 2, w=W, step=0.12, bow=0.0):
        for up in (y + 0.06, y + h):
            self.box("iron", x, up, z, w, 0.045, 0.05)
        n = round(w / step)
        for i in range(n):
            self.box("iron", x - w / 2 + (i + 0.5) * w / n, y + h / 2, z + bow * (i % 2), 0.02, h, 0.02)

    def shutters(self, x, y, w, h):
        for s in (-1, 1):
            at = x + s * (w * 0.75 + 0.03)
            self.box("trim", at, y + h / 2, 0.03, w / 2, h, 0.03)
            for i in range(round(h / 0.11)):
                self.box("trim", at, y + 0.055 + i * 0.11, 0.055, w / 2 - 0.1, 0.085, 0.015, tip=-0.5)

    def surround(self, x, y, w, h, brow=True):
        for s in (-1, 1):
            self.box("white", x + s * (w / 2 + 0.09), y + h / 2, 0.02, 0.18, h, 0.06)
        self.box("white", x, y + h + 0.1, 0.03, w + 0.36, 0.2, 0.08)
        self.box("white", x, y - 0.05, 0.05, w + 0.4, 0.1, 0.18)
        if brow:
            self.box("white", x, y + h + 0.28, 0.14, w + 0.6, 0.1, 0.3)

    def awning(self, y=2.75, out=1.15, stripes=True):
        n = 12
        for i in range(n):
            self.box("trim" if i % 2 or not stripes else "white", (i + 0.5) * W / n, y - 0.26, out / 2, W / n, out * 1.1, 0.02, tip=1.12)
            self.box("trim" if i % 2 or not stripes else "white", (i + 0.5) * W / n, y - 0.62, out, W / n, 0.24, 0.02)

    def slab(self, y, out, paint="white", thick=0.24):
        self.box(paint, W / 2, y, out / 2, W, thick, out)


def bays():
    k = iter(range(COLS * 4))
    m = W / 2
    # 0 to 4: a house of the belle epoque. a window, a french window behind iron, a brow, closed shutters, a blank wall.
    b = Bay(next(k)); b.wall((m, 0.75, 1.15, 1.95)); b.glazing(m, 0.75, 1.15, 1.95, bars=2, rows=3); b.shutters(m, 0.75, 1.15, 1.95); b.box("white", m, 0.7, 0.06, 1.4, 0.1, 0.2)
    b = Bay(next(k)); b.wall((m, 0.14, 1.25, 2.5)); b.glazing(m, 0.14, 1.25, 2.5, bars=2, rows=3); b.shutters(m, 0.14, 1.25, 2.5); b.box("white", m, 0.06, 0.32, 2.5, 0.16, 0.64); b.rail(0.12, 0.95, 0.6, m, 2.4); [b.box("stone", m + s, -0.14, 0.22, 0.16, 0.3, 0.44) for s in (-0.9, 0.9)]
    b = Bay(next(k)); b.wall((m, 0.6, 1.25, 2.1)); b.glazing(m, 0.6, 1.25, 2.1, bars=2, rows=3, veil=0.7); b.surround(m, 0.6, 1.25, 2.1)
    b = Bay(next(k)); b.wall((m, 0.75, 1.15, 1.95)); b.box("trim", m, 1.72, -0.12, 1.15, 1.95, 0.03); [b.box("trim", m + s * 0.29, 0.8 + i * 0.11, -0.09, 0.5, 0.085, 0.015, tip=-0.5) for s in (-1, 1) for i in range(17)]; b.box("white", m, 0.7, 0.06, 1.4, 0.1, 0.2)
    b = Bay(next(k)); b.wall(); b.box("metal", 0.4, m, 0.07, 0.1, W, 0.1)
    # 5 to 9: a house of the last sixty years. balconies along the whole front with glass, with a parapet and with iron, a strip of windows, a wall of glass.
    b = Bay(next(k)); b.wall((m, 0.16, 2.7, 2.45)); b.glazing(m, 0.16, 2.7, 2.45, bars=3, frame="metal", veil=0.3); b.slab(0.0, 1.35); b.box("glass", m, 0.62, 1.3, W, 0.86, 0.02); b.box("metal", m, 1.08, 1.3, W, 0.05, 0.06); b.box("white", 0.0, m, 0.55, 0.14, W, 1.1)
    b = Bay(next(k)); b.wall((m, 0.16, 2.6, 2.4)); b.glazing(m, 0.16, 2.6, 2.4, bars=2, frame="white", veil=0.5); b.slab(0.0, 1.3); b.box("wall", m, 0.55, 1.24, W, 0.9, 0.12); b.box("white", m, 1.03, 1.24, W, 0.08, 0.2); [b.box("leaf" if luck.random() < 0.6 else "bloom", luck.uniform(0.2, W - 0.2), luck.uniform(0.9, 1.25), luck.uniform(1.2, 1.42), 0.16, 0.14, 0.14) for _ in range(46)]
    b = Bay(next(k)); b.wall((m, 0.16, 2.6, 2.4)); b.glazing(m, 0.16, 2.6, 2.4, bars=2, frame="white", veil=0.4); b.slab(0.0, 1.3); b.rail(0.12, 0.95, 1.24); [b.box("trim", (i + 0.5) * W / 8, 2.5, 0.6, W / 8, 1.25, 0.02, tip=1.2) for i in range(8)]
    b = Bay(next(k)); b.wall((m, 0.95, W, 1.65)); b.glazing(m, 0.95, W, 1.65, bars=2, frame="metal", veil=0.3); b.box("white", m, 0.9, 0.05, W, 0.09, 0.22)
    b = Bay(next(k)); b.box("glass", m, m, -0.1, W, W, 0.05); [b.box("metal", i * W / 2, m, 0.0, 0.07, W, 0.14) for i in range(2)]; b.box("metal", m, 0.0, 0.0, W, 0.1, 0.14); b.box("curtain", m, 2.75, -0.07, W, 0.55, 0.01)
    # 10 to 14: the ground floor. two shops, a cafe, a gate, an arch in rough stone.
    b = Bay(next(k)); b.wall((m, 0.0, 2.9, 2.8), paint="stone"); b.glazing(m, 0.35, 2.9, 2.3, z=-0.3, bars=2, frame="iron", veil=0); b.box("stone", m, 0.17, -0.1, 2.9, 0.34, 0.3); b.box("lamp", m, 1.9, -0.32, 2.5, 0.2, 0.02); b.box("lamp", 0.9, 1.1, -0.32, 0.5, 0.9, 0.02); b.box("lamp", 2.3, 1.0, -0.32, 0.4, 0.7, 0.02); b.awning(stripes=False)
    b = Bay(next(k)); b.wall((m, 0.0, 2.7, 2.6)); b.glazing(1.15, 0.0, 1.0, 2.6, z=-0.3, bars=1, frame="metal", veil=0); b.glazing(2.3, 0.4, 1.3, 2.2, z=-0.2, bars=1, frame="metal", veil=0); b.box("lamp", 2.3, 1.2, -0.23, 0.7, 0.9, 0.01); b.box("trim", m, 2.88, 0.08, 2.9, 0.4, 0.14); b.box("white", m, 2.88, 0.155, 1.6, 0.13, 0.01)
    b = Bay(next(k)); b.wall((m, 0.0, 2.8, 2.7)); b.box("dark", m, 1.35, -1.2, 2.8, 2.7, 0.1); b.box("lamp", m, 2.2, -1.12, 2.4, 0.18, 0.02); [(b.box("wood", x, 0.72, 0.5, 0.62, 0.05, 0.62), b.box("iron", x, 0.36, 0.5, 0.06, 0.7, 0.06), b.box("white", x + 0.45, 0.6, 0.55, 0.05, 0.8, 0.4)) for x in (0.7, 2.2)]; b.awning(out=1.45)
    b = Bay(next(k)); b.wall((m, 0.0, 2.6, 2.6)); [b.box("metal", m, 0.06 + i * 0.12, -0.2, 2.6, 0.1, 0.04, tip=-0.25) for i in range(22)]
    b = Bay(next(k)); b.wall((m, 0.0, 1.9, 2.5), paint="stone"); b.box("dark", m, 1.25, -1.0, 1.9, 2.5, 0.1); b.box("wood", m, 1.1, -0.45, 1.8, 2.2, 0.08); [b.box("stone", m, i * 0.4 + 0.2, 0.05, W, 0.36, 0.06) for i in (6, 7)]; [b.box("stone", s, i * 0.4 + 0.2, 0.05, 0.6, 0.36, 0.06) for i in range(6) for s in (0.3, W - 0.3)]
    # 15 to 19: rough stone, a balustrade in front of the sky, a cornice, plain plaster, a flat roof with its gravel.
    b = Bay(next(k)); y = 0
    for _ in range(8):
        x = luck.uniform(-0.6, 0)
        while x < W - 0.01:
            w = min(luck.uniform(0.4, 0.95), W - x) if x > 0 else luck.uniform(0.6, 1.1)
            b.box("stone", x + w / 2, y + 0.2, luck.uniform(-0.05, 0.03) - 0.1, w - 0.02, 0.38, 0.2); x += w
        y += 0.4
    b.box("dark", m, m, -0.16, W, W, 0.05)
    b = Bay(next(k)); b.wall(); b.box("white", m, 0.12, 0.12, W, 0.24, 0.3); b.box("white", m, 2.2, 0.12, W, 0.24, 0.34); [b.box("white", (i + 0.5) * W / 9, 1.2, 0.1, 0.16, 1.8, 0.16) for i in range(9)]
    b = Bay(next(k)); b.wall(); [b.box("white", m, y, d / 2, W, 0.3, d) for y, d in ((0.4, 0.12), (1.4, 0.25), (2.7, 0.7), (3.0, 0.85))]; [b.box("white", (i + 0.5) * W / 6, 2.3, 0.25, 0.2, 0.5, 0.5) for i in range(6)]
    b = Bay(next(k)); b.wall()
    b = Bay(next(k)); b.wall(paint="stone"); [b.box("stone", luck.uniform(0, W), luck.uniform(0, W), 0, s, s, 0.05) for s in (luck.uniform(0.03, 0.08) for _ in range(900))]


bays()
cube = np.array([[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]])
nodes_of = {}
for name, corners in solids.items():
    place = np.concatenate(corners)
    faces = (cube[None] + np.arange(len(corners))[:, None, None] * 8).reshape(-1, 4)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(place.tolist(), [], faces.tolist())
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, link = m.node_tree.nodes, m.node_tree.links
    n.clear()
    end, matt, flat, at, cut, deep = (n.new("ShaderNode" + kind) for kind in ("OutputMaterial", "BsdfDiffuse", "Emission", "NewGeometry", "SeparateXYZ", "MapRange"))
    matt.inputs[0].default_value = (*paints[name][0], 1)
    deep.inputs[1].default_value, deep.inputs[2].default_value = -DEEP, DEEP
    link.new(at.outputs["Position"], cut.inputs[0])
    link.new(cut.outputs[2], deep.inputs[0])
    if name in ("wall", "stone", "trim"):
        # rain and hands leave soft stains.
        noise, stain, mix = n.new("ShaderNodeTexNoise"), n.new("ShaderNodeMapRange"), n.new("ShaderNodeVectorMath")
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 2.4, 8
        stain.inputs[3].default_value, stain.inputs[4].default_value = 0.82, 1.12
        mix.operation = "SCALE"
        mix.inputs[0].default_value = paints[name][0]
        link.new(at.outputs["Position"], noise.inputs["Vector"])
        link.new(noise.outputs[0], stain.inputs[0])
        link.new(stain.outputs[0], mix.inputs["Scale"])
        link.new(mix.outputs[0], matt.inputs[0])
    link.new(matt.outputs[0], end.inputs[0])
    nodes_of[name] = (link, end, matt, flat, deep)
    mesh.materials.append(m)
    scene.collection.objects.link(bpy.data.objects.new(name, mesh))

world = bpy.data.worlds.new("sky")
scene.world = world
world.use_nodes = True
lens = bpy.data.cameras.new("eye")
lens.type = "ORTHO"
eye = bpy.data.objects.new("eye", lens)
scene.collection.objects.link(eye)
scene.camera = eye
rows = 4
lens.ortho_scale = COLS * GAP
eye.location = (COLS * GAP / 2 - (GAP - W) / 2, -(rows - 1) * GAP + rows * GAP / 2 - (GAP - W) / 2, 20)
scene.render.resolution_x, scene.render.resolution_y = (round(n * GAP * size / W) for n in (COLS, rows))
scene.render.engine = "CYCLES"
devices = bpy.context.preferences.addons["cycles"].preferences
devices.compute_device_type = "METAL"
devices.get_devices()
for d in devices.devices:
    d.use = d.type == "METAL"
scene.cycles.device = "GPU"
scene.render.image_settings.file_format = "OPEN_EXR"
scene.view_settings.view_transform = "Raw"


def draw(name, count):
    scene.cycles.samples = count
    scene.cycles.use_denoising = count > 16
    scene.render.filepath = str(folder / f"{name}.exr")
    bpy.ops.render.render(write_still=True)


world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
draw("sky", samples)
for name, (link, end, matt, flat, deep) in nodes_of.items():
    link.new(flat.outputs[0], end.inputs[0])
    flat.inputs[0].default_value = (paints[name][1],) * 3 + (1,)
draw("mark", 8)
for link, end, matt, flat, deep in nodes_of.values():
    link.new(deep.outputs[0], flat.inputs[0])
draw("depth", 8)
