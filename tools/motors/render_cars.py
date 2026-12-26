"""Render two preview views of each source car model for orientation checks.

  blender --background --factory-startup --offline-mode --python \
      tools/motors/render_cars.py -- <name> <name> ...

Writes /Volumes/Exact/cache/tmp/cars-views/<name>-<view>.png.
"""

import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SRC = HERE / "cars" / "cars-characters"
OUT = Path("/Volumes/Exact/cache/tmp/cars-views")

SOURCES = {
    "doc-hudson": ("glb", "doc-hudson/doc_hudson.glb"),
    "fillmore": ("glb", "fillmore/fillmore.glb"),
    "guido": ("glb", "guido/guido.glb"),
    "larry-rv": ("glb", "larry-rv/larry-rv.glb"),
    "leak-less-52": ("glb", "leak-less-52/leak-less-52.glb"),
    "piston-cup-pack-2": ("glb", "piston-cup-pack-2/piston-cup-racers-pack-2.glb"),
    "rpm-64": ("glb", "rpm-64/rpm-64.glb"),
    "sally": ("glb", "sally/sally.glb"),
    "sarge": ("glb", "sarge/sarge.glb"),
    "bobby-swift": ("gltf", "bobby-swift/bobby-swift-gltf/scene.gltf"),
    "cruz-ramirez": ("gltf", "cruz-ramirez/cruz-ramirez-gltf/scene.gltf"),
    "dj": ("gltf", "dj/dj-gltf/scene.gltf"),
    "jackson-storm": ("gltf", "jackson-storm/jackson-storm-gltf/scene.gltf"),
    "shu-todoroki": ("gltf", "shu-todoroki/shu-todoroki-gltf/scene.gltf"),
    "snot-rod": ("gltf", "snot-rod/snot-rod-gltf/scene.gltf"),
    "wingo": ("gltf", "wingo/wingo-gltf/scene.gltf"),
    "tow-mater": ("blend", "tow-mater/TOW MATER from CARS/mater pose.blend"),
}

VIEWS = {
    "ne": (45, 18),  # camera from +x+y quadrant, looking at origin
    "sw": (-135, 18),
    "top": (45, 75),
}


def import_model(kind, path):
    if kind == "blend":
        bpy.ops.wm.open_mainfile(filepath=str(path))
    elif kind in ("glb", "gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif kind == "dae":
        bpy.ops.wm.collada_import(filepath=str(path))
    else:
        raise RuntimeError(kind)


def bbox_all():
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def render(name):
    import math

    bpy.ops.wm.read_factory_settings(use_empty=True)
    if name.startswith("out/"):
        # a converted deck glb
        bpy.ops.import_scene.gltf(filepath=str(HERE.parents[1] / "deck" / f"{name[4:]}.glb"))
        name = "out-" + name[4:]
    elif name in SOURCES:
        kind, rel = SOURCES[name]
        import_model(kind, SRC / rel)
    else:
        raise RuntimeError(f"unknown model {name}")
    lo, hi = bbox_all()
    center = (lo + hi) / 2
    span = max(hi - lo)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 4
    sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    bpy.context.collection.objects.link(sun)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.show_cavity = True
    scene.display.shading.cavity_type = "WORLD"
    scene.render.resolution_x = 640
    scene.render.resolution_y = 480
    scene.render.film_transparent = False
    scene.world = bpy.data.worlds.new("W")
    scene.world.color = (0.85, 0.87, 0.9)
    for view, (az, el) in VIEWS.items():
        a, e = math.radians(az), math.radians(el)
        d = span * 1.6
        cam.location = center + Vector((d * math.cos(a) * math.cos(e), d * math.sin(a) * math.cos(e), d * math.sin(e)))
        direction = center - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(OUT / f"{name}-{view}.png")
        bpy.ops.render.render(write_still=True)


OUT.mkdir(parents=True, exist_ok=True)
names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else list(SOURCES)
for name in names:
    try:
        render(name)
        print("###", name, "done")
    except Exception as e:
        print("###", name, "FAILED", e)
