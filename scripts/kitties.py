"""Build one of the two cats and render its sprite frames.

scripts/kitties.mjs runs this in Blender. Both cats share every part. Only the
colors, the build and the collar differ. Z is up and a cat faces -Y, so +X is on
the viewer's right.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

NAME, OUT, *ONLY = sys.argv[sys.argv.index("--") + 1:]
MOLE = NAME == "moustache"  # The mostly white cat. The other is the tuxedo.
FRAMES, CELL = 12, 256
BLACK, WHITE = (0.010, 0.008, 0.008), (0.87, 0.84, 0.79)
PINK, INK = (0.80, 0.36, 0.34), (0.012, 0.010, 0.010)
PADS = (0.86, 0.42, 0.40)
IRIS = (0.80, 0.46, 0.05) if MOLE else (0.42, 0.62, 0.16)
WIDE = 1.0 if MOLE else 1.1

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, rough, sheen=0.0, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shade = m.node_tree.nodes["Principled BSDF"]
    paint = m.node_tree.nodes.new("ShaderNodeVertexColor")
    paint.layer_name = "Col"
    m.node_tree.links.new(paint.outputs[0], shade.inputs["Base Color"])
    shade.inputs["Roughness"].default_value = rough
    shade.inputs["Metallic"].default_value = metal
    shade.inputs["Sheen Weight"].default_value = sheen
    shade.inputs["Sheen Roughness"].default_value = 0.45
    return m


FUR, GLOSS = material("Fur", 0.75, 0.06), material("Gloss", 0.12)
METAL = material("Metal", 0.3, metal=0.85)


def paint(ob, color):
    """color is one RGB, or a function of a point in the part's own space."""
    me = ob.data
    shades = np.ones((len(me.vertices), 4))
    shades[:, :3] = [color(v.co) for v in me.vertices] if callable(color) else color
    if callable(color):
        # Blend neighbors twice, or the edges of a marking show the grid.
        ends = np.array([e.vertices[:] for e in me.edges])
        for _ in range(2):
            total, count = shades.copy(), np.ones((len(shades), 1))
            for a, b in (ends.T, ends.T[::-1]):
                np.add.at(total, a, shades[b])
                np.add.at(count, a, 1)
            shades = total / count
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", shades.ravel())


def blob(name, parts, color, parent=None, at=(0, 0, 0), voxel=0.018, mat=FUR, soft=6):
    """Ellipsoids (center, radii, rotation) melted into one smooth part."""
    bm = bmesh.new()
    for center, radii, *turn in parts:
        spin = Euler(turn[0]).to_matrix().to_4x4() if turn else Matrix()
        bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=24, radius=1,
                                  matrix=Matrix.Translation(center) @ spin @ Matrix.Diagonal((*radii, 1)))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    if voxel:
        for kind, values in (("REMESH", {"mode": "VOXEL", "voxel_size": voxel}),
                             ("SMOOTH", {"factor": 0.5, "iterations": soft})):
            mod = ob.modifiers.new(kind, kind)
            for key, value in values.items():
                setattr(mod, key, value)
        baked = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ob.modifiers.clear()
        ob.data = baked
    ob.data.shade_smooth()
    paint(ob, color)
    ob.data.materials.append(mat)
    ob.parent, ob.location = parent, at
    return ob


def tube(name, points, radius, color, parent, taper=False):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = "3D", radius, 2
    curve.use_fill_caps = True
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for i, (p, q) in enumerate(zip(line.points, points)):
        p.co = (*q, 1)
        p.radius = 1 - 0.8 * i / (len(points) - 1) if taper else 1
    temp = bpy.data.objects.new(name, curve)
    ob = bpy.data.objects.new(name, bpy.data.meshes.new_from_object(temp))
    bpy.data.objects.remove(temp)
    scene.collection.objects.link(ob)
    paint(ob, color)
    ob.data.materials.clear()
    ob.data.materials.append(FUR)
    ob.data.shade_smooth()
    ob.parent = parent
    return ob


def empty(name, parent=None):
    ob = bpy.data.objects.new(name, None)
    scene.collection.objects.link(ob)
    ob.parent = parent
    return ob


def inside(x, y, cx, cy, rx, ry):
    return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1


def furry(p, amount=0.02):
    """Roughen the edge of a marking, so it reads as fur and not as tape."""
    return p + noise.noise_vector(p * 13) * amount


