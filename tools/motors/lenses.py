"""Find the brake lamps a character's own skin already carries.

The game lights the original lamp, never a panel laid on top of it. This
module copies the lens faces out of the finished shell with their original
uvs and texture into one Brakelight mesh. The body itself is not touched:
the deck keeps the copy hidden and draws it as light under braking.

A lamp is declared one of two ways:
  mats  - the source models it as its own part, so take that material's
          rear faces (box limits them to a height range).
  polys - it is painted into the livery, so trace the red chamber in metres
          as seen from behind: x to the right of the picture, z up from the
          road. mirror adds the same shape on the other side.
A car with neither has no lamp, and gets no Brakelight mesh.
"""

import re

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

LIFT = 0.0015  # clear the skin; the deck adds a depth offset for distance


def inside(poly, x, z):
    hit = False
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if (az > z) != (bz > z) and x < (bx - ax) * (z - az) / (bz - az) + ax:
            hit = not hit
    return hit


def world_bmesh(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    bm.normal_update()
    return bm


def keep_faces(bm, faces):
    faces = set(faces)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in faces], context="FACES")


def outside(shells):
    """everything an onlooker behind the car could see, as one surface."""
    verts, faces = [], []
    for o in shells:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        faces += [[base + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


def traced(o, poly, skin):
    """cut the outline into the skin itself, so the edge follows the painted
    lens and not whichever triangles it happens to cross. skip panels that
    sit buried behind it."""
    bm = world_bmesh(o)
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]

    def near(f):
        fx, fz = [v.co.x for v in f.verts], [v.co.z for v in f.verts]
        return (f.normal.y > 0.05 and max(fx) > min(xs) and min(fx) < max(xs)
                and max(fz) > min(zs) and min(fz) < max(zs))

    keep_faces(bm, [f for f in bm.faces if near(f)])
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        bmesh.ops.bisect_plane(
            bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-6,
            plane_co=(ax, 0, az), plane_no=(bz - az, 0, ax - bx))

    def lens(f):
        c = f.calc_center_median()
        if not inside(poly, c.x, c.z):
            return False
        front = skin.ray_cast(Vector((c.x, 50, c.z)), Vector((0, -1, 0)))[0]
        return front is not None and front.y - c.y < 0.01

    keep_faces(bm, [f for f in bm.faces if lens(f)])
    return bm


def modelled(o, wanted, box):
    bm = world_bmesh(o)
    z0, z1 = box or (-1e9, 1e9)

    def lens(f):
        c = f.calc_center_median()
        return f.material_index in wanted and c.y > 0 and f.normal.y > 0.05 and z0 < c.z < z1

    keep_faces(bm, [f for f in bm.faces if lens(f)])
    return bm


def base_colour(mat):
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    base = shader.inputs["Base Color"]
    if not base.links:
        return None, tuple(base.default_value)
    node = base.links[0].from_node
    if node.type != "TEX_IMAGE" or not node.image:
        raise RuntimeError(f"lamp material {mat.name} has no plain base texture")
    return node.image, None


def brightness(mesh, image, flat):
    """the red of the lamp's brighter texels, linear. lenses range from
    near-black glass to full red; the deck divides by this to light them alike."""
    if image is None:
        return max(flat[0], 0.02)
    w, h = image.size
    texels = np.empty(w * h * 4, dtype=np.float32)
    image.pixels.foreach_get(texels)
    red = texels.reshape(h, w, 4)[:, :, 0]
    uv = mesh.uv_layers.active.data
    rng = np.random.default_rng(1)
    mesh.calc_loop_triangles()
    tris = list(mesh.loop_triangles)
    areas = np.array([t.area for t in tris])
    picked = []
    for i in rng.choice(len(tris), 4000, p=areas / areas.sum()):
        a, b = sorted(rng.random(2))
        p = [uv[l].uv for l in tris[i].loops]
        u = p[0] * a + p[1] * (b - a) + p[2] * (1 - b)
        picked.append(red[int(u.y % 1 * h) % h, int(u.x % 1 * w) % w])
    level = float(np.percentile(picked, 90))
    return max(((level + 0.055) / 1.055) ** 2.4, 0.02)


def add_lenses(shells, chassis, polys=(), mats=(), box=None, mirror=True):
    if not polys and not mats:
        return None
    outlines = [[(-x, z) for x, z in p] for p in polys]  # picture right is -x
    if mirror:
        outlines += [[(-x, z) for x, z in p] for p in outlines]
    skin = outside(shells) if outlines else None
    cuts = {}  # source material -> meshes, each with that one material
    for o in shells:
        slots = [m for m in o.data.materials]
        wanted = {i for i, m in enumerate(slots) if m and any(re.search(p, m.name) for p in mats)}
        pieces = [traced(o, p, skin) for p in outlines] + ([modelled(o, wanted, box)] if wanted else [])
        for bm in pieces:
            for f in bm.faces:
                area = cuts.setdefault(slots[f.material_index], [0.0, []])
                area[0] += f.calc_area()
            if bm.faces:
                cuts[slots[bm.faces[:][0].material_index]][1].append(bm)
            else:
                bm.free()
    if not cuts:
        raise RuntimeError("the declared lamps match nothing on this skin")
    # one lens, one texture. trim crossing the outline is not lens.
    source = max(cuts, key=lambda m: cuts[m][0])

    whole = bmesh.new()
    for bm in cuts[source][1]:
        for v in bm.verts:
            v.co += v.normal * LIFT
        part = bpy.data.meshes.new("lens")
        bm.to_mesh(part)
        whole.from_mesh(part)
    for f in whole.faces:
        f.material_index = 0
    mesh = bpy.data.meshes.new("Brakelight")
    whole.to_mesh(mesh)

    image, flat = base_colour(source)
    mat = bpy.data.materials.new("Brakelight")
    mat.use_nodes = True
    shader = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    if image:
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        mat.node_tree.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    else:
        shader.inputs["Base Color"].default_value = flat
    mesh.materials.clear()
    mesh.materials.append(mat)

    lens = bpy.data.objects.new("Brakelight", mesh)
    bpy.context.collection.objects.link(lens)
    lens.parent = chassis
    chassis["lens"] = brightness(mesh, image, flat)
    xs, zs = [v.co.x for v in mesh.vertices], [v.co.z for v in mesh.vertices]
    print(f"### lens from {source.name}: {len(mesh.polygons)} faces, "
          f"x {min(xs):.2f}..{max(xs):.2f} z {min(zs):.2f}..{max(zs):.2f}, "
          f"red {chassis['lens']:.3f}, others {[m.name for m in cuts if m is not source]}")
    return lens
