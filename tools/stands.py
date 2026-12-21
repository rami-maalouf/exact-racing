"""Rebuild the two trackside buildings in an empty, offline Blender process.

Run uv run tools/stands.py. Set BLENDER to select a different executable.
The x axis points towards the track, y follows the straight, z is height.
"""

import itertools
import os
import random
import shutil
import subprocess
import sys
from math import cos, radians, sin, sqrt
from pathlib import Path

if "bpy" in sys.modules:
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[1]
SSD_BLENDER = "/Volumes/Exact/tools/blender/Blender.app/Contents/MacOS/Blender"


def build():
    blender = os.environ.get("BLENDER") or shutil.which("blender") or SSD_BLENDER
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
            str(Path(__file__).resolve()),
        ],
        check=True,
    )


def finish(name, metallic, roughness):
    material = bpy.data.materials.new(name)
    if material.node_tree is None:
        material.use_nodes = True
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    colour = tree.nodes.new("ShaderNodeVertexColor")
    colour.layer_name = "Paint"
    colour.location = (-460, 200)
    tree.links.new(colour.outputs["Color"], shader.inputs["Base Color"])
    return material


class Part:
    """A set of linked bays shares a single mesh in Blender and glTF."""

    def __init__(self):
        self.points = []
        self.faces = []
        self.paint = []
        self.index = {}

    def face(self, colour, *points):
        indices = []
        for point in points:
            p = tuple(point)
            if p not in self.index:
                self.index[p] = len(self.points)
                self.points.append(p)
            indices.append(self.index[p])
        self.faces.append(indices)
        self.paint.append(colour)

    def profile(self, colour, first, last, *section):
        # weld each solid separately so linked selection in edit mode
        # isolates one panel or beam even when it touches its neighbour.
        self.index.clear()
        # a section is a counterclockwise outline in the x,z plane.
        start = [(x, first, z) for x, z in section]
        end = [(x, last, z) for x, z in section]
        self.face(colour, *start)
        self.face(colour, *reversed(end))
        for i in range(len(section)):
            self.face(colour, start[i - 1], end[i - 1], end[i], start[i])

    def box(self, colour, x1, x2, y1, y2, z1, z2):
        assert x1 < x2 and y1 < y2 and z1 < z2
        self.profile(colour, y1, y2, (x1, z1), (x2, z1), (x2, z2), (x1, z2))

    def beam(self, colour, a, b, size):
        self.index.clear()
        a, b = Vector(a), Vector(b)
        n = (b - a).normalized()
        side = n.cross(Vector((0, 0, 1) if abs(n.z) < 0.95 else (0, 1, 0))).normalized() * (size / 2)
        up = n.cross(side)
        ring = [side + up, up - side, -side - up, side - up]
        for i, offset in enumerate(ring):
            prev = ring[i - 1]
            self.face(colour, a + prev, a + offset, b + offset, b + prev)
        self.face(colour, *(b + d for d in ring))
        self.face(colour, *(a + d for d in reversed(ring)))

    def install(self, name, material, positions=(0,)):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.update()
        if mesh.validate() or any(p.area < 1e-7 for p in mesh.polygons):
            raise ValueError(f"invalid face in {name}")
        mesh.materials.append(material)
        colours = mesh.color_attributes.new("Paint", "BYTE_COLOR", "CORNER")
        palette = {}
        for face, value in zip(mesh.polygons, self.paint, strict=True):
            if value not in palette:
                palette[value] = (*(((value >> n) & 255) / 255 for n in (16, 8, 0)), 1)
            for i in face.loop_indices:
                colours.data[i].color_srgb = palette[value]
        group = None
        if len(positions) > 1:
            group = bpy.data.objects.new(name + " array", None)
            bpy.context.scene.collection.objects.link(group)
        for y in positions:
            obj = bpy.data.objects.new(name, mesh)
            obj.parent = group
            obj.location.y = y
            bpy.context.scene.collection.objects.link(obj)
        return group or obj


SILVER = 0xB6BEC4
RIM = 0xE6E9E7
STEEL = 0x64717E
SHADE = 0x3B4854
DARK = 0x202731