# Markings, from the photos. True is white.
def face(p):
    if p.z > 0.44 + 0.1 * abs(p.x):
        return BLACK  # Ears and crown.
    x, y, z = furry(p, 0.014)
    if MOLE:
        blaze = abs(x - 0.06) < min(0.03 + (0.40 - z) * 0.75, 0.185 + max(0, 0.1 - z)) and z < 0.42
        white = y < 0.10 and (blaze or z < -0.03 - 0.12 * max(0, abs(x) - 0.3))
        smudge = inside(x, z, 0.135, 0.20, 0.042, 0.09)
        whiskers = y < -0.3 and (inside(x, z, -0.135, -0.165, 0.068, 0.047) or inside(x, z, 0.135, -0.165, 0.068, 0.047))
        chin = y < -0.2 and inside(x, z, -0.01, -0.325, 0.085, 0.07)
        return WHITE if white and not (smudge or whiskers or chin) else BLACK
    blaze = abs(x) < 0.028 + max(0, 0.34 - z) * 0.17 and z < 0.36
    muzzle = inside(x, z, 0, -0.25, 0.36, 0.20)
    return WHITE if y < -0.05 and (blaze or muzzle) else BLACK


def coat(p):
    x, y, z = furry(p, 0.03)
    if MOLE:
        front = y < 0.02 + 0.06 * math.sin(z * 7)
        hip = abs(y - 0.20 - z * 0.5) < 0.05 and z < 0.12
        return WHITE if front or hip else BLACK
    bib = y < 0 and inside(x, z, 0, 0.36, 0.25, 0.32)
    streaks = y < 0 and abs(abs(x) - 0.10 + z * 0.3) < 0.028 and -0.26 < z < 0.04
    belly = y < 0 and inside(x, z, 0, -0.48, 0.24, 0.17)
    return WHITE if bib or streaks or belly else BLACK


def foreleg(p):
    x, y, z = furry(p)
    if MOLE:
        return BLACK if -0.27 < z < -0.02 and y < 0.07 else WHITE
    return WHITE if z < -0.43 and y < -0.035 else BLACK


def hindleg(p):
    # Toe beans. They show when it sits.
    if p.z < -0.47 and (inside(p.x, p.y, 0, 0.0, 0.058, 0.046) or any(
            inside(p.x, p.y, *at, 0.025, 0.03) for at in ((-0.066, -0.075), (0, -0.108), (0.066, -0.075)))):
        return PADS
    x, y, z = furry(p)
    return WHITE if z < (-0.22 if MOLE else -0.18) else BLACK


# The parts. A pivot sits at each part's own origin.
root = empty(NAME)
body = blob("Body", [((0, 0, -0.12), (0.45 * WIDE, 0.43 * WIDE, 0.46)), ((0, -0.01, 0.24), (0.34 * WIDE, 0.33, 0.38))],
            coat, root, soft=24)
head = blob("Head", [
    ((0, 0, 0.02), (0.63, 0.53, 0.50)), ((-0.25, -0.12, -0.14), (0.33, 0.34, 0.29)), ((0.25, -0.12, -0.14), (0.33, 0.34, 0.29)),
    ((-0.095, -0.46, -0.155), (0.135, 0.12, 0.10)), ((0.095, -0.46, -0.155), (0.135, 0.12, 0.10)),
    ((0, -0.42, -0.25), (0.12, 0.11, 0.09)),
], face, root, voxel=0.013)
bpy.context.view_layer.update()


def skin(x, z, lift=0.0):
    """The point on the face at this x and z."""
    hit, spot, normal, _ = head.ray_cast((x, -3, z), (0, 1, 0))
    assert hit, f"No face at {x}, {z}"
    return spot + normal * lift, normal


ears = []
for side in (-1, 1):
    ear = empty(f"Ear {side}", head)
    ear.location = (side * 0.36, 0.02, 0.36)
    # Rounded cones, as a stack of shrinking ellipsoids.
    blob("Shell", [((side * 0.04 * t, 0.02 * t, 0.27 * t - 0.03), (0.235 * (1 - t ** 1.5) + 0.045, 0.09 * (1 - t) + 0.035, 0.09))
                   for t in [i / 9 for i in range(10)]], BLACK, ear, soft=4)
    blob("Lining", [((side * (0.04 * t - 0.012), 0.02 * t - 0.056, 0.22 * t), (0.155 * (1 - t ** 1.5) + 0.022, 0.06 * (1 - t) + 0.02, 0.06))
                    for t in [i / 9 for i in range(10)]], (0.66, 0.40, 0.36) if MOLE else (0.36, 0.20, 0.17), ear, soft=4)
    ears.append(ear)

