"""Presentation scene for the editable files. Nothing here ships in a GLB."""

from math import cos, sin

import bpy
from mathutils import Vector


def place(data, position, aim):
    obj = bpy.data.objects.new(data.name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(aim) - obj.location).to_track_quat("-Z", "Y").to_euler()
    return obj


def nodes(material):
    if material.node_tree is None:
        material.use_nodes = True
    tree = material.node_tree
    return tree, next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED").inputs


def decal(source, path):
    material = source.copy()
    material.name = path.stem + " graphics"
    tree, inputs = nodes(material)
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.location = (-465, -120)
    tex.image = bpy.data.images.load(str(path))
    tex.image.pack()
    tree.links.new(tex.outputs["Color"], inputs["Base Color"])
    tree.links.new(tex.outputs["Alpha"], inputs["Alpha"])
    return material


def finishes(spec, traffic, graphics):
    if traffic:
        traffic.hide_render = True
        traffic.hide_set(True)
    labels = {}
    for mesh in bpy.context.scene.objects:
        if mesh.type != "MESH":
            continue
        slot = mesh.material_slots[0]
        name = slot.material.name
        if name not in ("Ink", "Lettering"):
            continue
        if not graphics:
            mesh.hide_render = True
            mesh.hide_set(True)
            continue
        key = name if name == "Ink" else ("Left" if mesh.parent.location.x > 0 else "Right")
        if spec.name == "formula":
            key = "Formula" + key
        if key not in labels:
            labels[key] = decal(slot.material, graphics / (key + ".png"))
        # linked left and right wheels take mirrored marks on the same mesh.
        slot.link = "OBJECT"
        slot.material = labels[key]
    if spec.name != "formula":
        _, glass = nodes(bpy.data.materials["Glass"])
        glass["Alpha"].default_value = 0.75

    # multiply the same baked ambient shade by a swatch for the editable copy.
    tree, inputs = nodes(bpy.data.materials["Paint"])
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.name = mix.label = "Body colour"
    mix.location = (-230, 210)
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    mix.inputs[2].default_value = (*spec.swatch, 1)
    if graphics and spec.name == "formula":
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.location = (-540, -40)
        tex.image = bpy.data.images.load(str(graphics / "FormulaPaint.png"))
        tex.image.pack()
        tree.links.new(tex.outputs["Color"], mix.inputs[2])
    tree.links.new(inputs["Base Color"].links[0].from_socket, mix.inputs[1])
    tree.links.new(mix.outputs[0], inputs["Base Color"])


def save(spec, traffic, directory, graphics):
    finishes(spec, traffic, graphics)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 40
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Sky")
    if scene.world.node_tree is None:
        scene.world.use_nodes = True
    tree = scene.world.node_tree
    sky = tree.nodes.new("ShaderNodeTexSky")
    sky.location = (-500, 100)
    sky.sun_elevation = 0.63
    sky.sun_rotation = -0.67
    env = next(n for n in tree.nodes if n.type == "BACKGROUND")
    env.inputs["Strength"].default_value = 0.125
    tree.links.new(sky.outputs["Color"], env.inputs["Color"])

    # an uninterrupted floor catches the real contact shadow in both views.
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.0002))
    floor = bpy.context.object
    floor.name = "Stage"
    finish = bpy.data.materials.new("Satin concrete")
    _, surface = nodes(finish)
    surface["Roughness"].default_value = 0.355
    surface["Base Color"].default_value = (0.11, 0.126, 0.154, 1)
    floor.data.materials.append(finish)
    floor.hide_set(True)

    height = {"formula": 0.55, "vector": 0.63, "avenue": 0.72, "highland": 0.82}[spec.name]
    aim = (0, -0.12 if spec.name == "formula" else 0, height)
    for name, at, power in [("Rim light", (-3.7, 2.3, 4.2), 710), ("Key light", (4.6, -2.1, 5.1), 480)]:
        light = bpy.data.lights.new(name, type="AREA")
        light.shape = "RECTANGLE"
        light.size, light.size_y = 5.7, 0.85
        light.energy = power
        place(light, at, aim).hide_set(True)
    for name, angle in [("Front", 0.85), ("Chase", -2.27)]:
        data = bpy.data.cameras.new(name)
        data.lens = 56 if spec.name == "formula" else 62
        camera = place(data, (9.6 * sin(angle), -9.6 * cos(angle), 2.71), aim)
        if name == "Front":
            scene.camera = camera

    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = bpy.data.objects["Chassis"]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.region_3d.view_distance = 7.5
                space.region_3d.view_location = aim
                space.region_3d.view_rotation = scene.camera.rotation_euler.to_quaternion()
                space.overlay.show_extras = False
                if screen.name == "Layout":
                    space.shading.type = "MATERIAL"

    directory.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(directory / (spec.name + ".blend")), compress=True)
