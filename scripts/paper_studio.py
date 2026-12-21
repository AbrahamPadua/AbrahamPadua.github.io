"""Build and inspect the individual sheets in Blender. Run from the project root."""
import argparse
from pathlib import Path
import json
import math
import sys

import bpy
from mathutils import Vector
import numpy as np

ROOT = Path.cwd()
PACKET = ROOT / ".impeccable/build"
REVIEW = ROOT / ".impeccable/review"
SCALE = 0.001
# Web model is Y-up, camera on positive Z. Blender is Z-up, camera on -Y.
BASIS = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype="f")
INSERT_NAMES = ("Audiosweep", "Music", "Visual attention")


def stock(name, color):
    material = bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1)
    tree = material.node_tree
    shader = tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = material.diffuse_color
    shader.inputs["Roughness"].default_value = 0.78
    shader.inputs["Specular IOR Level"].default_value = 0.19
    # A little light passes through the soft stock at the edges.
    translucent = tree.nodes.new("ShaderNodeBsdfTranslucent")
    translucent.inputs["Color"].default_value = material.diffuse_color
    mix = tree.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = 0.115
    translucent.location = (0, -340)
    mix.location = (320, 130)
    output = tree.nodes.get("Material Output")
    output.location = (540, 130)
    tree.links.new(shader.outputs[0], mix.inputs[1])
    tree.links.new(translucent.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], output.inputs[0])
    return material


def shape_key(obj, name, xyz):
    key = obj.shape_key_add(name=name, from_mix=False)
    key.data.foreach_set("co", np.ascontiguousarray(xyz, dtype="f").ravel())
    return key


def paper(meta, packet, group, material):
    number = meta["id"]
    title = f'{number:03}   {meta["name"]}'
    stride = meta["ribs"] + 1
    height = meta["segments"] + 1
    begin = meta["base"]
    cut = packet[begin:begin+stride*height]
    xyz = cut[:, :3] @ BASIS * SCALE
    offset = cut[:, 5:8] @ BASIS * SCALE
    origin = (xyz.min(axis=0) + xyz.max(axis=0)) * .5
    xyz -= origin
    uv = cut[:, 3:5].copy()
    uv[:, 1] = 1 - uv[:, 1]
    # Preserve a regular grid of quads so a curve can be edited with
    # proportional editing and a whole edge selected in a single click.
    grid = np.arange(len(xyz)).reshape((height, stride))
    a = grid[:-1, :-1].ravel()
    faces = np.stack((a, a + stride, a + stride + 1, a + 1), axis=1)
    mesh = bpy.data.meshes.new(title)
    mesh.from_pydata(xyz.tolist(), [], faces.tolist(), shade_flat=False)
    mesh.update()
    layer = mesh.uv_layers.new(name="Paper")
    layer.data.foreach_set("uv", uv[faces.ravel()].ravel())
    mesh.materials.append(material)
    obj = bpy.data.objects.new(title, mesh)
    group.objects.link(obj)
    obj.location = origin
    obj["sheet_id"] = number
    obj["stack"] = meta["stack"]
    obj["kind"] = meta["kind"]
    obj["page"] = meta["page"]
    obj["columns"] = stride
    obj["rows"] = height
    for name, edge in [("Fore-edge", 0), ("Back", -1)]:
        section = obj.vertex_groups.new(name=name)
        section.add(grid[:, edge].tolist(), 1.0, "REPLACE")
    obj.shape_key_add(name="Bound", from_mix=False)
    shown = shape_key(obj, "Homepage", xyz + offset)
    shown.value = 1
    # The same UVs cover the full page when the binding releases.
    free = np.zeros_like(xyz)
    free[:, 0] = (cut[:, 8] - .5) * meta["breadth"] * SCALE
    free[:, 2] = (.5 - cut[:, 9]) * meta["span"] * SCALE
    free[:, 1] = -.72 - origin[1] + .045 * np.cos(cut[:, 8]*math.pi)
    if meta["stack"] == "fan":
        free[:, [0, 2]] = free[:, [2, 0]] * [-1, 1]
    lift = shape_key(obj, "Pull out", free)
    lift.relative_key = shown
    lift.value = 0
    if meta["kind"]:
        preview = shape_key(obj, "Open bookmark", cut[:, 10:13] @ BASIS * SCALE - origin)
        preview.relative_key = shown
        preview.value = 0
    obj.active_shape_key_index = 2
    wall = obj.modifiers.new("Paper caliper", "SOLIDIFY")
    wall.thickness = .00042
    wall.offset = 0
    wall.use_even_offset = False
    wall.show_viewport = False
    if meta["kind"] and meta["name"] != "Audiosweep":
        obj.hide_render = True
        obj.hide_set(True)
    return obj


