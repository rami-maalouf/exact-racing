# runs in blender: draws the far coast from the middle of the circuit, with the sun and the sky apart.
#   blender -b -P tools/coast/far_render.py -- <COAST_DATA> <strip> [pixels per degree] [samples]
import math, pathlib, sys, time
import bpy, numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from strips import strips

given = sys.argv[sys.argv.index("--") + 1:]
folder, name, fine, samples = pathlib.Path(given[0]), given[1], int((given + ["36"])[2]), int((given[2:] + ["200", "200"])[1])
strip = strips[name]
eye, (west, east), (low, high), (near, far) = strip["eye"], strip["bearing"], strip["rise"], strip["reach"]
start = time.time()
say = lambda *words: print(f"{time.time() - start:6.1f}s", *words, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def surface(name, place, faces, colour=None, marks=None, material=None):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(place)); mesh.vertices.foreach_set("co", place.astype(np.float32).ravel())
    mesh.loops.add(faces.size); mesh.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype=np.int32))
    mesh.polygons.foreach_set("loop_total", np.full(len(faces), 4, np.int32))
    mesh.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    for key, value in (("tone", colour), ("kind", marks)):
        if value is None: continue
        layer = mesh.attributes.new(key, "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.concatenate([value, np.ones((len(value), 1), np.float32)], 1).astype(np.float32).ravel())
    mesh.update(); mesh.validate()
    thing = bpy.data.objects.new(name, mesh)
    mesh.materials.append(material)
    scene.collection.objects.link(thing)
    return thing

def quads(rows, cols, keep):
    a = np.arange(rows * cols).reshape(rows, cols)
    f = np.stack([a[1:, :-1], a[1:, 1:], a[:-1, 1:], a[:-1, :-1]], -1).reshape(-1, 4)
    return f[(keep[1:, :-1] & keep[1:, 1:] & keep[:-1, 1:] & keep[:-1, :-1]).reshape(-1)]

def land_material():
    """photo colours on the ground. steep ground shows layered rock, and steep houses show plaster."""
    m = bpy.data.materials.new("land"); m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    def add(kind, **values):
        n = nodes.new(kind)
        for key, value in values.items(): setattr(n, key, value)
        return n
    def math_(op, a, b=None, c=None):
        n = add("ShaderNodeMath", operation=op)
        for slot, v in zip(n.inputs, (a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): slot.default_value = v
            else: links.new(v, slot)
        return n.outputs[0]
    def mix(f, a, b):
        n = add("ShaderNodeMix", data_type="RGBA")
        links.new(f, n.inputs[0]) if not isinstance(f, (int, float)) else setattr(n.inputs[0], "default_value", f)
        for slot, v in ((n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, tuple): slot.default_value = (*v, 1)
            else: links.new(v, slot)
        return n.outputs[2]
    def noise(vector, scale, detail=6, rough=0.55):
        n = add("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail; n.inputs["Roughness"].default_value = rough
        links.new(vector, n.inputs["Vector"]); return n.outputs[0]
    def step(a, b, v):
        n = add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP"); n.inputs[1].default_value = a; n.inputs[2].default_value = b; links.new(v, n.inputs[0]); return n.outputs[0]
    tone, kind = add("ShaderNodeAttribute", attribute_name="tone"), add("ShaderNodeAttribute", attribute_name="kind")
    place, split = add("ShaderNodeNewGeometry"), add("ShaderNodeSeparateXYZ")
    links.new(place.outputs["Position"], split.inputs[0])
    face = add("ShaderNodeSeparateXYZ"); links.new(place.outputs["Normal"], face.inputs[0])
    marks = add("ShaderNodeSeparateColor"); links.new(kind.outputs["Color"], marks.inputs[0])
    steep = step(0.80, 0.52, face.outputs[2])
    # layers: noise that is wide along the ground and thin in height, bent by a slow wave.
    bend = math_("MULTIPLY", noise(place.outputs["Position"], 0.004, 3), 46)
    level = math_("ADD", split.outputs[2], bend)
    layer = add("ShaderNodeCombineXYZ")
    links.new(math_("MULTIPLY", split.outputs[0], 0.012), layer.inputs[0]); links.new(math_("MULTIPLY", split.outputs[1], 0.012), layer.inputs[1]); links.new(math_("MULTIPLY", level, 0.16), layer.inputs[2])
    bands = noise(layer.outputs[0], 1.0, 5, 0.62)
    crack = add("ShaderNodeCombineXYZ")
    links.new(math_("MULTIPLY", split.outputs[0], 0.075), crack.inputs[0]); links.new(math_("MULTIPLY", split.outputs[1], 0.075), crack.inputs[1]); links.new(math_("MULTIPLY", split.outputs[2], 0.012), crack.inputs[2])
    cracks = noise(crack.outputs[0], 1.0, 6, 0.6)
    stone = mix(step(0.40, 0.62, bands), (0.300, 0.170, 0.088), (0.560, 0.385, 0.225))
    stone = mix(step(0.60, 0.74, bands), stone, (0.660, 0.500, 0.330))
    stone = mix(math_("MULTIPLY", step(0.52, 0.34, cracks), 0.55), stone, (0.190, 0.120, 0.074))
    # houses: one plaster colour for each place of about ten metres.
    lot = add("ShaderNodeTexVoronoi", distance="CHEBYCHEV"); lot.inputs["Scale"].default_value = 0.085; links.new(place.outputs["Position"], lot.inputs["Vector"])
    ramp = add("ShaderNodeValToRGB"); ramp.color_ramp.interpolation = "CONSTANT"
    tones = [(0.0, (0.72, 0.60, 0.43)), (0.30, (0.66, 0.44, 0.22)), (0.50, (0.66, 0.38, 0.27)), (0.66, (0.78, 0.72, 0.62)), (0.84, (0.60, 0.50, 0.38))]
    for i, (at, c) in enumerate(tones):
        spot = ramp.color_ramp.elements[i] if i < 2 else ramp.color_ramp.elements.new(at)
        spot.position, spot.color = at, (*c, 1)
    hue = add("ShaderNodeSeparateColor"); links.new(lot.outputs["Color"], hue.inputs[0]); links.new(hue.outputs[0], ramp.inputs[0])
    built = step(0.25, 0.6, marks.outputs[0])
    bare = math_("MULTIPLY", steep, math_("SUBTRACT", 1.0, step(0.3, 0.8, marks.outputs[2])))
    ground = mix(bare, tone.outputs["Color"], stone)
    walls = mix(step(0.72, 0.5, face.outputs[2]), tone.outputs["Color"], ramp.outputs[0])
    final = mix(built, ground, walls)
    shader, end = add("ShaderNodeBsdfDiffuse"), add("ShaderNodeOutputMaterial")
    links.new(final, shader.inputs[0])
    bump = add("ShaderNodeBump"); bump.inputs["Strength"].default_value = 0.75; bump.inputs["Distance"].default_value = 2.4
    links.new(math_("MULTIPLY", math_("ADD", bands, cracks), bare), bump.inputs["Height"]); links.new(bump.outputs[0], shader.inputs["Normal"])
    links.new(shader.outputs[0], end.inputs[0])
    return m

paint = land_material()
points = 0
for f in sorted((folder / "dressed").glob("*.npz"), key=lambda p: int(p.stem)):
    with np.load(f) as d:
        if int(d["piece"]) != strip["piece"]: continue
        place, colour, marks, wide = d["place"], d["colour"], d["marks"], d["wide"]
    rows, cols = wide.shape
    faces = quads(rows, cols, wide)
    if not len(faces): continue
    used, faces = np.unique(faces, return_inverse=True)
    surface(f.stem, place.reshape(-1, 3)[used], faces.reshape(-1, 4), colour.reshape(-1, 3)[used], marks.reshape(-1, 3)[used], paint)
    points += len(used)
say("land", round(points / 1e6, 2), "million points")
# the land that nobody sees still throws its shadow.
with np.load(folder / "rest.npz") as d: h, x, bare = d["h"], d["x"], d["bare"]
X, Y = np.meshgrid(x, -x)
plain = bpy.data.materials.new("rest"); plain.use_nodes = True
surface("rest", np.stack([X, Y, h], -1).reshape(-1, 3), quads(*h.shape, bare), material=plain).visible_camera = False

# light: a white surface that faces the sun gives one, and one under the open sky gives one.
bearing, height = math.radians(243), math.radians(16)
lamp = bpy.data.lights.new("sun", "SUN"); lamp.energy = math.pi; lamp.angle = math.radians(0.6)
sun = bpy.data.objects.new("sun", lamp); scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(90) - height, 0, math.radians(180) - bearing)
world = bpy.data.worlds.new("sky"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)

lens = bpy.data.cameras.new("eye"); camera = bpy.data.objects.new("eye", lens); scene.collection.objects.link(camera); scene.camera = camera
lens.type = "PANO"
panorama = lens if hasattr(lens, "panorama_type") else lens.cycles
panorama.panorama_type = "EQUIRECTANGULAR"
panorama.latitude_min, panorama.latitude_max = math.radians(low), math.radians(high)
panorama.longitude_min, panorama.longitude_max = math.radians(-(east - west) / 2), math.radians((east - west) / 2)
camera.location = (eye[0] - 261, 36 - eye[1], 2.0)
camera.rotation_euler = (math.radians(90), 0, -math.radians((east + west) / 2))
# a strip holds only the land between two distances, so a far ridge is whole behind a near one.
lens.clip_start, lens.clip_end = near, far

scene.render.engine = "CYCLES"
devices = bpy.context.preferences.addons["cycles"].preferences
devices.compute_device_type = "METAL"; devices.get_devices()
for d in devices.devices: d.use = d.type == "METAL"
scene.cycles.device = "GPU"; scene.cycles.samples = samples; scene.cycles.use_denoising = False
scene.cycles.max_bounces = 3; scene.cycles.diffuse_bounces = 2
scene.render.film_transparent = True
scene.render.resolution_x, scene.render.resolution_y = round((east - west) * fine), round((high - low) * fine)
scene.render.image_settings.file_format = "OPEN_EXR"; scene.render.image_settings.color_mode = "RGBA"; scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Raw"
sky = world.node_tree.nodes["Background"].inputs[1]
for hour, beam, dome in (("sun", math.pi, 0.0), ("sky", 0.0, 1.0)):
    lamp.energy, sky.default_value = beam, dome
    scene.render.filepath = str(folder / f"far-{name}-{hour}.exr")
    bpy.ops.render.render(write_still=True)
    say("drew", name, "in the light of the", hour, scene.render.resolution_x, "x", scene.render.resolution_y)

