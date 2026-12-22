"""Build editable cars and compact glTF rigs in an empty, offline Blender process."""

import argparse
import os
import shutil
import subprocess
import sys
from math import cos, sin, sqrt
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if "bpy" in sys.modules:
    sys.path.insert(0, str(HERE))
    import bpy
    from geometry import Parts
    from mathutils import Vector as V
    from mathutils.bvhtree import BVHTree

# base roughness, metallic response and clear coat, shared across the fleet
SURFACES = {
    "Paint": (0.26, 0.46, 0.85),
    "Glass": (0.125, 0.48, 0.42),
    "Trim": (0.42, 0.27, 0),
    "Metal": (0.235, 0.72, 0),
    "Driver": (0.4, 0.14, 0),
    "Cockpit": (0.51, 0.09, 0),
    "Headlight": (0.17, 0.18, 0),
    "Brakelight": (0.19, 0.23, 0),
    "Rubber": (0.75, 0.02, 0),
    "Rim": (0.31, 0.61, 0),
    "Calliper": (0.34, 0.42, 0),
    "Wing": (0.31, 0.42, 0),
    "Blade": (0.24, 0.59, 0),
    "Ink": (0.37, 0.21, 0),
    "Lettering": (0.62, 0.01, 0),
    "Traffic": (0.35, 0.39, 0),
}


def material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    result = bpy.data.materials.new(name)
    if result.node_tree is None:
        result.use_nodes = True
    tree = result.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    roughness, metal, coat = SURFACES[name]
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = coat
    shader.inputs["Coat Roughness"].default_value = 0.085
    colour = tree.nodes.new("ShaderNodeVertexColor")
    colour.layer_name = "Finish"
    colour.location = (-420, 250)
    tree.links.new(colour.outputs["Color"], shader.inputs["Base Color"])
    if name in ("Headlight", "Brakelight"):
        shader.inputs["Emission Color"].default_value = (
            (0.67, 0.86, 1, 1) if name == "Headlight" else (1, 0.009, 0.0015, 1)
        )
        shader.inputs["Emission Strength"].default_value = 1.35 if name == "Headlight" else 0.44
    result.use_backface_culling = name not in ("Blade", "Wing", "Ink", "Trim", "Rubber")
    return result


def blender(p):
    return V((p[0], -p[2], p[1]))


def node(name, data=None, parent=None):
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    return obj


def make_part(name, part, parent, tag=None):
    mesh = bpy.data.meshes.new(tag or name)
    mesh.from_pydata([blender(p) for p in part.points], [], part.faces)
    mesh.polygons.foreach_set("use_smooth", part.smooth)
    mesh.materials.append(material(name))
    mesh.update()
    if mesh.validate(verbose=True):
        raise ValueError(f"invalid geometry in {name}")
    if part.has_uv:
        uv = mesh.uv_layers.new(name="Layout")
        layout = [part.uv[corner.vertex_index] for corner in mesh.loops]
        if name == "Rubber":
            # separate only the texture seam. the normal stays continuous
            # across the join, so the tyre never flashes once per turn.
            for face in mesh.polygons:
                if layout[face.loop_start][1] > 0.5:
                    for index in face.loop_indices:
                        u, v = layout[index]
                        if v == 0:
                            layout[index] = (u, 1)
        uv.data.foreach_set("uv", [n for pair in layout for n in pair])
    colours = mesh.color_attributes.new("Finish", "BYTE_COLOR", "POINT")
    for c, tint in zip(colours.data, part.colours, strict=True):
        c.color_srgb = tuple(((tint >> b) & 255) / 255 for b in (16, 8, 0)) + (1.0,)
    return node(tag or name, mesh, parent)


def place(parts, parent):
    return [make_part(name, part, parent) for name, part in parts.items() if part.faces]


def shadow(body, quality):
    # trace a short cosine-weighted hemisphere at build time. a thin joint
    # should darken its edges, never the entire panel behind it.
    points, faces = [], []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH" or obj.data.materials[0].name in ("Ink", "Lettering"):
            continue
        offset = len(points)
        points.extend(obj.matrix_world @ p.co for p in obj.data.vertices)
        faces.extend([v + offset for v in poly.vertices] for poly in obj.data.polygons)
    tree = BVHTree.FromPolygons(points, faces)
    rays = []
    for k in range(quality):
        t = (k + 0.5) / quality
        a = k * 2.39996323
        rays.append((sqrt(t) * cos(a), sqrt(t) * sin(a), sqrt(1 - t)))
    for obj in body:
        if obj.name not in ("Paint", "Trim", "Glass", "Cockpit", "Wing", "Metal", "Mesh"):
            continue
        mesh = obj.data
        colours = mesh.color_attributes["Finish"].data
        for i, pt in enumerate(mesh.vertices):
            n = pt.normal
            x = n.orthogonal().normalized()
            y = n.cross(x)
            p = pt.co + n * 0.002
            occlusion = 0
            for a, b, c in rays:
                hit = tree.ray_cast(p, x * a + y * b + n * c, 0.35)[3]
                if hit is not None:
                    # below the mesh spacing, a single ray can hit a door
                    # seam and darken an entire triangle across the paint.
                    occlusion += (1 - hit / 0.35) * min(1, (hit / 0.034) ** 2)
            light = 1 - 0.86 * occlusion / quality
            colours[i].color = (*(k * light for k in colours[i].color[:3]), 1)