def studio(scene, group):
    def add(name, data, location):
        obj = bpy.data.objects.new(name, data)
        group.objects.link(obj)
        obj.location = location
        obj.rotation_euler = (-Vector(location)).to_track_quat("-Z", "Y").to_euler()
        return obj

    cam = bpy.data.cameras.new("Editorial plate")
    cam.type = "ORTHO"
    cam.ortho_scale = 1.586
    scene.camera = add("Front", cam, (0, -3.6, 0))
    add("Three quarters", cam.copy(), (1.98, -3.35, 1.47))
    for label, loc, watts, size in [
        ("Key", (-1.37, -1.0, 1.22), 82, 1.9),
        ("Fill", (1.31, -1.66, .08), 42, 2.0),
        ("Rim", (.58, .64, 1.15), 25, .97),
    ]:
        lamp = bpy.data.lights.new(label, type="AREA")
        lamp.energy = watts
        lamp.shape = "DISK"
        lamp.size = size
        add(label, lamp, loc)
    world = bpy.data.worlds.new("Black seamless")
    scene.world = world
    tree = world.node_tree
    rays = tree.nodes.new("ShaderNodeLightPath")
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.inputs[1].default_value = (.105, .104, .102, 1)
    mix.inputs[2].default_value = (0, 0, 0, 1)
    tree.links.new(rays.outputs["Is Camera Ray"], mix.inputs[0])
    tree.links.new(mix.outputs[0], tree.nodes["Background"].inputs[0])
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1586
    scene.render.resolution_y = 992
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -.55
    scene.render.filepath = "//study.png"

def hand_finish(obj):
    """Round the forming edges, then shape the sulci across adjacent leaves."""
    if obj["kind"] or obj["stack"] != "main":
        return
    w = obj["columns"]
    keys = obj.data.shape_keys.key_blocks
    co = np.empty(len(obj.data.vertices)*3, "f")
    keys[0].data.foreach_get("co", co)
    xyz = co.reshape(-1, w, 3)
    x = (xyz[:, 0, 0]+obj.location.x)/SCALE+793
    y = 496-(xyz[:, 0, 2]+obj.location.z)/SCALE
    u = np.linspace(0, 1, len(x))

    def ease(a, b, t):
        q = np.clip((t-a)/(b-a), 0, 1)
        return q*q*(3-2*q)

    # Roll back the ends of the tallest leaves. Let the contour come
    # forward gradually where it curves over the top of the hemisphere.
    def round_end(x, end, roll):
        s = np.arange(len(x))/end
        top = x[end]-roll
        guide = top + roll*(1-(1-s)**2)
        return (guide-x)*(1-ease(.12, 1.34, s))

    dx = round_end(x, 11, -1+13*ease(800, 950, x[0]))
    dx += round_end(x[::-1], 9, 1+4*ease(664, 923, x[-1]))[::-1]
    dx *= ease(180, 252, x)*ease(1416, 1370, x)

    # Two soft depressions in the frontal lobe and a lifted parietal
    # ridge. Keep the creases on either side of the inserts continuous.
    space = np.minimum.reduce([np.abs(obj["page"] + .5 - n) for n in (27, 57, 86)])
    keep = ease(1.5, 6, space)*ease(0., .19, u)*ease(1., .85, u)
    def stroke(cx, cy, rx, ry, tilt=0):
        return np.exp(-((x-cx)/rx)**2-((y-cy+tilt*(x-cx))/ry)**2)*keep
    lift = (34*stroke(618, 390, 143, 85, .55)
            - 79*stroke(684, 339, 90, 26, .33)
            - 69*stroke(333, 428, 93, 28, .44)
            + 34*stroke(278, 360, 92, 71, .4)
            + 38*stroke(879, 350, 87, 47, .52)
            - 51*stroke(1197, 343, 88, 33, -.65)
            - 38*stroke(974, 587, 98, 23, .51))
    dx += lift*.173
    dy = -.08*lift
    # Propagate the edit down each rib. Keep the hidden edge where it
    # was, as the return is the inside face of the folded paper.
    delta = np.zeros_like(xyz)
    delta[:, :, 0] = dx[:, None]
    delta[:, :, 1] = -lift[:, None]*(1-np.linspace(0, 1, w))
    delta[:, :, 2] = -dy[:, None]
    for key in ("Bound", "Homepage"):
        keys[key].data.foreach_get("co", co)
        xyz += delta*SCALE
        keys[key].data.foreach_set("co", co)
        if key == "Bound":
            obj.data.vertices.foreach_set("co", co)
    obj.data.update()