eyes, lids = [], []
for side in (-1, 1):
    spot, normal = skin(side * 0.265, 0.025)
    look = (normal + Vector((0, -1.6, 0))).normalized()

    def ball(p):
        # In the eye's own space the pupil is at -Y.
        if (p.x / 0.074) ** 2 + (p.z / 0.098) ** 2 < 1:
            return INK
        return IRIS if (p.x / 0.121) ** 2 + (p.z / 0.133) ** 2 < 1 else INK
    eye = blob(f"Eye {side}", [((0, 0, 0), (0.137, 0.07, 0.149))], ball, head, spot, voxel=0.008, mat=GLOSS, soft=1)
    eye.rotation_euler = look.to_track_quat("-Y", "Z").to_euler()
    blob("Glint", [((-0.038, -0.066, 0.052), (0.031, 0.012, 0.035)), ((0.034, -0.066, -0.045), (0.015, 0.009, 0.016))],
         (1, 1, 1), eye, voxel=0)
    eyes.append(eye)
    arc = [skin(side * 0.265 + 0.115 * t, 0.0 - 0.05 * (1 - t * t), 0.008)[0] for t in [i / 8 - 1 for i in range(17)]]
    middle = arc[8].copy()
    shade = (0.30, 0.24, 0.22)
    lid = tube(f"Lid {side}", [p - middle for p in arc], 0.0125, shade, head)
    lid.location = middle
    lids.append(lid)

spot, _ = skin(0, -0.085)
blob("Nose", [((-0.024, 0, 0.012), (0.036, 0.03, 0.023)), ((0.024, 0, 0.012), (0.036, 0.03, 0.023)), ((0, 0, -0.012), (0.024, 0.03, 0.022))],
     (0.03, 0.022, 0.022) if MOLE else PINK, head, spot, voxel=0.006, soft=3)
for side in (-1, 1):
    tube("Mouth", [skin(side * 0.088 * t, -0.135 - 0.075 * math.sin(math.pi * (0.28 + 0.6 * t)), 0.004)[0] for t in [i / 8 for i in range(9)]],
         0.0085, (0.16, 0.07, 0.07), head)
    for k in range(3):
        start, _ = skin(side * 0.21, -0.145 - 0.035 * k)
        tube("Whisker", [start + Vector((side * 0.46 * t, -0.05 * t, (0.10 - 0.09 * k) * t - 0.09 * t * t)) for t in [i / 6 for i in range(7)]],
             0.0075, (0.9, 0.88, 0.84), head, taper=True)

LEG = [((0, 0, -0.05), (0.135, 0.14, 0.15)), ((0, 0, -0.20), (0.118, 0.12, 0.18)), ((0, 0, -0.36), (0.112, 0.115, 0.15)),
       ((0, -0.045, -0.455), (0.125, 0.155, 0.085))]
fore = [blob(f"Foreleg {s}", LEG, foreleg, root) for s in (-1, 1)]
hind = [blob(f"Hindleg {s}", LEG, hindleg, root) for s in (-1, 1)]
thigh = [blob(f"Thigh {s}", [((0, 0, 0), (0.17, 0.27, 0.25))], BLACK, root) for s in (-1, 1)]

tail, last = [], root
for i in range(12):
    r = 0.085 - 0.0022 * i
    last = blob(f"Tail {i}", [((0, 0.045, 0), (r, 0.17, r))], BLACK, last, voxel=0)
    tail.append(last)

if not MOLE:
    # The collar with its bell and bone. The real tag has an address, so this one is blank.
    collar = empty("Collar", root)
    band = tube("Band", [(0.335 * math.sin(a), -0.315 * math.cos(a), 0) for a in [i * math.tau / 48 for i in range(49)]],
                0.03, (0.03, 0.035, 0.05), collar)
    charm = empty("Charm", collar)
    charm.location = (0, -0.35, -0.03)
    blob("Bell", [((0, -0.02, -0.015), (0.04, 0.04, 0.04))], (0.75, 0.75, 0.74), charm, voxel=0, mat=METAL)
    blob("Bone", [((sx * 0.075, -0.03, -0.095 + sz * 0.028), (0.04, 0.016, 0.036)) for sx in (-1, 1) for sz in (-1, 1)]
         + [((0, -0.03, -0.095), (0.085, 0.016, 0.034))], (0.72, 0.74, 0.76), charm, voxel=0.007, mat=METAL, soft=2)

