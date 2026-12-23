"""Trace the light on the bound sheets. scripts/light-paper.mjs runs this in Blender.

The browser cannot follow light as it bounces between two pages, and that is
what makes a stack of paper look like paper. Cycles does it once, for the
resting sculpture. Every material is grey and each lamp has one colour
channel, so one pass traces all three. The browser gets two layers: the key
light with the sky, and the side light. It balances them as the brain tilts.
"""
import json
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

PACKET = Path(".impeccable/build")
SCALE = .001
# Web model is Y-up, camera on positive Z. Blender is Z-up, camera on -Y.
BASIS = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], "f")
SAMPLES = int(sys.argv[sys.argv.index("--") + 1])
CALIPER = 1.1       # thickness of a sheet in model units
LAMPS = [           # place, watts, size: red traces the key, green the side light
    ((-1.15, -1.5, 2.1), 150, 1.2, (1, 0, 0)),
    ((1.25, -1.45, 2.0), 150, 1.2, (0, 1, 0)),
]
SKY = (0, 0, .5, 1)
KEY_SHARE, SIDE_SHARE, SKY_SHARE = .68, .13, .12   # change the look here, then trace again
# Stations from the near cut to the midline, as in src/scripts/sculpture/sections.ts.
HALF = np.array([0, .0008, .007, .022, .05, .095, .155, .23, .32, .42, .465, .488, .5])
DEPTHS, ROWS, ACROSS = 16, 129, 6   # the layout that lightTile reads in leaves.frag


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def soften(a, sigma):
    """Quiet the last of the noise along each cut."""
    r = int(3 * sigma + 1)
    k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    padded = np.pad(a, [(r, r)] + [(0, 0)] * (a.ndim - 1), "edge")
    return sum(w * padded[i:i + len(a)] for i, w in enumerate(k / k.sum()))


def unit(v):
    size = np.linalg.norm(v, axis=1, keepdims=True)
    return np.where(size > 1e-6, v / np.maximum(size, 1e-6), 0)


def quads(grid):
    return np.stack([grid[:-1, :-1], grid[1:, :-1], grid[1:, 1:], grid[:-1, 1:]], -1).reshape(-1, 4)


def stock(name, grey, through):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    face = tree.nodes.new("ShaderNodeBsdfDiffuse")
    face.inputs[0].default_value = (grey, grey, grey, 1)
    face.inputs[1].default_value = .6
    glow = tree.nodes.new("ShaderNodeBsdfTranslucent")
    glow.inputs[0].default_value = (.95 * grey, .95 * grey, .95 * grey, 1)
    mix = tree.nodes.new("ShaderNodeMixShader")
    mix.inputs[0].default_value = through
    out = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(face.outputs[0], mix.inputs[1])
    tree.links.new(glow.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], out.inputs[0])
    return material


