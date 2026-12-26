"""Dump the structure of every unpacked Cars source model.

  blender --background --factory-startup --python tools/motors/inspect_cars.py
"""

from pathlib import Path
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
SRC = HERE / "cars" / "cars-characters"

MODELS = {
    # warehouse glbs
    "doc-hudson": "doc-hudson/doc_hudson.glb",
    "fillmore": "fillmore/fillmore.glb",
    "guido": "guido/guido.glb",
    "larry-rv": "larry-rv/larry-rv.glb",
    "leak-less-52": "leak-less-52/leak-less-52.glb",
    "piston-cup-pack-2": "piston-cup-pack-2/piston-cup-racers-pack-2.glb",
    "rpm-64": "rpm-64/rpm-64.glb",
    "sally": "sally/sally.glb",
    "sarge": "sarge/sarge.glb",
    # sketchfab gltf downloads
    "bobby-swift": "bobby-swift/bobby-swift-gltf/scene.gltf",
    "cruz-ramirez": "cruz-ramirez/cruz-ramirez-gltf/scene.gltf",
    "dj": "dj/dj-gltf/scene.gltf",
    "jackson-storm": "jackson-storm/jackson-storm-gltf/scene.gltf",
    "shu-todoroki": "shu-todoroki/shu-todoroki-gltf/scene.gltf",
    "snot-rod": "snot-rod/snot-rod-gltf/scene.gltf",
    "wingo": "wingo/wingo-gltf/scene.gltf",
    # blender files
    "tow-mater": "tow-mater/TOW MATER from CARS/mater pose.blend",
    "mcqueen-lowpoly": "lightning-mcqueen-lowpoly/Low Poly Lightning McQueen/low poly Lightneng McQueen.blend",
    # cruz has a source glb too
    "cruz-ramirez-src": "cruz-ramirez/cruz-ramirez-source/source/Cruz_Ramirez.glb",
    "wingo-src": "wingo/wingo-source/source/wingo_toy_car.glb",
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def tex_of(mat):
    if not mat or not mat.use_nodes:
        return "-"
    for n in mat.node_tree.nodes:
        if n.type == "TEX_IMAGE" and n.image:
            return n.image.name
    return "plain"


def describe(o, depth, out):
    ind = "  " * depth
    if o.type == "MESH":
        m = o.data
        mats = "+".join(f"{mat.name if mat else '?'}({tex_of(mat)})" for mat in m.materials) or "none"
        d = [round(v, 3) for v in o.dimensions]
        out.append(f"{ind}{o.name} MESH tris={len(m.loop_triangles)} dims={d} mats={mats}")
    else:
        out.append(f"{ind}{o.name} {o.type}")
    for c in sorted(o.children, key=lambda x: x.name):
        describe(c, depth + 1, out)


for name, rel in MODELS.items():
    p = SRC / rel
    if not p.exists():
        print(f"\n### {name}: MISSING {rel}")
        continue
    reset()
    try:
        if p.suffix == ".blend":
            bpy.ops.wm.open_mainfile(filepath=str(p))
        elif p.suffix == ".glb" or p.suffix == ".gltf":
            bpy.ops.import_scene.gltf(filepath=str(p))
    except Exception as e:
        print(f"\n### {name}: IMPORT FAILED {e}")
        continue
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            for c in o.bound_box:
                w = o.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
    print(f"\n### {name} ({rel})")
    print(f"world dims {[round(hi[i]-lo[i],3) for i in range(3)]}  meshes {sum(1 for o in bpy.context.scene.objects if o.type=='MESH')}  tris {sum(len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type=='MESH')}")
    out = []
    for o in sorted(bpy.context.scene.objects, key=lambda x: x.name):
        if not o.parent:
            describe(o, 0, out)
    for line in out[:80]:
        print(line)
    if len(out) > 80:
        print(f"  ... {len(out)-80} more objects")