# A soft shadow, so the cat stands on something.
bpy.ops.mesh.primitive_plane_add(size=2)
shadow = bpy.context.object
shadow.name, shadow.parent = "Shadow", root
soft = bpy.data.materials.new("Shadow")
soft.use_nodes = True
nodes, links = soft.node_tree.nodes, soft.node_tree.links
nodes.clear()
coords, ramp, fade = nodes.new("ShaderNodeTexCoord"), nodes.new("ShaderNodeTexGradient"), nodes.new("ShaderNodeMath")
clear, dark, mix, end = (nodes.new(f"ShaderNode{k}") for k in ("BsdfTransparent", "Emission", "MixShader", "OutputMaterial"))
ramp.gradient_type, fade.operation = "QUADRATIC_SPHERE", "MULTIPLY"
fade.inputs[1].default_value = 0.6
dark.inputs[0].default_value = (0.02, 0.015, 0.01, 1)
links.new(coords.outputs["Object"], ramp.inputs[0])
links.new(ramp.outputs[1], fade.inputs[0])
links.new(fade.outputs[0], mix.inputs[0])
links.new(clear.outputs[0], mix.inputs[1])
links.new(dark.outputs[0], mix.inputs[2])
links.new(mix.outputs[0], end.inputs[0])
shadow.data.materials.append(soft)


def place(ob, at=None, turn=(0, 0, 0), size=(1, 1, 1)):
    if at is not None:
        ob.location = at
    ob.rotation_euler = [math.radians(a) for a in turn]
    ob.scale = size


def pulse(i, frames):
    return 1 if i in frames else 0


def pose(does, i):
    """Frame i of 12. Every action ends where it began."""
    a = i / FRAMES * math.tau
    wave, breath = math.sin(a), 0.5 - 0.5 * math.cos(a)
    shut = does == "sleep" or (does == "sit" and i == 8)
    for eye, lid in zip(eyes, lids):
        eye.scale = (0.001,) * 3 if shut else (1, 1, 1)
        lid.scale = (1, 1, 1) if shut else (0.001,) * 3
    for side, ear in zip((-1, 1), ears):
        twitch = pulse(i, (3, 5)) if does == "sit" and side > 0 else 0
        place(ear, None, (0, side * (12 + 16 * twitch), 0))
    if does == "sit":
        place(root, (0, 0, 0), (0, 0, 24))
        place(body, (0, 0.10, 0.56), (-6, 0, 0), (1, 1, 1 + 0.012 * breath))
        place(head, (0, -0.10, 1.34 + 0.010 * breath), (2, 3 * wave, -12))
        for s, leg in zip((-1, 1), fore):
            place(leg, (s * 0.155, -0.225, 0.55), (-9, 0, 0))
        for s, leg, hip in zip((-1, 1), hind, thigh):
            place(leg, (s * 0.37 * WIDE, 0.04, 0.13), (-90, 0, s * 14), (1, 1, 0.82))
            place(hip, (s * 0.35 * WIDE, 0.17, 0.25))
        base, start, bends = (0.10, 0.44, 0.13), (0, 0, -42), [(1.5 + 1.25 * k, 0, -2 + 5 * math.sin(a - k * 0.35)) for k in range(12)]
        spread, neck = (0.82, 0.74), ((0, -0.03, 0.96), (-8, 0, 0))
    elif does == "walk":
        bob = 0.018 * math.cos(2 * a)
        place(root, (-0.12, 0, 0), (0, 0, 58))
        place(body, (0, 0.18, 0.60 + bob), (84, 0, 2.5 * wave), (0.86, 0.80, 1.05))
        place(head, (0, -0.46, 1.06 + bob * 1.4), (0, 2 * wave, -22))
        for legs, y, ahead in ((fore, -0.22, 0), (hind, 0.50, math.pi / 2)):
            for s, leg in zip((-1, 1), legs):
                step = a + ahead + (0 if s > 0 else math.pi)
                place(leg, (s * 0.19, y, 0.53), (-25 * math.sin(step), 0, 0), (1, 1, 1 - 0.17 * max(0, math.cos(step))))
        for s, hip in zip((-1, 1), thigh):
            place(hip, (s * 0.21, 0.47, 0.57 + bob), (0, 0, 0), (0.95, 0.85, 0.95))
        base, start, bends = (0, 0.66, 0.72 + bob), (76, 0, 0), [(2 if k < 6 else -10, 0, 5 * math.sin(a - k * 0.45)) for k in range(12)]
        spread, neck = (0.50, 0.88), ((0, -0.31, 0.80 + bob), (38, 0, 0))
    else:
        place(root, (-0.06, 0, 0), (0, 0, 42))
        place(body, (0, 0.24, 0.36), (84, 0, 0), (1.06 + 0.02 * breath, 0.80 + 0.045 * breath, 1.0))
        place(head, (0, -0.38, 0.47 + 0.012 * breath), (8, 5, -14))
        for s, leg in zip((-1, 1), fore):
            place(leg, (s * 0.20, -0.32, 0.10), (-90, 0, -s * 6), (1, 1, 1.05))
        for s, leg, hip in zip((-1, 1), hind, thigh):
            place(leg, (s * 0.36, 0.50, 0.11), (-90, 0, s * 8), (1, 1, 0.75))
            place(hip, (s * 0.34, 0.50, 0.26), (0, 0, 0), (1.05, 1.05, 1))
        base, start, bends = (-0.18, 0.68, 0.10), (0, 0, 75), [(0, 0, 12)] * 9 + [(9 * pulse(i, (4, 5)), 0, 12)] * 2
        spread, neck = (0.72, 1.02), ((0, -0.24, 0.42), (60, 0, 0))
    place(tail[0], base, start)
    for joint, bend in zip(tail[1:], bends):
        place(joint, (0, 0.10, 0), bend)
    if not MOLE:
        place(collar, *neck)
        place(charm, None, (-neck[1][0], 5 * wave, 0))
    place(shadow, (0, 0.14, 0.004), (0, 0, 0), (*spread, 1))


