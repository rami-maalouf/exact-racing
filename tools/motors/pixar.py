"""Package a Pixar Cars character model as a game-ready glb.

Generalises mcqueen.py for the mixed sources in cars-characters/
(Sketchfab glTF zips, 3D Warehouse glbs, one rigged blend). Run:

  blender --background --factory-startup --offline-mode --python \
      tools/motors/pixar.py -- <name> [<name> ...]

Each entry below carries what a human learns from tools/motors/inspect_cars.py
and tools/motors/render_cars.py: the nose/up fix (rotations to bring the
nose to blender -y and the roof to +z), the real-world length to scale to,
object-name patterns for wheel holders, eye meshes and glass meshes, and
source junk (ground planes, light rigs, armatures) to delete.
"""

import math
import os
import re
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = Path(os.environ.get("CARS_SOURCE", HERE / "cars" / "cars-characters"))
sys.path.insert(0, str(HERE))

from lenses import add_lenses

# finish values shared with mcqueen.py for the canon materials every glb
# must have: Paint, Glass, Driver on the shell and Rubber, Rim,
# Metal under the wheel pivots.
FINISH = {
    "Paint": (0.26, 0.46, 0.85),
    "Driver": (0.3, 0.1, 0.4),
    "Trim": (0.42, 0.27, 0),
    "Metal": (0.235, 0.72, 0),
    "Rubber": (0.75, 0.02, 0),
    "Rim": (0.31, 0.61, 0),
    "Glass": (0.42, 0.27, 0),
    "Cockpit": (0.51, 0.09, 0),
}

# name patterns that mark a mesh as tyre sidewall / tread under a pivot.
TYRE_HINT = re.compile(r"tyre|tire|rubber|reifen", re.I)
RIM_HINT = re.compile(r"rim|felge|wheel|hub|cerchio|bulloni|alloy", re.I)


def car(kind, src, yaw=0, pitch=0, roll=0, length=None, width=None,
        drop=(), wheels=(), wheel_split=(), eyes=(), glass=(), paint=None,
        decimate=None, ground_offset=0.0, pick=None,
        wheel_bisect=False, wheel_xcut=False, wheel_min_frac=0.0, track=None,
        lenses=None, decals=()):
    return dict(kind=kind, src=src, rot=(roll, pitch, yaw), length=length, width=width,
                drop=drop, wheels=wheels, wheel_split=wheel_split, eyes=eyes, glass=glass,
                paint=paint, decimate=decimate,
                ground_offset=ground_offset, pick=pick,
                wheel_bisect=wheel_bisect, wheel_xcut=wheel_xcut,
                wheel_min_frac=wheel_min_frac, track=track,
                lenses=lenses or {}, decals=decals)


