# runs in blender: draws plants from all sides, once under an open sky and once in
# the sun of a circuit. each circuit has one sun, so its light is in the picture.
#   blender -b -P tools/flora/draw.py -- <folder> <bearing of the sun> <height of the sun> <kinds> [views] [pixels] [samples]
import math, pathlib, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bpy, numpy as np
from mathutils import Vector
import grow

words = sys.argv[sys.argv.index("--") + 1:]
folder, bearing, height = pathlib.Path(words[0]), math.radians(float(words[1])), math.radians(float(words[2]))
names, views, tall, samples = words[3].split(","), *(int(v) for v in (words[4:] + ["8", "320", "64"][len(words) - 4:]))
folder.mkdir(parents=True, exist_ok=True)
start = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def material(name, glow):
    """a leaf lets a part of the light through, wood does not."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    end, matt, thin, mix, tint = (nodes.new(f"ShaderNode{n}") for n in ("OutputMaterial", "BsdfDiffuse", "BsdfTranslucent", "MixShader", "Attribute"))
    tint.attribute_name = "tint"
    links.new(tint.outputs["Color"], matt.inputs[0])
    if glow:
        warm = nodes.new("ShaderNodeVectorMath"); warm.operation = "MULTIPLY"; warm.inputs[1].default_value = (1.5, 1.7, 0.7)
        links.new(tint.outputs["Color"], warm.inputs[0]); links.new(warm.outputs[0], thin.inputs[0])
        mix.inputs[0].default_value = glow
        links.new(matt.outputs[0], mix.inputs[1]); links.new(thin.outputs[0], mix.inputs[2]); links.new(mix.outputs[0], end.inputs[0])
    else:
        # bark: plates and cracks along the trunk.
        place, stretch, noise, ramp, paint, bump = (nodes.new(f"ShaderNode{n}") for n in ("NewGeometry", "VectorMath", "TexVoronoi", "MapRange", "VectorMath", "Bump"))
        stretch.operation = "MULTIPLY"; stretch.inputs[1].default_value = (9, 9, 3.2); paint.operation = "SCALE"
        noise.feature = "DISTANCE_TO_EDGE"
        ramp.inputs[1].default_value, ramp.inputs[2].default_value, ramp.inputs[3].default_value, ramp.inputs[4].default_value = 0.0, 0.28, 0.35, 1.35
        links.new(place.outputs["Position"], stretch.inputs[0]); links.new(stretch.outputs[0], noise.inputs["Vector"]); links.new(noise.outputs[0], ramp.inputs[0])
        links.new(tint.outputs["Color"], paint.inputs[0]); links.new(ramp.outputs[0], paint.inputs["Scale"]); links.new(paint.outputs[0], matt.inputs[0])
        bump.inputs["Distance"].default_value = 0.05; links.new(ramp.outputs[0], bump.inputs["Height"]); links.new(bump.outputs[0], matt.inputs["Normal"])
        links.new(matt.outputs[0], end.inputs[0])
    return m

leaf, wood = material("leaf", 0.40), material("wood", 0)

def solid(name, faces, tints, look):
    mesh = bpy.data.meshes.new(name)
    count = len(faces)
    mesh.vertices.add(count * 4); mesh.vertices.foreach_set("co", faces.astype(np.float32).ravel())
    mesh.loops.add(count * 4); mesh.loops.foreach_set("vertex_index", np.arange(count * 4, dtype=np.int32))
    mesh.polygons.add(count); mesh.polygons.foreach_set("loop_start", np.arange(0, count * 4, 4, dtype=np.int32)); mesh.polygons.foreach_set("loop_total", np.full(count, 4, np.int32))
    layer = mesh.attributes.new("tint", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", np.repeat(np.concatenate([tints, np.ones((count, 1))], 1), 4, 0).astype(np.float32).ravel())
    mesh.update(); mesh.materials.append(look)
    thing = bpy.data.objects.new(name, mesh); scene.collection.objects.link(thing)
    return thing

lamp = bpy.data.lights.new("sun", "SUN"); lamp.angle = math.radians(0.8); lamp.energy = 0
sun = bpy.data.objects.new("sun", lamp); scene.collection.objects.link(sun)
sun.rotation_euler = Vector((math.sin(bearing) * math.cos(height), math.cos(bearing) * math.cos(height), math.sin(height))).to_track_quat("Z", "Y").to_euler()
# an open sky of one, and ground that sends a third of it back.
world = bpy.data.worlds.new("sky"); scene.world = world; world.use_nodes = True
nodes, links = world.node_tree.nodes, world.node_tree.links
back, where, part, ramp = nodes["Background"], nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeSeparateXYZ"), nodes.new("ShaderNodeMapRange")
ramp.inputs[1].default_value, ramp.inputs[2].default_value, ramp.inputs[3].default_value, ramp.inputs[4].default_value = -0.02, 0.02, 0.30, 1.0
links.new(where.outputs["Generated"], part.inputs[0]); links.new(part.outputs[2], ramp.inputs[0]); links.new(ramp.outputs[0], back.inputs[0])
lens = bpy.data.cameras.new("eye"); lens.type = "ORTHO"; lens.clip_end = 400
camera = bpy.data.objects.new("eye", lens); scene.collection.objects.link(camera); scene.camera = camera
scene.render.engine = "CYCLES"; scene.render.film_transparent = True
devices = bpy.context.preferences.addons["cycles"].preferences
devices.compute_device_type = "METAL"; devices.get_devices()
for d in devices.devices: d.use = d.type == "METAL"
scene.cycles.device = "GPU"; scene.cycles.use_denoising = False; scene.cycles.samples = samples
scene.cycles.max_bounces = scene.cycles.diffuse_bounces = scene.cycles.transmission_bounces = 5
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "OPEN_EXR"; scene.render.image_settings.color_mode = "RGBA"; scene.render.image_settings.color_depth = "16"
scene.view_settings.view_transform = "Raw"

for name in names:
    plant = grow.kinds[name]()
    parts = [solid("leaves", *grow.faces(plant), leaf)]
    bark = plant.wood(14)
    if len(bark[0]): parts.append(solid("wood", bark[0], bark[1], wood))
    place = np.concatenate([np.concatenate([v for v in (grow.faces(plant)[0].reshape(-1, 3), bark[0].reshape(-1, 3))])])
    # one frame for all views: as wide as the widest, and the ground is its lower edge.
    half, high = float(np.hypot(place[:, 0], place[:, 1]).max()) * 1.02, float(place[:, 2].max()) * 1.01
    scale = tall / high
    scene.render.resolution_x, scene.render.resolution_y = 2 * round(half * scale), tall
    lens.ortho_scale = max(2 * half, high)
    for view in range(views):
        a = bearing + view * 2 * math.pi / views
        camera.location = (math.sin(a) * 150, math.cos(a) * 150, high / 2)
        camera.rotation_euler = (math.pi / 2, 0, math.pi - a)
        for light in ("sky", "sun"):
            lamp.energy, back.inputs[1].default_value = (0, 1) if light == "sky" else (math.pi, 0)
            scene.render.filepath = str(folder / f"{name}-{view}-{light}.exr")
            bpy.ops.render.render(write_still=True)
    np.save(folder / f"{name}.npy", np.array([half, high, plant.height]))
    print(f"{time.time() - start:6.1f}s drew {name}: {len(parts[0].data.polygons)} leaves", flush=True)
    for part_ in parts: bpy.data.objects.remove(part_, do_unlink=True)