ACTIONS = ("sit", "walk", "sleep")
moving = [ob for ob in scene.objects if ob.parent is None or ob in (body, head, shadow, *ears, *eyes, *lids, *fore, *hind, *thigh, *tail)
          or ob.name in ("Collar", "Charm")]
for row, does in enumerate(ACTIONS):
    for i in range(FRAMES):
        if ONLY and str(row * FRAMES + i + 1) not in ONLY:
            continue
        pose(does, i)
        for ob in moving:
            for path in ("location", "rotation_euler", "scale"):
                ob.keyframe_insert(path, frame=row * FRAMES + i + 1)
scene.frame_start, scene.frame_end, scene.render.fps = 1, FRAMES * len(ACTIONS), 12

# One soft key, a fill, and two rims that keep black fur readable on black.
for at, power, size, color in (((-2.6, -4, 4.6), 330, 3, (1, 0.95, 0.88)), ((3.6, -3.4, 1.8), 95, 4, (0.88, 0.93, 1)),
                               ((3, 3, 3.6), 420, 2, (1, 0.93, 0.84)), ((-3.2, 2.6, 2.6), 380, 2, (0.86, 0.92, 1))):
    lamp = bpy.data.objects.new("Lamp", bpy.data.lights.new("Lamp", "AREA"))
    lamp.data.energy, lamp.data.size, lamp.data.color = power, size, color
    lamp.location = at
    lamp.rotation_euler = (Vector((0, 0, 0.8)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(lamp)
world = scene.world = bpy.data.worlds.new("World")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.93, 1, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.35
camera = scene.camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
scene.collection.objects.link(camera)
camera.data.type, camera.data.ortho_scale = "ORTHO", 2.4
target = Vector((0, 0, 0.93))
camera.location = target + Vector((0, -8, 1.5))
camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()

render = scene.render
render.engine = "CYCLES"  # On a laptop CPU this beats EEVEE at so small a size.
scene.cycles.samples, scene.cycles.use_denoising = 32, True
render.film_transparent = render.use_persistent_data = True
render.resolution_x = render.resolution_y = CELL
render.image_settings.file_format, render.image_settings.color_mode = "PNG", "RGBA"
scene.view_settings.view_transform = "Standard"

# With frame numbers after the folder, render only those, large, to look at.
if ONLY:
    render.resolution_x = render.resolution_y = 384
else:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(f"assets/kitties/{NAME}.blend"), compress=True)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in (root, *root.children_recursive):
        ob.select_set(ob is not shadow)
    # One clip at 12 frames a second: sit is 1-12, walk 13-24 and sleep 25-36.
    bpy.ops.export_scene.gltf(filepath=os.path.abspath(f"assets/kitties/{NAME}.glb"), use_selection=True,
                              export_animation_mode="SCENE", export_draco_mesh_compression_enable=True)
for frame in map(int, ONLY) if ONLY else range(1, scene.frame_end + 1):
    scene.frame_set(frame)
    render.filepath = os.path.join(os.path.abspath(OUT), f"{NAME}-{frame:02d}.png")
    bpy.ops.render.render(write_still=True)