# rotations are euler degrees about blender x,y,z applied in that order.
# the car must end with nose toward -y, roof toward +z, left flank +x.
MODELS = {
    # ---------------- Sketchfab glTF, textured ----------------
    "jackson-storm": car("gltf", "jackson-storm/jackson-storm-gltf/scene.gltf",
        length=5.06,
        wheels=[r"90 Reifen", r"91 Felge"],
        glass=[r"Scheiben"],
        lenses=dict(polys=[[  # the boomerang, without its clear corner
            (-0.945, 1.108), (-0.565, 0.922), (-0.590, 0.905), (-0.700, 0.932), (-0.895, 1.000),
            (-0.910, 1.020), (-0.965, 1.020), (-0.960, 0.970), (-0.938, 0.905), (-0.970, 0.840),
            (-1.000, 0.785), (-1.062, 0.755), (-1.020, 0.900), (-0.985, 1.000), (-0.965, 1.060)]]),
    ),
    "cruz-ramirez": car("gltf", "cruz-ramirez/cruz-ramirez-gltf/scene.gltf",
        length=4.49,
        lenses=dict(polys=[[
            (-0.903, 1.162), (-0.898, 1.195), (-0.883, 1.222), (-0.850, 1.229), (-0.755, 1.235),
            (-0.735, 1.245), (-0.675, 1.250), (-0.600, 1.253), (-0.560, 1.225), (-0.525, 1.200),
            (-0.499, 1.185), (-0.502, 1.173), (-0.600, 1.167), (-0.770, 1.164)]]),
    ),
    "dj": car("gltf", "dj/dj-gltf/scene.gltf",
        length=3.94,
        drop=[r"Plane_21|flame"],  # road diorama; flames for now
        wheel_split=[r"^Object_4[39]$", r"^Object_37$", r"^Object_49$"],
        lenses=dict(mats=[r"^material_2$"]),  # the two slots in each cluster
    ),
    "shu-todoroki": car("gltf", "shu-todoroki/shu-todoroki-gltf/scene.gltf",
        length=4.5,
        drop=[r"^Icosphere"],
        wheel_split=[r"Shu_wheel|Object_20"],
        eyes=[r"eyes|eye_"],
        lenses=dict(mats=[r"^back_lights$"]),
    ),
    "snot-rod": car("gltf", "snot-rod/snot-rod-gltf/scene.gltf",
        length=4.86,
        wheel_split=[r"Object_6$"],  # merged Tires mesh
        eyes=[r"Eyes|Eyeshadow"],
        lenses=dict(polys=[[
            (-1.205, 1.468), (-1.170, 1.600), (-1.155, 1.670), (-1.135, 1.690), (-1.110, 1.698),
            (-1.040, 1.698), (-1.026, 1.685), (-1.030, 1.620), (-1.045, 1.500), (-1.048, 1.474),
            (-1.170, 1.472)]]),
    ),
    "bobby-swift": car("gltf", "bobby-swift/bobby-swift-gltf/scene.gltf",
        length=5.0,
        wheel_split=[r"Object_5$"],  # all four wheels merged
        lenses=dict(polys=[[
            (-0.856, 0.912), (-0.850, 0.965), (-0.835, 1.000), (-0.800, 1.030), (-0.740, 1.048),
            (-0.475, 1.048), (-0.468, 1.020), (-0.475, 0.990), (-0.490, 0.965), (-0.550, 0.955),
            (-0.650, 0.950), (-0.720, 0.940), (-0.780, 0.920), (-0.820, 0.911)]]),
    ),
    # wingo: skipped — the chibi source merges wheels into 6 giant material
    # meshes with junk topology; no clean corner geometry to pivot on.
    "tow-mater": car("blend", "tow-mater/TOW MATER from CARS/mater pose.blend",
        length=4.57,
        drop=[r"^Floor$", r"^Plane$", r"^Camera", r"^stabilisator_shape$",
              r"^direction_shape$", r"^Drive_direction_shape$", r"^Lamp"],
        wheels=[r"^wheel"],
        eyes=[r"mater eyes"],
        decimate=0.5,  # each wheel is ~90k loose tris
        lenses=dict(mats=[r"^red light$"]),
    ),
    # ---------------- 3D Warehouse glb, flat colours ----------------
    "doc-hudson": car("glb", "doc-hudson/doc_hudson.glb",
        yaw=-90, length=5.14,
        lenses=dict(mats=[r"^<Red>$"]),
    ),
    "sally": car("glb", "sally/sally.glb",
        yaw=-90, length=4.43,
        # the "light" groups are lamp rigs parked beside the car, not on it.
        drop=[r"light", r"Light"],
        wheel_split=[r"Porsche Wheel", r"Geom3D\.00[4568]$", r"Geom3D\.010$"],
        lenses=dict(mats=[r"^\[Color_A06\]$"]),
    ),
    "sarge": car("glb", "sarge/sarge.glb",
        yaw=-90, length=4.2,
        eyes=[r"eye"],
        lenses=dict(mats=[r"^\[Color_A02\]$"]),
    ),
    "fillmore": car("glb", "fillmore/fillmore.glb",
        length=4.5,
        wheels=[r"Group#6"],  # one wheel object per corner
        lenses=dict(mats=[r"^Translucent_Glass_Red$"], box=(0.5, 0.95)),
    ),
    "guido": car("glb", "guido/guido.glb",
        yaw=-90, length=1.44,
        drop=[r"^Cube$"],
        wheel_split=[r"^Geom3D\.006$", r"^Geom3D\.008$", r"^Geom3D\.009$"],
        wheel_xcut=True,  # wheels are fused into axle meshes: cut at x=0
        track=0.30,  # his casters ride inside the body; spread them so the physics track is real
    ),
    "larry-rv": car("glb", "larry-rv/larry-rv.glb",
        yaw=-90, length=6.1,
        eyes=[r"eyes"],
    ),
    "leak-less-52": car("glb", "leak-less-52/leak-less-52.glb",
        yaw=-90, length=5.1,
        drop=[r"DRIP", r"WATCH", r"ADULT"],
        wheels=[r"stockwheel"],  # named wheel objects; the Geom3D bits are arch trim
        lenses=dict(mats=[r"^\[Color_A06\]$"], box=(1.0, 1.25)),
        decals=[r"^Material-3\d\d$", r"^Geom3D_52"],  # one 52 sits on a lamp
    ),
    "rpm-64": car("glb", "rpm-64/rpm-64.glb",
        yaw=-90, length=5.1,
        drop=[r"Backfi", r"Nighttime"],
        decals=[r"^Material-3\d\d$"],  # the tail lamps are one of these
        lenses=dict(polys=[[
            (-0.718, 1.020), (-0.718, 1.200), (-0.470, 1.210), (-0.470, 1.155), (-0.485, 1.100),
            (-0.465, 1.045), (-0.400, 1.030), (-0.400, 1.020)]]),
    ),
    # piston-cup-pack-2: skipped — four cars staggered in a row, wheels
    # interleave in x so no box isolates one; rpm-64/leak-less-52/bobby-swift
    # already cover the generic piston-cup look.
}