def terrace(material, name, centres, span, rows, base, colour):
    # leave the aisles empty. the game reads these same dimensions for the crowd.
    depth = rows * 0.81
    half = span / 2
    end = base + rows * 0.39
    section = [(-depth, end - 1.2), (0, base - 1.2)]
    seats = Part()
    for i in range(rows):
        x, z = -i * 0.81, base + 0.39 * i
        section.extend([(x, z), (x - 0.81, z)])
        seats.box(colour, x - 0.76, x - 0.64, -half + 0.85, half - 0.85, z, z + 0.3)
    seats.profile(STEEL, -half, half, *section)
    for side in [-half, half - 0.83]:
        seats.profile(
            SILVER,
            side,
            side + 0.83,
            (-depth, end - 0.52),
            (0, base - 0.52),
            (0, base + 0.04),
            (-depth, end + 0.04),
        )
    seats.beam(RIM, (0, half, base + 1), (-depth, half, end + 1), 0.067)
    for i in range(0, rows + 1, 3):
        x, z = -i * 0.81, base + i * 0.39
        seats.box(SILVER, x - 0.04, x + 0.04, half - 0.04, half + 0.04, z - 0.1, z + 1)
    seats.box(SILVER, 0, 0.19, -half, half, base - 0.68, base + 0.01)
    for z in [0.43, 1.1]:
        seats.box(STEEL, 0.05, 0.12, -half, half, base + z, base + z + 0.063)
    for i in range(8):
        y = span * (i / 8 - 0.5)
        seats.box(STEEL, 0.05, 0.12, y, y + 0.07, base, base + 1.1)
    markers = seats.install(name, material, centres)
    # one bit per chair lets a roof cast a diagonal shadow across a bay.
    chairs = 29
    markers["seating"] = {
        "centres": centres,
        "rows": rows,
        "base": base,
        "tread": 0.81,
        "rise": 0.39,
        "chairs": chairs,
        "spacing": (span - 1.96) / chairs,
    }


