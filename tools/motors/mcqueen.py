"""Package the Tri-Core Studio Lightning McQueen FBX as a game-ready glb.

Source files (not committed, ~40 MB): tools/motors/mcqueen/
  mcqueen-model.fbx, mainbodycolor.png, maineyespaint.png, maintyrepaint.png
from ~/Downloads/cars-characters.zip (fan-made, see toronto-drive/docs/
cars-character-references.md). Run with the repo Blender:

  blender --background --factory-startup --offline-mode --python \
      tools/motors/mcqueen.py

The rig follows the deck convention: a Chassis group whose children are
named parts (Paint, Driver, Trim, Brakelight), and four wheel pivots
(RearL/RearR/FrontL/FrontR) whose children are single-material meshes with
Rubber/Rim/Metal materials. Right wheels share the left geometry, mirrored
by a -1 scale like build.py. The model is scaled uniformly to McQueen's
official width of 78 in (1.981 m); his stylised proportions then give
about 4.0 m long and 1.6 m tall.
"""

from pathlib import Path

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SRC = HERE / "mcqueen"
SCALE = 1.981 / 3.265  # official 78 in width over the model's raw span
# the fbx wheel roots: +x is the game's left, +y the tail
REARL, FRONTL, REARR, FRONTR = (
    "mcq_tires_4_mesh0004.026",
    "mcq_tires_4_mesh0004.034",
    "mcq_tires_4_mesh0004.016",
    "mcq_tires_4_mesh0004.022",
)
WHEEL_ROOTS = {REARL, FRONTL, REARR, FRONTR}
# body material -> (part object, game material). unknown names fold to Trim.
PARTS = {
    "mcq_body.001": ("Paint", "Paint"),
    "mcq_body.002": ("Paint", "Paint"),
    "mcq_eye.001": ("Eyes", "Eyes"),
    "Material.001": ("Eyes", "Eyes"),
    "Material": ("Metal", "Metal"),
}
TEXTURES = {"Paint": "mainbodycolor.png", "Eyes": "maineyespaint.png", "Rubber": "maintyrepaint.png"}
FINISH = {  # roughness, metallic, coat
    "Paint": (0.26, 0.46, 0.85),
    "Eyes": (0.3, 0.1, 0.4),
    "Trim": (0.42, 0.27, 0),
    "Metal": (0.235, 0.72, 0),
    "Rubber": (0.75, 0.02, 0),
    "Rim": (0.31, 0.61, 0),
    "Brakelight": (0.19, 0.23, 0),
    "Cockpit": (0.51, 0.09, 0),
}
TYRE = {"Material.009": "Rim", "Material.012": "Metal"}  # the rest are Rubber


def root_of(o):
    while o.parent:
        o = o.parent
    return o