def meshes():
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def world_bbox(objs):
    lo = Vector((1e9,) * 3)
    hi = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def centre(objs):
    lo, hi = world_bbox(objs)
    return (lo + hi) / 2


def named(items, patterns):
    regs = [re.compile(p, re.I) for p in patterns]
    return [o for o in items if any(r.search(o.name) for r in regs)]


def keep_world(o, parent):
    mw = o.matrix_world.copy()
    o.parent = parent
    o.matrix_world = mw


def join(objs, name=None):
    objs = list(objs)
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    if name:
        objs[0].name = name
    return objs[0]


def separate_by_material(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    return [x for x in bpy.context.selected_objects if x.type == "MESH"]


def separate_loose(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    return [x for x in bpy.context.selected_objects if x.type == "MESH"]


def face_material(o):
    used = {p.material_index for p in o.data.polygons}
    return o.data.materials[min(used)] if used and o.data.materials else None


CANON = {}


def canon_material(game_name, source=None):
    """One material per deck name. When the source material has no texture,
    the flat colour is baked into a tiny image so the game's white paint
    tint leaves it unchanged."""
    key = (game_name, source.name if source else None)
    if key in CANON:
        return CANON[key]
    mat = bpy.data.materials.new(game_name)
    mat.use_nodes = True
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    roughness, metal, coat = FINISH[game_name]
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    if "Coat Weight" in shader.inputs:
        shader.inputs["Coat Weight"].default_value = coat
    if source:
        ss = next((n for n in source.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if ss:
            base = ss.inputs["Base Color"]
            if base.links:
                src = base.links[0].from_node
                if src.type == "TEX_IMAGE" and src.image:
                    tex = tree.nodes.new("ShaderNodeTexImage")
                    tex.image = src.image
                    for link in list(shader.inputs["Base Color"].links):
                        tree.links.remove(link)
                    tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
            else:
                img = bpy.data.images.new(f"{game_name}-{source.name}", 4, 4)
                img.pixels = list(base.default_value) * 16
                tex = tree.nodes.new("ShaderNodeTexImage")
                tex.image = img
                for link in list(shader.inputs["Base Color"].links):
                    tree.links.remove(link)
                tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    CANON[key] = mat
    return mat


def build(name, cfg):
    CANON.clear()  # factory reset kills last model's materials
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = SRC / cfg["src"]
    if cfg["kind"] == "blend":
        bpy.ops.wm.open_mainfile(filepath=str(path), use_scripts=False)
        # its materials keep a second output for another renderer, which the
        # exporter writes as plain white. the principled one has the colour.
        for mat in bpy.data.materials:
            nodes = mat.node_tree.nodes if mat.node_tree else []
            shader = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not shader:
                continue
            for out in [n for n in nodes if n.type == "OUTPUT_MATERIAL"]:
                mat.node_tree.nodes.remove(out)
            out = mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
            mat.node_tree.links.new(shader.outputs[0], out.inputs["Surface"])
            # blender 2.74 packed these images in legacy texture slots.
            # the upgraded shader still has the uv coordinates but no map.
            if mat.name == "mater eyes":
                texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
                texture.image = bpy.data.images["mater eyes.tif"]
                # keep the small decal sharp up to a 4k garage view.
                texture.image.scale(300, 123)
                texture.extension = "EXTEND"
                mat.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
                mat.node_tree.links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
                mat.surface_render_method = "BLENDED"
    elif cfg["kind"] in ("glb", "gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
        # 3d warehouse exports every surface as a mirror (ior 1000) and lifts
        # its decals with grey emission; both wash the skin out.
        for mat in bpy.data.materials:
            shader = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.node_tree else None
            if shader and shader.inputs["IOR"].default_value > 10:
                shader.inputs["IOR"].default_value = 1.45
                shader.inputs["Specular Tint"].default_value = (1, 1, 1, 1)
                if not shader.inputs["Emission Color"].links:
                    shader.inputs["Emission Strength"].default_value = 0
    elif cfg["kind"] == "dae":
        bpy.ops.wm.collada_import(filepath=str(path))
    bpy.context.preferences.filepaths.save_version = 0

    # tag each object with its ancestor chain so drop patterns can name a
    # helper group ("911 light", "Plane") rather than every mesh under it.
    def lineage(o):
        names = [o.name]
        while o.parent:
            o = o.parent
            names.append(o.name)
        return names

    tree = {o: lineage(o) for o in bpy.context.scene.objects}

    def dropped(o):
        for p in cfg["drop"]:
            # anchored patterns name the object itself; loose patterns also
            # match ancestor names (drop a helper group and its children)
            names = [o.name] if p.startswith("^") and p.endswith("$") else tree[o]
            if any(re.search(p, n) for n in names):
                return True
        return False

    for o in list(bpy.context.scene.objects):
        if o.type == "MESH" and dropped(o):
            bpy.data.objects.remove(o)
    # non-mesh leftovers (cameras, lamps, armatures) die at the final cleanup.

    # bake any armature pose into the meshes, then flatten into world space.
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        for m in list(o.modifiers):
            bpy.context.view_layer.objects.active = o
            try:
                bpy.ops.object.modifier_apply(modifier=m.name)
            except RuntimeError:
                o.modifiers.remove(m)
        if o.data.shape_keys:
            o.shape_key_clear()
        o.data = o.data.copy()
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action="SELECT")
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            o.select_set(False)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    objs = meshes()
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.view_layer.update()

    if os.environ.get("CARS_DEBUG"):
        for o in objs:
            c = centre([o])
            print(f"### {name} obj {o.name} dims={[round(x,2) for x in o.dimensions]} "
                  f"c={[round(v,2) for v in c]} tris={len(o.data.loop_triangles)}")

    # orient: apply the euler fix as a world rotation about the model centre.
    rx, ry, rz = (Matrix.Rotation(math.radians(a), 4, axis) for a, axis in
                  zip(cfg["rot"], ("X", "Y", "Z")))
    rot = rz @ ry @ rx
    c0 = centre(objs)
    for o in objs:
        o.matrix_world = Matrix.Translation(c0) @ rot @ Matrix.Translation(-c0) @ o.matrix_world
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # uniform scale to the real length (or width); ground at z=0.
    lo, hi = world_bbox(objs)
    span = hi - lo
    if cfg["length"]:
        s = cfg["length"] / span.y
    elif cfg["width"]:
        s = cfg["width"] / span.x
    else:
        raise RuntimeError(f"{name}: needs length or width")
    for o in objs:
        o.matrix_world = Matrix.Scale(s, 4) @ o.matrix_world
    lo, hi = world_bbox(objs)
    lift = Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z + cfg["ground_offset"]))
    for o in objs:
        o.matrix_world = lift @ o.matrix_world
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if cfg["decimate"]:
        for o in objs:
            if len(o.data.polygons) < 4000:
                continue
            mod = o.modifiers.new("dec", "DECIMATE")
            mod.ratio = cfg["decimate"]
            bpy.context.view_layer.objects.active = o
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except RuntimeError:
                o.modifiers.remove(mod)

    # pick: multi-car source — keep only objects inside an XY box around the
    # first mesh matching the pattern (the anchor names one car's detail).
    if cfg["pick"]:
        pat, hx, hy = cfg["pick"]
        anchor = named(objs, [pat])[0]
        ac = centre([anchor])
        kept = []
        for o in objs:
            c = centre([o])
            if abs(c.x - ac.x) <= hx and abs(c.y - ac.y) <= hy:
                kept.append(o)
            else:
                bpy.data.objects.remove(o)
        objs = kept

    # ------- wheels -------
    # `wheels` names objects that ARE wheels (each may merge several, split by
    # loose parts and keep every piece). `wheel_split` names meshes that also
    # contain body work - split them, then keep only wheel-shaped pieces.
    # with neither, auto-detect the same shape test over the whole model.
    blo, bhi = world_bbox(objs)
    car_h = bhi.z - blo.z

    def looks_wheel(o):
        d = sorted(o.dimensions)
        if (d[2] > max(1.4, car_h * 0.7) or d[2] < 0.15
                or d[0] / d[2] > 0.72 or d[1] / d[2] < 0.6):
            return False
        w = centre([o])
        return w.z <= blo.z + car_h * 0.45 and len(o.data.polygons) > 8

    # a fused left+right wheel pair (axle rod) can be cut down the middle so
    # each half becomes its corner's wheel. `wheel_bisect` makes a real cut
    # (clean topology); `wheel_xcut` just separates the x>0 faces, which also
    # works on junk meshes where every face is loose.
    pieces = []
    if cfg["wheel_xcut"]:
        for o in named(objs, cfg["wheels"]) + named(objs, cfg["wheel_split"]):
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.select_all(action="DESELECT")
            bpy.ops.object.mode_set(mode="OBJECT")
            for p in o.data.polygons:
                p.select = p.center.x > 0
            bpy.ops.object.mode_set(mode="EDIT")
            bpy.ops.mesh.separate(type="SELECTED")
            bpy.ops.object.mode_set(mode="OBJECT")
            new = [x for x in bpy.context.selected_objects if x.type == "MESH"]
            pieces.extend(p for p in new if looks_wheel(p))
        objs.extend(pieces)
    else:
        if cfg["wheel_bisect"]:
            for o in named(objs, cfg["wheels"]) + named(objs, cfg["wheel_split"]):
                bpy.ops.object.select_all(action="DESELECT")
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                bpy.ops.object.mode_set(mode="EDIT")
                bpy.ops.mesh.select_all(action="SELECT")
                bpy.ops.mesh.bisect(plane_co=(0, 0, 0), plane_no=(1, 0, 0),
                                    use_fill=False, clear_inner=False,
                                    clear_outer=False)
                bpy.ops.object.mode_set(mode="OBJECT")
        for o in named(objs, cfg["wheels"]):
            # only a source that is itself one wheel hands its centre down;
            # a merged mesh of several wheels would anchor every corner at
            # the car's centre.
            hub = tuple(centre([o])) if looks_wheel(o) else None
            for p in separate_loose(o):
                if hub:
                    p["hub_center"] = hub  # the source wheel's own centre
                pieces.append(p)
        for o in named(objs, cfg["wheel_split"]):
            pieces.extend(p for p in separate_loose(o) if looks_wheel(p))
    if cfg["wheel_min_frac"] and pieces:
        top = max(sorted(o.dimensions)[2] for o in pieces)
        pieces = [p for p in pieces if sorted(p.dimensions)[2] > cfg["wheel_min_frac"] * top]
    if not pieces:
        pieces = [o for o in objs if looks_wheel(o)]
    if not pieces:
        raise RuntimeError(f"{name}: no wheel geometry found")
    bpy.context.view_layer.update()  # fresh bound_box on separated pieces
    # cluster seed pieces into the four corners.
    ys = sorted(centre([p]).y for p in pieces)
    mid_y = (ys[0] + ys[-1]) / 2
    groups = {}
    for p in pieces:
        c = centre([p])
        key = ("Rear" if c.y > mid_y else "Front") + ("L" if c.x > 0 else "R")
        groups.setdefault(key, []).append(p)
    missing = {k for k in ("RearL", "RearR", "FrontL", "FrontR")} - set(groups)
    if missing:
        for p in pieces:
            c = centre([p])
            print(f"### {name} piece {p.name} dims={[round(x,2) for x in p.dimensions]} c={[round(x,2) for x in c]}")
        raise RuntimeError(f"{name}: wheels missing {missing} ({len(pieces)} pieces)")
    for key, group in sorted(groups.items()):
        print(f"### {name} {key}: {[o.name for o in group]}")
    # pivot anchors come from the seed pieces only, before the sweep — a big
    # body panel swept into a corner must not drag the hub off the wheel.
    # pieces of a named wheel carry their source's centre; fragment groups
    # (merged wheel_split meshes, autodetected junk) are best located by the
    # bbox centre of the whole seed cluster.
    anchors = {}
    for key, group in groups.items():
        biggest = max(group, key=lambda o: len(o.data.polygons))
        hub = biggest.get("hub_center")
        anchors[key] = Vector(hub) if hub else centre(group)
    # sweep: pull small loose parts (hubs, valve caps, rings) fully inside a
    # corner's footprint into that wheel.
    claimed = set(pieces)
    for o in objs:
        if o in claimed or len(o.data.polygons) < 8:
            continue
        co, ch = world_bbox([o])
        for key, group in groups.items():
            glo, ghi = world_bbox(group)
            grow = (ghi - glo) * 0.12 + Vector((0.01, 0.01, 0.01))
            if all(co[i] > glo[i] - grow[i] and ch[i] < ghi[i] + grow[i] for i in range(3)):
                group.append(o)
                claimed.add(o)
                break
    # fuse each corner into one mesh — loose-part sources (mater's wheels are
    # hundreds of separate tris) would otherwise export a node apiece.
    for key, group in groups.items():
        groups[key] = [join(group, f"{key}_w")]
    pieces = [g[0] for g in groups.values()]

    radius = max(
        (b := world_bbox(g))[1].z - b[0].z for g in groups.values()
    ) / 2

    wheel_objs = set(pieces)
    pivots = {}
    for key in groups:
        c = anchors[key]
        pivot = bpy.data.objects.new(key, None)
        pivot.location = Vector((c.x, c.y, radius))
        bpy.context.collection.objects.link(pivot)
        pivots[key] = pivot
    # keep_world composes against the parent's world matrix; make sure the
    # new pivots' locations are evaluated before they become parents.
    bpy.context.view_layer.update()
    for key, group in groups.items():
        for o in group:
            keep_world(o, pivots[key])

    if cfg["track"]:
        # stretch the stance so the exported pivots match the spec's half
        # track — physics samples the road at the real wheel positions.
        for pivot in pivots.values():
            x = pivot.matrix_world.translation.x
            delta = math.copysign(cfg["track"], x) - x
            for o in [pivot, *pivot.children]:
                o.matrix_world = o.matrix_world @ Matrix.Translation((delta, 0, 0))

    # split each wheel's faces by material so the tyre can answer to Rubber.
    for key, pivot in pivots.items():
        rubber = False
        for o in list(pivot.children):
            parts = separate_by_material(o) if len(o.data.materials) > 1 else [o]
            for part in parts:
                keep_world(part, pivot)
                mat = face_material(part)
                mname = mat.name if mat else ""
                if TYRE_HINT.search(mname) or (not rubber and not RIM_HINT.search(mname)):
                    part.data.materials.clear()
                    # one shared tyre material per build: the game finds it
                    # by exact name and retextures it anyway.
                    part.data.materials.append(canon_material("Rubber"))
                    rubber = True
                elif RIM_HINT.search(mname):
                    part.data.materials.clear()
                    part.data.materials.append(canon_material("Rim", mat))
                else:
                    part.data.materials.clear()
                    part.data.materials.append(canon_material("Metal", mat))
            if part is not o and o in wheel_objs:
                wheel_objs.discard(o)
        if not rubber:
            # give the biggest child the Rubber name so simpleWheels finds it.
            big = max(pivot.children, key=lambda o: len(o.data.polygons))
            big.data.materials.clear()
            big.data.materials.append(canon_material("Rubber"))

    # ------- shell -------
    body = [o for o in meshes() if o not in wheel_objs and o.parent is None]

    # eyes merge into one Driver part (hidden in cockpit like the seat figure).
    eye_objs = [o for o in body if any(
        re.search(p, o.name) or
        any(re.search(p, m.name) for m in o.data.materials)
        for p in cfg["eyes"])]
    driver = join(eye_objs, "Driver") if eye_objs else None
    if driver:
        body = [o for o in body if o not in eye_objs]

    # glass meshes merge into one Glass part (hidden in cockpit).
    glass_objs = [o for o in body if any(
        re.search(p, o.name) or
        any(re.search(p, m.name) for m in o.data.materials)
        for p in cfg["glass"])]
    glass_obj = join(glass_objs, "Glass") if glass_objs else None
    if glass_obj:
        body = [o for o in body if o not in glass_objs]

    chassis = bpy.data.objects.new("Chassis", None)
    bpy.context.collection.objects.link(chassis)

    # Paint: the named or largest shell mesh, single material, texture-baked
    # so the game's colour tint leaves the character's own paint alone.
    paint_mesh = None
    if cfg["paint"]:
        hits = named(body, [cfg["paint"]])
        paint_mesh = join(hits, "Paint") if hits else None
    if paint_mesh is None:
        paint_mesh = max(body, key=lambda o: len(o.data.polygons))
    if len(paint_mesh.data.materials) > 1:
        chunks = separate_by_material(paint_mesh)
        paint_mesh = max(chunks, key=lambda o: len(o.data.polygons))
        body.extend(o for o in chunks if o is not paint_mesh)
    paint_mesh.name = "Paint"
    src_mat = face_material(paint_mesh)
    paint_mesh.data.materials.clear()
    paint_mesh.data.materials.append(canon_material("Paint", src_mat))
    paint_mesh.data.materials[0].use_backface_culling = True

    for o in body:
        if o is paint_mesh:
            continue
        if len(o.data.materials) == 0:
            o.data.materials.append(canon_material("Trim"))
        keep_world(o, chassis)
    keep_world(paint_mesh, chassis)
    if driver:
        keep_world(driver, chassis)
    if glass_obj:
        keep_world(glass_obj, chassis)

    # the brake lamps are the skin's own. guido and larry carry none.
    shells = [o for o in chassis.children if o.name not in ("Driver", "Glass")]
    # pull each decal clear of the panel the source left it flush with, out
    # along its thin axis.
    for o in shells:
        names = [o.name, *(m.name for m in o.data.materials if m)]
        if any(re.search(p, n) for n in names for p in cfg["decals"]):
            axis = min(range(3), key=lambda i: o.dimensions[i])
            out = 0.01 if axis == 2 or centre([o])[axis] > 0 else -0.01
            for v in o.data.vertices:
                v.co[axis] += out
    bpy.context.view_layer.update()
    add_lenses(shells, chassis, **cfg["lenses"])

    # drop whatever never landed on the rig.
    keep = {chassis, paint_mesh}
    if driver:
        keep.add(driver)
    if glass_obj:
        keep.add(glass_obj)
    keep.update(o for o in chassis.children)
    keep.update(pivots.values())
    keep.update(c for p in pivots.values() for c in p.children)
    for o in list(bpy.context.scene.objects):
        if o not in keep:
            bpy.data.objects.remove(o)

    bpy.context.view_layer.update()
    if os.environ.get("CARS_DEBUG"):
        for key, p in pivots.items():
            for c in p.children:
                print(f"### {name} {key} child {c.name} wc={[round(v,2) for v in centre([c])]}")
    rear = centre(list(pivots["RearL"].children) + list(pivots["RearR"].children))
    front = centre(list(pivots["FrontL"].children) + list(pivots["FrontR"].children))
    chassis["radius"] = radius
    chassis["axles"] = [-rear.y, -front.y]
    chassis["widths"] = [
        world_bbox(list(pivots["RearL"].children))[1].x - world_bbox(list(pivots["RearL"].children))[0].x,
        world_bbox(list(pivots["FrontL"].children))[1].x - world_bbox(list(pivots["FrontL"].children))[0].x,
    ]
    chassis["track"] = [abs(centre(list(pivots["RearL"].children)).x),
                        abs(centre(list(pivots["FrontL"].children)).x)]
    chassis["plate"] = [0, 0, 0]
    chassis["slicks"] = False

    from io_scene_gltf2.io.exp import meshopt
    meshopt.EXP_FILTER_BITS = 18
    out = ROOT / "deck" / f"{name}.glb"
    result = bpy.ops.export_scene.gltf(
        filepath=str(out), export_format="GLB",
        export_image_format="JPEG", export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_extras=True, export_animations=False,
        export_cameras=False, export_lights=False, export_yup=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"could not export {out}")
    tris = sum(len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"### {name}: {out.stat().st_size:,} bytes, {tris:,} tris, "
          f"radius={radius:.3f} axles={[round(a,3) for a in chassis['axles']]} "
          f"track={[round(t,3) for t in chassis['track']]} "
          f"widths={[round(w,3) for w in chassis['widths']]}")


names = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else list(MODELS)
for name in names:
    try:
        build(name, MODELS[name])
    except Exception as e:
        import traceback
        print(f"### {name} FAILED: {e}")
        traceback.print_exc()