def raidillon(frame, glass):
    # the beams are closer together near the uphill end of the roof.
    terrace(frame, "Gold", [(i - 2.5) * 21 for i in range(6)], 21, 26, 8.18, 0xADB6BA)
    roof = Part()
    roof.profile(STEEL, -63.4, 63.4, (-23.8, 22.2), (-1.45, 22.65), (-1.45, 22.91), (-23.8, 22.46))
    roof.box(SILVER, -1.6, -1.38, -63.48, 63.48, 22.51, 22.97)
    roof.box(RIM, -1.42, -1.32, -63.5, 63.5, 22.9, 23.04)
    for i in range(11):
        x = -2.18 - i * 2
        z = 22.62 + 0.02 * (x + 2.18)
        roof.box(SHADE, x - 0.08, x + 0.08, -63.4, 63.4, z - 0.23, z + 0.03)
        roof.box(SILVER, x - 0.11, x + 0.11, -63.4, 63.4, z - 0.26, z - 0.21)
    roof.install("Steel deck", frame)
    fin = Part()
    fin.box(SILVER, -23.88, -23.25, -0.26, 0.26, 0, 22.2)
    fin.profile(
        SILVER,
        -0.23,
        0.23,
        (-29.2, 21.4),
        (-23.9, 20.63),
        (-1.36, 22.49),
        (-1.36, 23.12),
        (-23.9, 23.83),
        (-29.2, 22.35),
    )
    fin.profile(
        RIM,
        -0.32,
        0.32,
        (-29.3, 22.32),
        (-23.9, 23.81),
        (-1.3, 23.08),
        (-1.3, 23.22),
        (-23.9, 23.95),
        (-29.3, 22.46),
    )
    fin.beam(STEEL, (-29.02, 0, 21.8), (-29.02, 0, 1.5), 0.19)
    fin.box(DARK, -1.99, -1.52, -0.49, 0.49, 21.91, 22.55)
    fin.box(0x10161E, -1.53, -1.48, -0.41, 0.41, 22, 22.47)
    fin.box(SILVER, -21.97, -21.22, -0.44, 0.44, 1.3, 18.2)
    fin.box(SILVER, -2.54, -2, -0.33, 0.33, 0.75, 8.12)
    fin.beam(SILVER, (-0.19, 0, 7.03), (-21.43, 0, 17.19), 0.6)
    fin.install("Tapered cantilever", frame, [-63 + 10.05 * j for j in range(12)] + [52.7, 63])
    apron = Part()
    apron.box(0x81888B, -23.9, 0.43, -63, 63, 3.32, 3.75)
    apron.box(0x565D65, -21.37, -0.66, -63, 63, 7.05, 7.47)
    apron.box(0xAEB6BB, -0.73, 0.33, -63.25, 63.25, 7.17, 7.59)
    apron.box(0xCDCACA, -1.6, 0.46, -63.5, 63.5, 3.51, 3.73)
    apron.box(SHADE, -21.7, -2.46, -63, 63, 3.75, 6.99)
    apron.box(SHADE, -21.4, -2.46, -63, -32, -2.9, 3.35)
    for z in [4.13, 4.82]:
        apron.box(SILVER, 0.34, 0.41, -63.42, 63.42, z, z + 0.054)
    for i in range(14):
        y = -63 + 9.62 * i
        apron.box(SILVER, -2.51, -1.28, y, y + 0.38, -6, 3.7)
    for y in [-63.09, 63.09]:
        for x in range(-21, -1, 2):
            apron.box(SILVER, x, x + 0.085, y - 0.075, y + 0.075, 3.66, 7.13)
        apron.box(SILVER, -21.1, -1.24, y - 0.08, y + 0.08, 6.21, 6.29)
        apron.box(SILVER, -21.1, -0.49, y - 0.08, y + 0.08, 3.48, 3.84)
        apron.box(STEEL, -21.6, -0.93, y - 0.16, y + 0.16, 7.04, 7.34)
        for x in [-21.5, -16, -11, -6, -1.42]:
            apron.box(SILVER, x, x + 0.29, y - 0.1, y + 0.1, 3.68, 7.08)
        for h in [4.1, 4.73]:
            apron.box(STEEL, -20.97, 0.4, y - 0.11, y + 0.11, h, h + 0.068)
        for x in [-20.1, -13.45, -6.77]:
            apron.box(STEEL, x, x + 0.19, y - 0.23, y + 0.23, -4.1, 3.76)
    apron.install("Concrete deck and lower concourse", frame)
    podium = Part()
    # side returns enclose the west end of the two storeys under the terrace.
    for y in [-63.05, 63.05]:
        for x in range(-21, -2, 2):
            podium.face(
                0x728A9B if x % 4 == 1 else 0x6B8394,
                (x, y, 3.75),
                (x + 2, y, 3.75),
                (x + 2, y, 7.08),
                (x, y, 7.08),
            )
    for y in range(-63, 63, 2):
        podium.face(
            [0x7D959F, 0x768C99, 0x70858F][(y // 2) % 3],
            (-2.38, y, 3.74),
            (-2.38, y + 2, 3.74),
            (-2.38, y + 2, 7.05),
            (-2.38, y, 7.05),
        )
        if y < -33:
            podium.face(
                0x233039, (-2.38, y, -0.13), (-2.38, y + 2, -0.13), (-2.38, y + 2, 3.45), (-2.38, y, 3.45)
            )
    podium.install("Suite glass", glass)
    opening = Part()
    opening.box(RIM, -2.4, -2.27, -0.047, 0.047, 3.71, 7.12)
    opening.box(STEEL, 0.32, 0.39, -0.04, 0.04, 3.72, 4.85)
    opening.box(SILVER, -2.33, -2.27, 0, 2, 6.26, 6.34)
    opening.install("Balcony", frame, range(-63, 63, 2))

    # the bank follows the uphill access route, below the level balcony.
    stone = Part()
    rng = random.Random(93)
    rows = []
    for i in range(7):
        band = []
        for j in range(115):
            y = -78 + 1.36 * j + (rng.uniform(-0.5, 0.5) if 0 < j < 114 else 0)
            top = min(4.96, max(-2, 0.2 + 0.076 * (y + 63))) if y < -36 else 3.37 + 0.016 * (y + 36)
            # taper down into the grass at either end of the exposed bank.
            top -= max(0, abs(y) - 63) * 0.53
            z = -6.6 + 0.062 * (y + 63)
            z += (top - z) * i / 6 + rng.uniform(-0.15, 0.15)
            x = 1.88 + 0.53 * (6 - i) + rng.uniform(-0.17, 0.22)
            if y < -36:
                x -= 1.58
            if y > 49:
                x -= 0.063 * (y - 49)
            band.append((x, y, z))
        rows.append(band)
    palette = [0xDDEEFF, 0xDAE8FA, 0xBBCDDC, 0xE5F4FF, 0xCDDBEF, 0xD1E4FE]
    for a, b in itertools.pairwise(rows):
        for j in range(114):
            stone.face(rng.choice(palette), a[j], a[j + 1], b[j])
            stone.face(rng.choice(palette), a[j + 1], b[j + 1], b[j])
    for a, b in zip(rows[-1], rows[-1][1:]):
        stone.face(0xB4C2BF, a, b, (-6, b[1], b[2] - 0.45), (-6, a[1], a[2] - 0.45))
    mesh = stone.install("Cut bank", rock_material()).data
    uv = mesh.uv_layers.new(name="Quarry")
    for loop in mesh.loops:
        x, y, z = mesh.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((y + 0.3 * x) / 5.5, (z - 0.18 * x + 0.06 * y) / 4.4)


def wing(frame, glass):
    # the central lounge replaces the upper rows, with two raked cores behind it.
    bays = [(i + 0.5) * 20.9 for i in range(-12, 8)]
    terrace(frame, "Start straight", bays[:10] + bays[14:], 20.9, 21, 3.62, 0x34455A)
    terrace(frame, "Media centre", bays[10:14], 20.9, 13, 3.62, 0x273745)
    wall = Part()
    wall.box(0x666D71, -18, -0.24, -250.8, 167.2, -4.2, 2.45)
    wall.box(0xD2D5D4, -1, 0.2, -250.8, 167.2, 2.45, 2.88)
    wall.box(STEEL, -17.8, -10.47, -42, 42, 7.5, 8.65)
    wall.box(SILVER, -21, -10.23, -43, 43, 8.21, 8.57)
    wall.box(DARK, -21, -10.39, -43, 43, 11.89, 12.22)
    wall.box(RIM, -21, -10.28, -43, 43, 12.22, 12.51)
    wall.box(SILVER, -18.23, -16.7, -42, 42, 7.4, 11.94)
    for y in [-29, 29]:
        wall.profile(RIM, y - 5.2, y + 5.2, (-21.5, 12.5), (-11.3, 12.5), (-9.67, 17.15), (-19.87, 17.15))
        wall.box(STEEL, -23.5, -18.75, y - 4.84, y + 4.84, -1, 12.55)
    # end walls and exposed angled stringers carry the stepped rows to the plinth.
    for y in [-250.8, 167.2]:
        wall.profile(SILVER, y - 0.17, y + 0.17, (-17.1, 9.91), (0.19, 1.91), (0.19, 3.57), (-17.1, 11.83))
        wall.profile(STEEL, y - 0.09, y + 0.09, (-17, 2.38), (-0.4, 2.38), (-17, 10.36))
        for x in [-16.9, -12.74, -8.54, -4.34]:
            wall.box(SILVER, x, x + 0.23, y - 0.13, y + 0.13, -0.11, 2.42 - 0.48 * x)
        wall.beam(RIM, (0, y, 4.65), (-17.12, y, 12.82), 0.076)
    wall.install("Plinth and wing pylons", frame)
    arcade = Part()
    arcade.box(0x27323D, -0.29, -0.23, -5.2, 5.2, 0.23, 2.34)
    arcade.box(SILVER, -0.24, 0.16, -0.16, 0.16, -3.37, 2.42)
    arcade.box(0x343E48, -0.18, -0.08, -5.22, 5.22, 2.1, 2.15)
    for y in [-4.18, -2.09, 2.09, 4.18]:
        arcade.box(STEEL, -0.28, -0.11, y - 0.036, y + 0.036, 0.17, 2.31)
    arcade.box(0x9FA4A5, -0.31, -0.07, -5.225, 5.225, 0.12, 0.26)
    arcade.install("Service arcade", frame, [(i + 0.5) * 10.45 for i in range(-24, 16)])
    window = Part()
    window.face(
        0x687F90, (-10.62, -0.94, 8.54), (-10.62, 0.94, 8.54), (-10.62, 0.94, 11.99), (-10.62, -0.94, 11.99)
    )
    window.install("Lounge glass", glass, [(j + 0.5) * 1.86 for j in range(-23, 23)])
    post = Part()
    post.box(SHADE, -10.68, -10.49, -0.06, 0.06, 8.54, 12.06)
    post.box(SILVER, -10.53, -10.46, -0.04, 0.04, 8.54, 12.06)
    post.install("Lower frame", frame, [i * 1.86 for i in range(-23, 24)])

    # sawtooth stiffeners above each bank, with light fittings on the open edge.
    canopy = Part()
    canopy.profile(0x929DA5, -5.225, 5.225, (-20.3, 15.17), (0.18, 16.13), (0.18, 16.38), (-20.3, 15.42))
    canopy.profile(0x555E66, -0.17, 0.17, (-20.53, 15.39), (0.12, 16.22), (0.12, 16.48), (-20.53, 18.23))
    canopy.profile(SILVER, -0.25, 0.25, (-20.55, 18.12), (0.13, 16.4), (0.13, 16.54), (-20.55, 18.34))
    canopy.box(0xD8D9D7, 0.13, 0.32, -5.225, 5.225, 15.92, 16.49)
    canopy.box(DARK, -0.67, -0.12, -0.39, 0.39, 15.43, 16.12)
    canopy.box(0xF6F2CE, -0.13, -0.1, -0.3, 0.3, 15.53, 15.78)
    canopy.profile(0xD1D1CA, -0.31, 0.31, (-19.39, 0), (-18.65, 0), (-16.93, 15.27), (-18.21, 15.27))
    canopy.beam(SILVER, (-18.72, 0, 9.3), (-15.1, 0, 15.38), 0.24)
    for j in range(10):
        x = -1.3 - 2 * j
        z = 16.13 + 0.047 * (x - 0.18)
        canopy.box(SHADE, x - 0.05, x + 0.05, -5.22, 5.22, z - 0.22, z + 0.02)
        canopy.box(STEEL, x - 0.1, x + 0.1, -5.22, 5.22, z - 0.27, z - 0.2)
    for y in [-2.5, 0, 2.5]:
        canopy.profile(
            SHADE, y - 0.084, y + 0.084, (-20.29, 14.7), (0.1, 15.67), (0.1, 16.12), (-20.29, 15.17)
        )
    canopy.install("Sawtooth canopy", frame, [(i + 0.5) * 10.45 for i in (*range(-24, -4), *range(4, 16))])

    body = Part()
    # the white skin shears forward from base to roof, wrapping the corner glass.
    body.profile(0xDADDDC, -46, 46, (-22, 16.85), (-2, 16.85), (-1.57, 18), (-21.57, 18))
    body.profile(RIM, -46, 46, (-19.68, 24), (0.32, 24), (1.09, 26.1), (-18.91, 26.1))
    body.profile(0xC0C6CC, -46, 46, (-21.57, 18), (-20.06, 18), (-18.17, 24), (-19.68, 24))
    body.box(0x8C9298, -21.55, -2.11, -45.87, 45.87, 16.7, 16.85)
    body.box(0x81868C, -21, -2.11, -45.7, 45.7, 16.68, 16.71)
    body.box(SILVER, -18.68, 1, -46, 46, 26.1, 26.35)
    for y in [-46.0, 46.0]:
        # tapered returns on both ends of the press room.
        body.profile(
            RIM,
            y - 0.036,
            y + 0.036,
            (-21.6, 17.97),
            (-6, 17.97),
            (-13.84, 20.09),
            (-13.84, 21.48),
            (0.34, 24.03),
            (-19.7, 24.03),
        )
    body.install("Wing skin", frame)
    soffit = Part()
    for x in [-2.3, -5.3, -8.3, -11.3, -14.3, -17.3, -20.3]:
        soffit.box(0x7C858C, x - 0.06, x + 0.06, -1.15, 1.15, 16.61, 16.72)
    soffit.box(0x78818B, -21.06, -2.21, -1.15, -1.08, 16.6, 16.7)
    soffit.box(0xAFBCBE, -3.84, -3.69, -0.67, 0.67, 16.59, 16.69)
    soffit.install("Soffit panels", frame, [(j + 0.5) * 2.3 for j in range(-20, 20)])
    side = Part()
    trims = Part()
    for y in [-46.052, 46.052]:
        for j in range(1, 9):
            x = -22 + 2.35 * j
            trims.beam(0xB9BDC0, (x, y, 16.9), (x + 0.32, y, 17.92), 0.035)
            trims.beam(0xBABEBE, (x + 2.32, y, 24.19), (x + 3.01, y, 26.11), 0.035)
        for j in range(4):
            x = -21.35 + j * 1.7
            trims.beam(SILVER, (x, y, 18.02), (x + 1.88, y, 24), 0.036)
        side.face(
            0x8298AC, (-6, y, 18), (-1.56, y, 18), (0.33, y, 24), (-13.84, y, 21.48), (-13.84, y, 20.09)
        )
        for i in range(5):
            t = i / 4
            trims.beam(DARK, (-1.56 + t * 1.89, y, 18 + t * 6), (-13.84, y, 20.09 + 1.39 * t), 0.085)
        for i in range(7):
            t = i / 7
            trims.beam(
                SHADE, (-1.56 - t * 12.28, y, 18 + t * 2.09), (0.33 - t * 14.17, y, 24 - t * 2.52), 0.117
            )
        trims.beam(SHADE, (-13.84, y, 20.09), (-13.84, y, 21.48), 0.13)
    for y in [-29, 29]:
        side.face(
            0x81939A,
            (-11.27, y - 5.1, 12.54),
            (-11.27, y + 5.1, 12.54),
            (-9.79, y + 5.1, 16.68),
            (-9.79, y - 5.1, 16.68),
        )
        for j in range(6):
            u = y - 5.1 + j * 2.04
            trims.beam(DARK, (-11.23, u, 12.5), (-9.73, u, 16.73), 0.132)
        trims.box(DARK, -10.57, -10.39, y - 5.14, y + 5.14, 14.49, 14.6)
    side.install("End glass", glass)
    trims.install("Return mullions", frame)
    # split the glazing into subtly different reflective panes.
    panes = Part()
    for j in range(4):
        x = -1.55 + 0.471 * j
        z = 18 + 1.5 * j
        panes.face(
            [0x6A7F90, 0x778D99, 0x81939D, 0x8296A8][j],
            (x, -1.15, z),
            (x, 1.15, z),
            (x + 0.471, 1.15, z + 1.5),
            (x + 0.471, -1.15, z + 1.5),
        )
    panes.install("Press room glass", glass, [(i + 0.5) * 2.3 for i in range(-20, 20)])
    framebay = Part()
    framebay.beam(0x252E38, (-1.54, 0, 17.93), (0.36, 0, 24.07), 0.148)
    for j in range(5):
        x = -1.53 + 0.471 * j
        z = 18 + j * 1.5
        framebay.box(DARK, x - 0.02, x + 0.048, 0, 2.3, z - 0.032, z + 0.032)
    framebay.profile(SILVER, -0.026, 0.026, (0.28, 24), (0.38, 24), (1.16, 26.11), (1.02, 26.11))
    framebay.box(SILVER, -18.7, 0.98, -0.038, 0.038, 26.35, 26.49)
    framebay.install("Pressed alloy seams", frame, [j * 2.3 for j in range(-20, 20)])


def rock_material():
    stone = finish("Shale", 0.0, 0.95)
    tree = stone.node_tree
    image = tree.nodes.new("ShaderNodeTexImage")
    path = ROOT / "tools" / "materials" / "rock_face_03.jpg"
    image.image = bpy.data.images.load(str(path))
    image.image.pack()
    image.location = (-770, -220)
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    mix.location = (-245, 100)
    tree.links.new(image.outputs["Color"], mix.inputs[1])
    tree.links.new(next(n for n in tree.nodes if n.type == "VERTEX_COLOR").outputs["Color"], mix.inputs[2])
    tree.links.new(mix.outputs["Color"], shader.inputs["Base Color"])
    return stone


def sun_direction(is_spa):
    # convert the directional light in deck/coast.js to the building axes.
    a = radians(164 if is_spa else -105)
    return Vector((-0.68 * cos(a) - 0.52 * sin(a), -0.68 * sin(a) + 0.52 * cos(a), 0.49)).normalized()


def bake_light(sun):
    # cast through the actual canopy. repeated bays share the lighting of
    # their middle copy. the crowd gets a visibility sample for each chair.
    bpy.context.view_layer.update()
    meshes = {}
    points, triangles = [], []
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        meshes.setdefault(mesh, []).append(obj)
        base = len(points)
        points.extend(obj.matrix_world @ v.co for v in mesh.vertices)
        triangles.extend(tuple(i + base for i in t.vertices) for t in mesh.loop_triangles)
    tree = BVHTree.FromPolygons(points, triangles, all_triangles=True)
    samples = []
    for i in range(32):
        z = (i + 0.5) / 16 - 1
        r = sqrt(1 - z * z)
        samples.append(Vector((r * cos(i * 2.4), r * sin(i * 2.4), z)))

    def blocked(point, ray, distance=36):
        return tree.ray_cast(point, ray, distance)[0] is not None

    for mesh, objects in meshes.items():
        part = objects[len(objects) // 2]
        offset = part.matrix_world.translation
        if part.parent and "seating" in part.parent:
            seating = part.parent["seating"]
            light = []
            for centre in seating["centres"]:
                for row in range(seating["rows"]):
                    x = -(row + 0.46) * seating["tread"]
                    z = seating["base"] + row * seating["rise"] + 1
                    mask = 0
                    for j in range(seating["chairs"]):
                        y = centre + (j - (seating["chairs"] - 1) * 0.5) * seating["spacing"]
                        if not blocked(Vector((x, y, z)), sun):
                            mask |= 1 << j
                    light.append(mask)
            seating["sunlight"] = light
        if mesh.materials[0].name == "Glass":
            continue
        colours = mesh.color_attributes["Paint"]
        for face in mesh.polygons:
            n = face.normal
            rays = [d for d in samples if d.dot(n) > 0.13]
            direct = max(0, n.dot(sun))
            for i in face.loop_indices:
                corner = mesh.vertices[mesh.loops[i].vertex_index].co
                point = corner.lerp(face.center, 0.06) + offset + 0.035 * n
                ao = sum(blocked(point, d, 5) for d in rays) / len(rays)
                factor = 1 - 0.64 * ao
                if direct > 0 and blocked(point, sun):
                    factor /= 1 + 1.8 * direct
                r, g, b, _ = colours.data[i].color
                colours.data[i].color = (factor * r, factor * g, factor * b, 1)


def presentation(scene, is_spa):
    # open the editable source on the front elevation, with paint visible.
    target = Vector((-10, 0, 11))
    eye = Vector((151, -113, 43) if is_spa else (113, -92, 32))
    rotation = (target - eye).to_track_quat("-Z", "Y")
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            view = area.spaces.active
            view.shading.color_type = "VERTEX"
            view.shading.show_cavity = True
            view.shading.cavity_type = "WORLD"
            view.overlay.show_overlays = False
            view.clip_end = 2400
            view.region_3d.view_distance = (target - eye).length
            view.region_3d.view_location = target
            view.region_3d.view_rotation = rotation
            view.region_3d.view_perspective = "PERSP"
    # the camera and daylight belong to the source file only.
    camera = bpy.data.objects.new("Trackside", bpy.data.cameras.new("Trackside"))
    scene.collection.objects.link(camera)
    camera.location = eye
    camera.rotation_euler = rotation.to_euler()
    camera.data.lens = 38 if is_spa else 40
    camera.data.clip_end = 2400
    scene.camera = camera
    sky = bpy.data.worlds.new("Daylight")
    if sky.node_tree is None:
        sky.use_nodes = True
    background = next(n for n in sky.node_tree.nodes if n.type == "BACKGROUND")
    background.inputs["Color"].default_value = (0.42, 0.52, 0.68, 1)
    background.inputs["Strength"].default_value = 0.86
    scene.world = sky
    sun = bpy.data.objects.new("Afternoon", bpy.data.lights.new("Afternoon", type="SUN"))
    sun.data.energy = 3.6
    sun.data.angle = 0.025
    sun.location = (18, -12, 50)
    sun.rotation_euler = (-sun_direction(is_spa)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(sun)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080


def export(make):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    make(finish("Structure", 0.14, 0.64), finish("Glass", 0.72, 0.15))
    bake_light(sun_direction(make == raidillon))
    scene = bpy.context.scene
    scene.name = make.__name__
    scene.unit_settings.system = "METRIC"
    presentation(scene, make == raidillon)
    # the source stays outside the game package.
    output = ROOT / "artifacts" / "stands"
    output.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 1
    bpy.ops.wm.save_as_mainfile(filepath=str(output / f"{make.__name__}.blend"), compress=True)
    path = ROOT / "deck" / "circuits" / f"{make.__name__}.glb"
    result = bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        export_vertex_color="ACTIVE",
        export_extras=True,
        export_gpu_instances=True,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
    )
    if "FINISHED" not in result:
        raise RuntimeError(result)


if __name__ == "__main__":
    if "bpy" not in sys.modules:
        build()
        sys.exit(0)
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError("use uv run tools/stands.py to start an empty background process")
    for structure in [raidillon, wing]:
        export(structure)