def world_bbox(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    return lo, hi


def load_image(name):
    img = bpy.data.images.load(str(SRC / name))
    img.colorspace_settings.name = "sRGB"
    # the 4k masters would make the glb 20+ MB. 2k keeps the livery crisp.
    if max(img.size) > 2048:
        img.scale(2048, round(2048 * img.size[1] / img.size[0]))
    return img


CANON = {}


def canon_material(game_name):
    # one shared material per deck name so the glb stays deduplicated and
    # the game's name checks match exactly.
    if game_name not in CANON:
        mat = bpy.data.materials.new(game_name)
        mat.use_nodes = True
        fix_material(mat, game_name)
        CANON[game_name] = mat
    return CANON[game_name]


def fix_material(mat, game_name):
    # the closed shell needs no inside faces; culling them leaves the
    # cockpit camera a clear sight line through the glass band.
    mat.use_backface_culling = game_name in ("Paint", "Driver")
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    roughness, metal, coat = FINISH[game_name]
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metal
    if "Coat Weight" in shader.inputs:
        shader.inputs["Coat Weight"].default_value = coat
        shader.inputs["Coat Roughness"].default_value = 0.085
    for n in [n for n in tree.nodes if n.type in ("NORMAL_MAP", "TEX_COORD", "MAPPING")]:
        tree.nodes.remove(n)
    tex = next((n for n in tree.nodes if n.type == "TEX_IMAGE"), None)
    wanted = TEXTURES.get(game_name)
    if tex is not None and (tex.image is None or not tex.image.has_data):
        tree.nodes.remove(tex)
        tex = None
    if wanted:
        if tex is None:
            tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = load_image(wanted)
    base = shader.inputs["Base Color"]
    for link in list(base.links):
        tree.links.remove(link)
    if tex is not None:
        tree.links.new(tex.outputs["Color"], base)
    mat.name = game_name


def separate_by_material(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    return [o for o in bpy.context.selected_objects if o.type == "MESH"]


def face_material(o):
    used = {p.material_index for p in o.data.polygons}
    return o.data.materials[min(used)] if used and o.data.materials else None


def keep_world(o, parent):
    mw = o.matrix_world.copy()
    o.parent = parent
    o.matrix_world = mw


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(SRC / "mcqueen-model.fbx"), use_anim=False)
    bpy.context.preferences.filepaths.save_version = 0

    # tag every object with its fbx root, then flatten into world space
    for o in bpy.context.scene.objects:
        o["src"] = root_of(o).name
        if o.type == "MESH":
            o.data = o.data.copy()
    for o in bpy.context.scene.objects:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    # uniform scale to the official width, wheelbase midpoint at y = 0,
    # track centred on x = 0, tyres on the ground.
    pivot = Matrix.Scale(SCALE, 4)
    for o in objs:
        o.matrix_world = pivot @ o.matrix_world

    removed = set()

    def group(tag):
        return [o for o in objs if o not in removed and o["src"] == tag]

    centre = lambda tags: (lambda b: (b[0] + b[1]) / 2)(world_bbox([o for t in tags for o in group(t)]))
    rear, front = centre([REARL, REARR]), centre([FRONTL, FRONTR])
    mid_y = (rear.y + front.y) / 2
    left_x = (centre([REARL]).x + centre([FRONTL]).x) / 2
    right_x = (centre([REARR]).x + centre([FRONTR]).x) / 2
    track = (left_x - right_x) / 2
    ground = min(world_bbox(group(t))[0].z for t in WHEEL_ROOTS)
    shift = Matrix.Translation((-((left_x + right_x) / 2), -mid_y, -ground))
    for o in objs:
        o.matrix_world = shift @ o.matrix_world
    radius = (lambda b: (b[1].z - b[0].z) / 2)(world_bbox(group(FRONTL)))
    rear, front = centre([REARL, REARR]), centre([FRONTL, FRONTR])

    chassis = bpy.data.objects.new("Chassis", None)
    bpy.context.collection.objects.link(chassis)
    keep = {chassis}

    for o in separate_by_material([o for o in objs if o["src"] not in WHEEL_ROOTS]):
        mat = face_material(o)
        obj_name, mat_name = ("Cockpit", "Cockpit") if o.name.startswith("Cube") else PARTS.get(mat.name if mat else "", ("Trim", "Trim"))
        o.name = obj_name
        o.data.materials.clear()
        o.data.materials.append(canon_material(mat_name))
        keep_world(o, chassis)
        keep.add(o)

    # his eyes are the driver: merge them into one Driver part so the
    # cockpit camera hides them like every other car's seat figure.
    eyes = [o for o in chassis.children if o.name.startswith("Eyes")]
    if eyes:
        if len(eyes) > 1:
            bpy.ops.object.select_all(action="DESELECT")
            for o in eyes:
                o.select_set(True)
            bpy.context.view_layer.objects.active = eyes[0]
            bpy.ops.object.join()
            removed.update(eyes[1:])
        eyes[0].name = "Driver"

    # his eyes are the windshield: the whole front cabin cap - glass band,
    # cowl, shelf and the window frames beside them - must leave the
    # driver's forward view. split every face in that region out of the
    # shell meshes into one Glass part; it keeps each face's material so
    # the outside is unchanged.
    shells = [
        o
        for o in chassis.children
        if o.type == "MESH" and o.name not in ("Driver", "Cockpit", "Brakelight")
    ]
    glass = None
    picked = 0
    for shell in shells:
        bpy.ops.object.select_all(action="DESELECT")
        shell.select_set(True)
        bpy.context.view_layer.objects.active = shell
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="DESELECT")
        bpy.ops.object.mode_set(mode="OBJECT")
        found = False
        for f in shell.data.polygons:
            c = shell.matrix_world @ f.center
            if -1.45 < c.y < -0.05 and 0.75 < c.z < 1.5 and abs(c.x) < 1.35:
                f.select = True
                found = True
        if not found:
            continue
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.separate(type="SELECTED")
        bpy.ops.object.mode_set(mode="OBJECT")
        piece = next(o for o in bpy.context.selected_objects if o is not shell)
        picked += len(piece.data.polygons)
        if len(shell.data.polygons) == 0:
            bpy.data.objects.remove(shell)
            keep.discard(shell)
            removed.add(shell)
        if glass is None:
            piece.name = "Glass"
            glass = piece
        else:
            bpy.ops.object.select_all(action="DESELECT")
            glass.select_set(True)
            piece.select_set(True)
            bpy.context.view_layer.objects.active = glass
            bpy.ops.object.join()
        glass.parent = chassis
        keep.add(glass)
    if picked < 100:
        raise RuntimeError(f"windshield split found only {picked} faces")
    # the game tints one mesh literally called Paint; if the band above the
    # eyes moved wholesale into Glass, lend the name to the main shell.
    if not any(o.name == "Paint" and o.type == "MESH" for o in chassis.children):
        biggest = max(
            (o for o in chassis.children if o.name.startswith("Paint") and o.type == "MESH"),
            key=lambda o: len(o.data.polygons),
            default=None,
        )
        if biggest:
            biggest.name = "Paint"

    pivots = {}
    for key, tag in (("RearL", REARL), ("FrontL", FRONTL)):
        c = centre([tag])
        pivot_obj = bpy.data.objects.new(key, None)
        pivot_obj.location = Vector((track, c.y, radius))
        bpy.context.collection.objects.link(pivot_obj)
        pivots[key] = pivot_obj
        keep.add(pivot_obj)
        for o in separate_by_material(group(tag)):
            mat = face_material(o)
            o.data.materials.clear()
            o.data.materials.append(canon_material(TYRE.get(mat.name if mat else "", "Rubber")))
            keep_world(o, pivot_obj)
            keep.add(o)
        # the right pivot shares these buffers, mirrored like build.py.
        other = bpy.data.objects.new(key[:-1] + "R", None)
        other.location = Vector((-track, c.y, radius))
        other.scale.x = -1
        bpy.context.collection.objects.link(other)
        pivots[key[:-1] + "R"] = other
        keep.add(other)
        for child in pivot_obj.children:
            twin = bpy.data.objects.new(child.name, child.data)
            bpy.context.collection.objects.link(twin)
            twin.parent = other
            twin.matrix_basis = child.matrix_basis.copy()
            keep.add(twin)

    # the rear lamps live in the paint texture at the decklid corners; the
    # game wants a real mesh to clone for the brake glow. two small patches
    # pulled onto the rounded rear fascia sit on the painted pair - not a
    # full-width bar.
    z0, z1 = 0.60, 0.92
    shell = [o for o in chassis.children if o.name in ("Paint", "Trim", "Metal")]
    verts, faces = [], []
    for xa, xb in ((-0.88, -0.48), (0.48, 0.88)):
        steps, ring = 8, len(verts)
        for i in range(steps + 1):
            x = xa + (xb - xa) * i / steps
            rear_y = max(
                ((o.matrix_world @ v.co).y for o in shell for v in o.data.vertices
                 if abs((o.matrix_world @ v.co).x - x) < 0.12 and z0 - 0.15 < (o.matrix_world @ v.co).z < z1 + 0.15),
                default=None,
            )
            if rear_y is None:
                rear_y = max(v.co.y for o in shell for v in o.data.vertices)
            verts += [(x, rear_y + 0.004, z0), (x, rear_y + 0.004, z1)]
        for i in range(steps):
            faces.append((ring + 2 * i, ring + 2 * i + 1, ring + 2 * i + 3, ring + 2 * i + 2))
    mesh = bpy.data.meshes.new("Brakelight")
    mesh.from_pydata(verts, [], faces)
    lamp = bpy.data.objects.new("Brakelight", mesh)
    bpy.context.collection.objects.link(lamp)
    keep_world(lamp, chassis)
    keep.add(lamp)
    mesh.materials.append(canon_material("Brakelight"))

    for o in list(bpy.context.scene.objects):
        if o not in keep:
            bpy.data.objects.remove(o)

    chassis["radius"] = radius
    chassis["axles"] = [-rear.y, -front.y]  # blender -y is the game's +z nose
    chassis["widths"] = [
        (lambda b: b[1].x - b[0].x)(world_bbox(list(pivots[k].children)))
        for k in ("RearL", "FrontL")
    ]
    chassis["track"] = [track, track]
    chassis["plate"] = [0, 0, 0]
    chassis["slicks"] = False

    from io_scene_gltf2.io.exp import meshopt

    if not hasattr(meshopt, "EXP_FILTER_BITS"):
        raise RuntimeError("expected the Blender 5.3 meshopt exporter")
    meshopt.EXP_FILTER_BITS = 18
    out = ROOT / "deck" / "lightning-mcqueen.glb"
    result = bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        export_image_format="JPEG",
        export_meshopt_compression_enable=True,
        export_meshopt_extension="EXT_meshopt_compression",
        export_extras=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
    )
    if "FINISHED" not in result:
        raise RuntimeError("could not export lightning-mcqueen.glb")
    tris = sum(len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"built {out} · {out.stat().st_size:,} bytes · {tris:,} triangles")
    print(
        "radius={:.3f} axles={} track={:.3f} widths={}".format(
            radius, [round(a, 3) for a in chassis["axles"]], track, [round(w, 3) for w in chassis["widths"]]
        )
    )


build()