def export_profiles():
    """Export numbered fore-edges and return depths, never a render."""
    sections = {}
    for obj in bpy.context.scene.objects:
        if "sheet_id" not in obj:
            continue
        w = obj["columns"]
        key = obj.data.shape_keys.key_blocks["Bound"]
        mesh = np.empty(len(key.data)*3, "f")
        key.data.foreach_get("co", mesh)
        matrix = np.asarray(obj.matrix_world)
        xyz = (mesh.reshape(-1, w, 3) @ matrix[:3, :3].T + matrix[:3, 3]) @ BASIS.T / SCALE
        line = np.zeros((129, 4), "f")
        front = xyz[:, 0, :]
        rim = 0 if obj["kind"] else .51
        fan = obj["stack"] == "fan"
        stride = 128//(obj["rows"]-1)
        line[::stride, 0] = 793 + front[:, 0] - (0 if fan else rim)
        line[::stride, 1] = 496 - front[:, 1] - (rim if fan else 0)
        line[::stride, 2] = front[:, 2]
        line[::stride, 3] = front[:, 2] - xyz[:, -1, 2]
        # Quantize first so a new export of the same mesh is byte stable.
        line = np.rint(16*line)/16
        if stride == 2:
            line[1::2] = .5*(line[0:-2:2]+line[2::2])
        assert np.min(line[:, 3]) >= 7.9, obj.name+" has a crossed edge"
        assert np.isfinite(line).all() and np.max(np.abs(line)) < 2048
        sections[obj["sheet_id"]] = np.rint(line*16).astype("<i2")
    assert len(sections) == 184
    PACKET.mkdir(exist_ok=True, parents=True)
    np.stack([sections[k] for k in sorted(sections)]).tofile(PACKET / "profiles.bin")
    print("Saved 184 full contours with 129 measurements per curve")


def build(dest):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Abraham Padua · Paper brain"
    pages = json.loads((PACKET / "paper.json").read_text(encoding="utf-8"))
    packet = np.fromfile(PACKET / "paper.f32", dtype="<f4").reshape((-1, 13))
    white = stock("Uncoated warm white", (.82, .775, .712))
    orange = stock("International orange", (1, .085, .001))
    groups = {}
    for name in ["Cortex", "Brainstem", "Cerebellum", *INSERT_NAMES, "Studio"]:
        group = bpy.data.collections.new(name)
        scene.collection.children.link(group)
        groups[name] = group
    for meta in pages:
        obj = paper(meta, packet, groups[meta["name"]], orange if meta["kind"] == 1 else white)
        if opts.carve:
            hand_finish(obj)
        if meta["id"] == 65:
            bpy.context.view_layer.objects.active = obj
    studio(scene, groups["Studio"])
    notes = bpy.data.texts.new("Start here")
    notes.write(
        "ABRAHAM PADUA     /     PAPER BRAIN\n\n"
        "Each number identifies the same leaf in the browser. Select one under Cortex, "
        "Brainstem or Cerebellum, then raise Pull out in Mesh Data > Shape Keys. "
        "Restore it to zero to return the page. Homepage sets the opening for Audiosweep. "
        "To inspect an insert, unhide it and raise Open bookmark with Pull out at zero.\n\n"
        "The Music and Visual attention inserts and their endpapers are tucked away. "
        "Unhide them in the Outliner to inspect their surfaces. The live site prints the "
        "rings, record and contact strip in its shader.\n\n"
        "The web exporter reads Bound and the two long edges. Select the Bound key "
        "before editing. Preserve vertex order, object IDs and the Fore-edge and Back rows. "
        "The website calculates its own lighting and bends the interior between those rows.\n"
    )
    bpy.context.view_layer.update()
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            space = area.spaces.active
            space.region_3d.view_perspective = "CAMERA"
            space.region_3d.view_camera_zoom = 6
            space.shading.color_type = "MATERIAL"
            space.shading.show_cavity = True
            space.overlay.show_overlays = False
        elif area.type == "PROPERTIES":
            area.spaces.active.context = "DATA"
    bpy.context.preferences.filepaths.save_version = 0
    dest.parent.mkdir(exist_ok=True, parents=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(dest), compress=True)


def render(tag, scale, samples, side):
    scene = bpy.context.scene
    scene.render.resolution_percentage = scale
    scene.cycles.samples = samples
    if side:
        scene.camera = bpy.data.objects["Three quarters"]
    scene.render.filepath = str(REVIEW / (tag + ".png"))
    bpy.ops.render.render(write_still=True)


def check():
    sheets = [obj for obj in bpy.context.scene.objects if "sheet_id" in obj]
    assert sorted(obj["sheet_id"] for obj in sheets) == list(range(184))
    assert len(set(obj.data for obj in sheets)) == 184
    for obj in sheets:
        assert len(obj.data.vertices) == obj["columns"] * obj["rows"]
        assert len(obj.data.uv_layers) == 1
        assert "Pull out" in obj.data.shape_keys.key_blocks
        if obj["kind"]:
            assert "Open bookmark" in obj.data.shape_keys.key_blocks
        if opts.build:
            assert obj.data.shape_keys.key_blocks["Pull out"].value == 0
    print(len(sheets), "individual surfaces,", sum(len(p.data.vertices) for p in sheets), "vertices")


args = argparse.ArgumentParser()
args.add_argument("--build", type=Path)
args.add_argument("--carve", action="store_true")
args.add_argument("--export", action="store_true")
args.add_argument("--render")
args.add_argument("--scale", type=int, default=62)
args.add_argument("--samples", type=int, default=5)
args.add_argument("--side", action="store_true")
opts = args.parse_args(sys.argv[sys.argv.index("--")+1:])
REVIEW.mkdir(exist_ok=True, parents=True)
if opts.build:
    build(opts.build.resolve())
check()
if opts.export:
    export_profiles()
if opts.render:
    render(opts.render, opts.scale, opts.samples, opts.side)