def export(spec, dest, directory, mobile, fast, compress, graphics=None):
    from wheels import make_wheel

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    chassis = node("Chassis")
    chassis["radius"] = spec.radius
    chassis["axles"] = list(spec.axles)
    chassis["widths"] = list(spec.widths)
    chassis["track"] = list(spec.track)
    chassis["plate"] = list(spec.plate)
    chassis["slicks"] = spec.name == "formula"
    parts = Parts()
    spec.build(parts, mobile)
    body = place(parts, chassis)
    # linked wheels share their buffers. the caliper steers with the
    # upright while the disc and tread turn on the spindle inside it.
    for axle, z in enumerate(spec.axles):
        parts = Parts()
        make_wheel(parts, spec, axle, mobile)
        pivot = node(("Rear", "Front")[axle] + "L")
        pivot.location = blender((spec.track[axle], spec.radius, z))
        wheel = place(parts, pivot)
        other = node(("Rear", "Front")[axle] + "R")
        other.location = pivot.location
        other.location.x *= -1
        other.scale.x = -1
        for child in wheel:
            node(child.name, child.data, other)
    bpy.context.view_layer.update()
    if not fast:
        shadow(body, 36)
    traffic = None
    if spec.name in ("avenue", "highland"):
        from traffic import traffic_model

        traffic = make_part("Traffic", traffic_model(spec), None, "Mesh")
    dest.mkdir(exist_ok=True, parents=True)
    path = dest / spec.file
    result = bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_meshopt_compression_enable=compress,
        export_meshopt_extension="EXT_meshopt_compression",
        export_vertex_color="ACTIVE",
        export_extras=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_yup=True,
        export_tangents=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"could not export {path}")
    triangles = sum(len(o.data.loop_triangles) for o in bpy.context.scene.objects if o.type == "MESH")
    print(f"built {path} · {path.stat().st_size:,} bytes · {triangles:,} triangles")
    if directory and not mobile:
        from studio import save

        save(spec, traffic, directory, graphics)


def build():
    from cars import models

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, help="write all models to an isolated deck for inspection")
    parser.add_argument("--city", type=Path, help="also refresh the shared city fleet in this checkout")
    parser.add_argument("--only", type=str, choices=models)
    parser.add_argument("--livery", action="store_true", help="pack the game decals into editable files")
    parser.add_argument(
        "--draft", action="store_true", help="skip occlusion and editable copies in a preview"
    )
    parser.add_argument(
        "--uncompressed", action="store_true", help="export conventional glTF to --out for comparison"
    )
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if args.uncompressed and not args.out:
        parser.error("--uncompressed requires --out")
    compress = not args.uncompressed
    if compress:
        # blender 5.3 exposes a single precision setting in its exporter module.
        # set it only in this background process. at the default 12 bits, seams
        # and livery can move by a millimetre. at 18 bits the error stays below 0.016 mm.
        from io_scene_gltf2.io.exp import meshopt

        if not hasattr(meshopt, "EXP_FILTER_BITS"):
            raise RuntimeError("expected the Blender 5.3 meshopt exporter")
        meshopt.EXP_FILTER_BITS = 18
    if args.draft and not args.out:
        parser.error("--draft requires --out")
    if args.city and not (args.city / "deck" / "vehicle.js").exists():
        parser.error("--city must point to the root of the city game")
    if args.city and not (args.out or args.only):
        shutil.copyfile(ROOT / "deck/vector.js", args.city / "deck/vector.js")
    directory = args.out / "studio" if args.out else ROOT / "artifacts/motors"
    graphics = None
    if args.livery and not args.draft:
        graphics = directory / "graphics"
        graphics.mkdir(exist_ok=True, parents=True)
        subprocess.run(["bun", str(HERE / "decals.mjs"), str(graphics)], check=True)
    for key, spec in models.items():
        if args.only and args.only != key:
            continue
        racing = key in ("formula", "vector")
        if not (args.out or racing or args.city):
            continue
        dest = args.out or (ROOT if racing else args.city) / "deck"
        export(spec, dest, None if args.draft else directory, False, args.draft, compress, graphics)
        city = args.out or (args.city and args.city / "deck")
        if city and key != "formula":
            if city != dest:
                shutil.copyfile(dest / spec.file, city / spec.file)
            export(spec, city / "mobile", None, True, args.draft, compress)


if __name__ == "__main__":
    if "bpy" in sys.modules:
        build()
    else:
        blender = (
            os.environ.get("BLENDER")
            or shutil.which("blender")
            or "/Volumes/Exact/tools/blender/Blender.app/Contents/MacOS/Blender"
        )
        subprocess.run(
            [
                blender,
                "--background",
                "--factory-startup",
                "--offline-mode",
                "--disable-autoexec",
                "--python-exit-code",
                "1",
                "--python",
                str(HERE / "build.py"),
                "--",
                *sys.argv[1:],
            ],
            check=True,
        )
