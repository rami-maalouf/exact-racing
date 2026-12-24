# reads bodies and movements of the microsoft rocketbox library into plain arrays:
#   blender -b -P tools/crowd/read.py -- <library> <numbers> <name or movement>...
# in metres. a person looks along +z, their left hand is at +x and y points up.
import os, sys
import bpy
import numpy as np
from mathutils import Matrix

library, numbers, *names = sys.argv[sys.argv.index("--") + 1 :]
bones = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"]
bones += [f"{s} {b}" for s in "LR" for b in ("Clavicle", "UpperArm", "Forearm", "Hand")]
bones += [f"{s} {b}" for s in "LR" for b in ("Thigh", "Calf", "Foot")]
turn = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))
short = lambda name: name.split(" ", 1)[-1]

def place(rig, matrix):
    world = rig.matrix_world @ matrix
    return [*(turn @ world.to_3x3().normalized()).to_quaternion(), *(turn @ world.translation)]

def many(items, field, width, kind=np.float32):
    out = np.empty(len(items) * width, kind)
    items.foreach_get(field, out)
    return out.reshape(-1, width) if width > 1 else out

def body(rig):
    def follows(bone):
        # a finger, a toe or a lip follows the bone that it hangs from.
        while bone and short(bone.name) not in bones: bone = bone.parent
        return bones.index(short(bone.name)) if bone else 0
    rig.animation_data_clear()
    rest = {short(b.name): place(rig, b.matrix_local) for b in rig.data.bones}
    node = next(o for o in bpy.data.objects if o.type == "MESH")
    mesh = node.data
    mesh.calc_loop_triangles()
    world = np.array(turn.to_4x4() @ node.matrix_world)
    corner, vertex = many(mesh.loop_triangles, "loops", 3, np.int32), many(mesh.loops, "vertex_index", 1, np.int32)
    normal = many(mesh.corner_normals, "vector", 3) @ world[:3, :3].T
    out = np.zeros((len(mesh.vertices), 3))
    np.add.at(out, vertex, normal / np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-9))
    group = [follows(rig.data.bones.get(g.name)) for g in node.vertex_groups]
    weights = np.zeros((len(mesh.vertices), len(bones)), np.float32)
    for v in mesh.vertices:
        for g in v.groups: weights[v.index, group[g.group]] += g.weight
    return {
        "at": many(mesh.vertices, "co", 3) @ world[:3, :3].T + world[:3, 3],
        "out": out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9),
        "weights": weights / np.maximum(weights.sum(1, keepdims=True), 1e-9),
        "faces": vertex[corner], "uv": many(mesh.uv_layers[0].uv, "vector", 2)[corner],
        "part": many(mesh.loop_triangles, "material_index", 1, np.int32),
        "files": np.array([m.name.split(".")[0] for m in mesh.materials]),
        "rest": np.array([rest[b] for b in bones]),
    }

def movement(rig):
    scene = bpy.context.scene
    first, last = (round(f) for f in rig.animation_data.action.frame_range)
    pose = {short(b.name): b for b in rig.pose.bones}
    frames = []
    for frame in range(first, last + 1):
        scene.frame_set(frame)
        frames.append([place(rig, pose[b].matrix) for b in bones])
    return {"pose": np.array(frames), "rate": scene.render.fps / scene.render.fps_base}

found = {}
for folder, _, files in os.walk(os.path.join(library, "Assets")):
    for file in files:
        if file.endswith(".fbx") and not file.endswith("_facial.fbx"):
            found[file.removesuffix(".fbx").removesuffix(".max")] = os.path.join(folder, file)
os.makedirs(numbers, exist_ok=True)
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=found[name])
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    np.savez(os.path.join(numbers, name), **(movement if name[:2] in ("f_", "m_") else body)(rig))
    print("read", name)