def add(name, points, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set("co", (points @ BASIS * SCALE).astype("f").ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set("vertex_index", faces.ravel().astype("i"))
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set("loop_start", np.arange(0, faces.size, 4, dtype="i"))
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def bake(obj):
    """The light on the front of every point, and which way that front looks."""
    mesh = obj.data
    if "light" in mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes["light"])
    mesh.color_attributes.active_color = mesh.color_attributes.new("light", "FLOAT_COLOR", "POINT")
    for other in bpy.context.scene.objects:
        other.select_set(other == obj)
    bpy.context.view_layer.objects.active = obj
    start = time.time()
    bpy.ops.object.bake(type="COMBINED", margin=0)
    light = np.empty(4 * len(mesh.vertices), "f")
    mesh.color_attributes["light"].data.foreach_get("color", light)
    normal = np.empty(3 * len(mesh.vertices), "f")
    mesh.vertices.foreach_get("normal", normal)
    print(obj.name, len(mesh.vertices), "points in", round(time.time() - start), "seconds", flush=True)
    return light.reshape(-1, 4)[:, :3], -normal.reshape(-1, 3)[:, 1]


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
packet = np.fromfile(PACKET / "paper.f32", "<f4").reshape(-1, 13)
place = packet[:, :3] + packet[:, 5:8]
white, ink = stock("White", .8, .24), stock("Bookmark", .3, .05)
near, near_faces, far_faces, marks, cuts, cut_faces, heights = [], [], [], [], [], [], []
points = 0
for meta in json.loads((PACKET / "paper.json").read_text(encoding="utf-8")):
    wide, tall = meta["ribs"] + 1, meta["segments"] + 1
    grid = meta["base"] + np.arange(wide * tall).reshape(tall, wide)
    if meta["kind"]:
        marks.append(quads(grid))
        continue
    assert wide == 2 * len(HALF) - 1
    # Only the half of a page that faces the reader needs an answer.
    near.append(place[grid[:, :13]].reshape(-1, 3))
    near_faces.append(quads(np.arange(tall * 13).reshape(tall, 13) + 13 * points))
    far_faces.append(quads(grid[:, 12:]))
    # The thickness of the stock is a narrow strip across the end of the page.
    edge = place[grid[:, 0]]
    inward = place[grid[:, 2]] - edge
    side = unit(np.cross(np.gradient(edge, axis=0), inward))
    edge = edge - .05 * unit(inward - (inward * side).sum(1, keepdims=True) * side)
    cuts.append(np.stack([edge - side * CALIPER / 2, edge, edge + side * CALIPER / 2], 1).reshape(-1, 3))
    cut_faces.append(quads(np.arange(tall * 3).reshape(tall, 3) + 3 * points))
    points += tall
    heights.append(tall)
page = add("Pages", np.concatenate(near), np.concatenate(near_faces), white)
add("Far half", place, np.concatenate(far_faces), white)
add("Bookmarks", place, np.concatenate(marks), ink)
rim = add("Cut edges", np.concatenate(cuts), np.concatenate(cut_faces), white)

for spot, watts, size, channel in LAMPS:
    lamp = bpy.data.lights.new("Lamp", "AREA")
    lamp.shape, lamp.size, lamp.energy, lamp.color = "DISK", size, watts, channel
    obj = bpy.data.objects.new("Lamp", lamp)
    obj.location = spot
    obj.rotation_euler = (-Vector(spot)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(obj)
scene.world = bpy.data.worlds.new("Sky")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = SKY
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = False
scene.cycles.sample_clamp_indirect = 20
scene.cycles.max_bounces = scene.cycles.diffuse_bounces = scene.cycles.transmission_bounces = 10
scene.render.bake.target = "VERTEX_COLORS"

facing = np.empty(3 * len(rim.data.polygons), "f")
rim.data.polygons.foreach_get("normal", facing)
if (facing.reshape(-1, 3)[:, 1] < 0).mean() < .5:
    rim.data.flip_normals()
edge = bake(rim)[0]
front, toward = bake(page)
page.data.flip_normals()
back = bake(page)[0]
# A page shows the reader one side or the other. Store the one in view.
seen = smooth(-.06, .06, toward)[:, None]


def layers(light):
    r, g, b = np.maximum(0, light).T
    return np.sqrt(np.stack([KEY_SHARE * r + SKY_SHARE * b, SIDE_SHARE * g], 1))


page_light, edge = layers(front * seen + back * (1 - seen)), layers(edge)

# Sixteen depths, close together at the cut where the light changes fastest.
warp, wanted = np.cbrt(2 * HALF), np.linspace(0, 1, DEPTHS)
j = np.clip(np.searchsorted(warp, wanted) - 1, 0, len(HALF) - 2)
q = ((wanted - warp[j]) / (warp[j + 1] - warp[j]))[:, None]
tiles = np.zeros((DEPTHS + 1, ROWS, len(heights), 2), "f")
at = 0
for i, tall in enumerate(heights):
    lit = page_light[13 * at:13 * (at + tall)].reshape(tall, 13, 2).copy()
    rim_lit = edge[3 * at:3 * (at + tall)].reshape(tall, 3, 2).mean(1)
    at += tall
    lit[:, 0] = lit[:, 1]   # the strip covers the very end of the page
    lit, rim_lit = (soften(a, 1.1 * tall / ROWS) for a in (lit, rim_lit))
    row = np.linspace(0, tall - 1, ROWS)
    k = np.minimum(row.astype(int), tall - 2)
    f = (row - k)[:, None]
    lit = lit[k] * (1 - f[..., None]) + lit[k + 1] * f[..., None]
    tiles[DEPTHS, :, i] = rim_lit[k] * (1 - f) + rim_lit[k + 1] * f
    tiles[:DEPTHS, :, i] = (lit[:, j] * (1 - q) + lit[:, j + 1] * q).transpose(1, 0, 2)
full = np.array([np.percentile(tiles[..., c], 99.9) for c in range(2)])
down = -(-(DEPTHS + 1) // ACROSS)
sheet = np.zeros((down * ROWS, ACROSS * len(heights), 2), "f")
for t, tile in enumerate(tiles):
    y, x = divmod(t, ACROSS)
    sheet[y * ROWS:(y + 1) * ROWS, x * len(heights):(x + 1) * len(heights)] = tile / full
# One layer above the other, in grey.
np.rint(np.clip(sheet, 0, 1) * 255).astype("u1").transpose(2, 0, 1).tofile(PACKET / "light.raw")
print("LAMPS in leaves.frag must be vec2(" + ",".join(f"{v:.4f}" for v in full ** 2) + ")")
