"""Model Pierre and Tommy and render the poses the site needs.

scripts/cats.mjs runs this in Blender. A cat is a skeleton wrapped in smooth
volumes, then covered in combed hair. Lengths are in centimetres. It faces +X,
+Y is its left and Z is up. Pierre is thin, mostly white and black, with a
moustache. Tommy is a fat tuxedo.
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
import openvdb
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector

args = argparse.ArgumentParser()
args.add_argument("name", choices=("pierre", "tommy"))
args.add_argument("out")
args.add_argument("poses", nargs="*")
args.add_argument("--scale", type=float, default=1)
args.add_argument("--samples", type=int, default=48)
args.add_argument("--detail", type=float, default=0.6)
args = args.parse_args(sys.argv[sys.argv.index("--") + 1:])
# Blender takes a relative path from the root of the drive.
args.out = os.path.abspath(args.out)
PIERRE = args.name == "pierre"
OTHER = 1  # -1 paints each side with the coat of the other one.
rng = np.random.default_rng(7)
V = lambda *v: np.array(v, np.float32)
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
clamp = lambda v, a=0.0, b=1.0: np.minimum(np.maximum(v, a), b)


def step(a, b, x):
    t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)


lattice = rng.random((32, 32, 32, 3)).astype(np.float32) * 2 - 1


def noise(p):
    """Three smooth random numbers from -1 to 1 for each point."""
    i = np.floor(p).astype(int)
    f = (p - i).astype(np.float32)
    f = f * f * (3 - 2 * f)
    out = 0
    for corner in np.ndindex(2, 2, 2):
        weight = np.prod(np.where(corner, f, 1 - f), axis=1, keepdims=True)
        out = out + weight * lattice[tuple(((i + corner) % 32).T)]
    return out


# ---------------------------------------------------------------- volumes
def bone(p, a, b, ra, rb, flat=1.0):
    """Distance to a tapered bone, and how far along it the nearest point is."""
    scale = np.array([1, 1 / flat, 1], np.float32)
    p, a, b = p * scale, a * scale, b * scale
    ab = b - a
    t = clamp(((p - a) @ ab) / max(float(ab @ ab), 1e-6))
    return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t), t


def ball(p, center, radii):
    q = (p - center) / radii
    k = np.linalg.norm(q, axis=1)
    return k * (k - 1) / np.maximum(np.linalg.norm(q / radii, axis=1), 1e-6)


def melt(a, b, k):
    h = clamp(0.5 + 0.5 * (b - a) / k)
    return b + (a - b) * h - k * h * (1 - h)


def carve(a, b, k):
    return -melt(-a, b, k)


def surface(field, low, high, cell):
    """Mesh the zero level of a distance field."""
    size = np.ceil((high - low) / cell).astype(int) + 1
    axes = [low[i] + np.arange(size[i], dtype=np.float32) * cell for i in range(3)]
    values = np.empty(size, np.float32)
    # In slabs, so the grid never fills the memory.
    for x in range(0, size[0], 24):
        mesh = np.stack(np.meshgrid(axes[0][x:x + 24], axes[1], axes[2], indexing="ij"), -1)
        values[x:x + 24] = field(mesh.reshape(-1, 3)).reshape(mesh.shape[:3])
    grid = openvdb.FloatGrid(float(cell * 3))
    grid.copyFromArray(np.clip(values, -cell * 3, cell * 3))
    points, quads = grid.convertToQuads(isovalue=0.0)
    points = points * cell + low
    corners = points[quads]
    # Outward is where the distance grows.
    center, facing = corners.mean(1), np.cross(corners[:, 2] - corners[:, 0], corners[:, 3] - corners[:, 1])
    probe = slice(0, None, max(1, len(quads) // 2000))
    out = unit(facing[probe]) * cell
    if (field((center[probe] + out).astype(np.float32)) - field((center[probe] - out).astype(np.float32))).mean() < 0:
        quads = quads[:, ::-1]
    return points.astype(np.float32), quads


def slope(field, p, e=0.06):
    return unit(np.stack([field(p + V(*(e * (i == k) for k in range(3)))) - field(p - V(*(e * (i == k) for k in range(3))))
                          for i in range(3)], 1))


def scatter(points, quads, count):
    """Random places on a mesh, evenly spread."""
    tri = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    a, b, c = (points[tri[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(tri), count, p=area / area.sum())
    u, v = rng.random((2, count, 1), np.float32)
    over = u + v > 1
    u, v = np.where(over, 1 - u, u), np.where(over, 1 - v, v)
    return (a[pick] + u * (b[pick] - a[pick]) + v * (c[pick] - a[pick])).astype(np.float32)


# ---------------------------------------------------------------- coats
BLACK, BROWN = V(0.0105, 0.0085, 0.0075), V(0.040, 0.021, 0.013)
WHITE, CREAM = V(0.80, 0.765, 0.70), V(0.66, 0.60, 0.52)


def tinted(white, p):
    """Fur colors from a map of where the coat is white. No two hairs match."""
    vary = noise(p * 0.55)[:, :1] * 0.5 + 0.5
    loose = rng.random((len(p), 1), np.float32)
    black = BLACK + (BROWN - BLACK) * clamp(vary * 0.45 * (0.3 if PIERRE else 0.6) + (loose > 0.93) * 0.4)
    light = CREAM + (WHITE - CREAM) * clamp(0.45 + 0.5 * vary + 0.3 * (loose - 0.5))
    return np.where(white[:, None], light, black)


def oval(u, v, cu, cv, ru, rv, turn=0.0):
    c, s = math.cos(turn), math.sin(turn)
    x, y = (u - cu) * c + (v - cv) * s, (v - cv) * c - (u - cu) * s
    return (x / ru) ** 2 + (y / rv) ** 2 < 1


def face_coat(p):
    """Where the head is white. Seen from the front, u is to the viewer's right."""
    p = lifted(p) * V(1, OTHER, 1)
    q = p + noise(p * 1.7 + 9) * 0.20 + noise(p * 5) * 0.07
    x, u, v = q.T
    if PIERRE:
        # The black cap comes down over one eye and only touches the other.
        left = np.interp(v, [-9, -0.6, -0.1, 0.5, 1.3, 2.3, 3.5], [-9, -9, -3.0, -0.92, -0.62, -0.22, 0.42])
        right = np.interp(v, [-9, -0.2, 0.8, 1.5, 2.2, 2.9, 3.5], [9, 9, 2.75, 2.45, 2.00, 1.40, 0.75])
        # Black comes down behind the cheek on that side.
        white = (u > left) & (u < right) & (v < 3.5) & (x > np.where(u > 1.2, 0.9, -0.9) - 0.9 * v)
        smudge = oval(u, v, 0.66, 1.72, 0.44, 1.12, 0.26) & (x > 1)
        lip = (oval(u, v, -0.98, -0.98, 0.36, 0.20, 0.6) | oval(u, v, -0.78, -1.26, 0.20, 0.24, 0.3) | oval(u, v, 0.98, -1.12, 0.54, 0.33, -0.75)) & (x > 3)
        chin = oval(u, v, -0.30, -2.62, 0.60, 0.95, 0.2) & (x > 0.3)
        return white & ~smudge & ~lip & ~chin
    half = np.interp(v, [-9, -2.6, -1.4, -0.75, -0.2, 0.5, 1.3, 2.2, 3.2], [3.6, 3.4, 2.7, 1.9, 1.05, 0.62, 0.42, 0.28, 0.10])
    return (np.abs(u - 0.05) < half) & (v < 3.2) & (x > -1.5)


def body_coat(part, t, side, front, spine, around, hand, p):
    """Where the body is white. t runs down each part. On a leg side is 1 outside and front is 1 ahead.
    spine and around place every hair on the trunk: 0 is the hip and the back, 1 the head, 180 the belly.
    hand is 1 on the cat's left."""
    q = noise(p * V(1, OTHER, 1) * 0.45 + 3) * 0.7 + noise(p * 1.6) * 0.3
    t, spine, around = t + q[:, 0] * 0.035, spine + q[:, 0] * 0.022, around + q[:, 1] * 9
    side, front = side + q[:, 2] * 0.18, front + q[:, 1] * 0.25
    trunk, fore, hind, left = part == 0, part == 1, part == 2, hand * OTHER > 0
    below = lambda at, edge: around > np.interp(spine, at, edge)
    within = lambda c, r, d, s: ((spine - c) / r) ** 2 + ((around - d) / s) ** 2 < 1
    if PIERRE:
        # Few cats have two sides so different. Both are from a film of him.
        thigh, inside = hind & (t < 0.12), side < -0.25
        # Right: the white climbs over the shoulder, and there is a patch high on the hip.
        white = below([0, 0.12, 0.22, 0.30, 0.38, 0.45, 0.52, 0.57, 0.60, 0.65, 0.71, 0.77, 0.83, 0.90, 1],
                      [165, 148, 122, 118, 142, 130, 138, 84, 46, 34, 42, 60, 58, 68, 84])
        patch = (np.abs(spine - 0.125) < np.interp(around, [18, 40, 85], [0.050, 0.075, 0.070])) & (around > 20) & (around < 86)
        tongue = (np.abs(spine - np.interp(around, [70, 125], [0.185, 0.275])) < 0.020) & (around > 66)
        elbow = within(0.575, 0.030, 122, 28)
        right = (trunk & (white | tongue) & ~elbow) | ((trunk | thigh) & patch)
        arm = fore & ((t > 0.36) | white)
        arm &= ~((oval(t, front, 0.25, -0.95, 0.13, 0.75) | (elbow & (t < 0.3))) & (side > -0.5))
        arm &= ~(oval(t, front, 0.50, 0.75, 0.105, 0.75) | ((np.abs(t - 0.62) < 0.10) & (front < -0.55)))
        arm &= ~(inside & (t > 0.12) & (t < 0.84))
        leg = hind & ((t > 0.85) | ((np.abs(t - 0.40) < 0.022) & (front > -0.6)) | (inside & ((t > 0.62) | (t < 0.34) & (t > 0.12))))
        right |= arm | leg
        # Left: the shoulder is dark, a white tongue rises behind it, and a long sweep climbs to the rump.
        white = below([0, 0.12, 0.24, 0.34, 0.42, 0.50, 0.58, 0.64, 0.72, 0.80, 0.86, 0.91, 0.95, 1],
                      [168, 158, 144, 132, 136, 142, 132, 150, 150, 136, 98, 54, 36, 58])
        tongue = (np.abs(spine - 0.565) < np.interp(around, [46, 95, 140], [0.008, 0.026, 0.042])) & (around > 46)
        sweep = (np.abs(spine - np.interp(around, [30, 70, 135], [0.045, 0.15, 0.34])) < np.interp(around, [30, 70, 135], [0.028, 0.042, 0.056])) & (around > 30)
        other = (trunk & (white | tongue)) | ((trunk | thigh | (hind & (t < 0.18) & (front > 0))) & sweep)
        arm = fore & (t > 0.30) & ~((t > 0.39) & (t < 0.76) & (front > 0.05) & (side > -0.6)) & ~(inside & (t > 0.38) & (t < 0.86))
        leg = hind & ((t > 0.84) | ((np.abs(t - 0.39) < 0.020) & (front > 0.1) & (side > -0.25)) | (inside & ((t > 0.62) | (t < 0.34) & (t > 0.12))))
        return np.where(left, other | arm | leg, right)
    bib = trunk & below([0, 0.63, 0.69, 0.78, 0.90, 1], [400, 400, 150, 120, 96, 84])
    # Wide between his hind legs, a thin stem, then one small spot.
    belly = trunk & (below([0.02, 0.05, 0.15, 0.24, 0.38, 0.42], [400, 148, 146, 166, 171, 400]) | within(0.51, 0.035, 180, 13))
    paw = fore & (t > np.where(left, 0.965, 0.90))
    return bib | belly | paw | (hind & (t > 0.66)) | (fore & (side < -0.6) & (t > 0.10) & (t < 0.24))


# ---------------------------------------------------------------- head
EYE = V(2.62, 1.72, 0.72)
GAZE = unit(V(1, 0.27, 0.07))
WIDE, HIGH = (0.86, 0.86) if PIERRE else (0.98, 0.84)  # How large the eyes are between the lids.
LONG, JAW = (0.60, 0.20) if PIERRE else (0.80, 0.60)  # How much lower than a kitten's the nose and the chin are.
MUZZLE = V(5.5, 0, -0.55 - LONG)


def lifted(p):
    """The same place on a face with a short muzzle, which is how the face is described below."""
    p = np.array(p, np.float32)
    z = p[:, 2]
    p[:, 2] += (LONG * step(0.6, -0.5 - LONG, z) - (LONG - JAW) * step(-0.5 - LONG, -2.9 - JAW, z)) * step(0.5, 3.2, p[:, 0])
    return p


def eye_frame(side):
    out = GAZE * V(1, side, 1)
    across = unit(np.cross(V(0, 0, 1), out))
    # The outer corner sits higher than the inner one.
    up = np.cross(out, across)
    a = math.radians(15) * side
    return out, across * math.cos(a) + up * math.sin(a), up * math.cos(a) - across * math.sin(a)


def aperture(p, side, lid):
    """Below zero between the lids. lid is 1 when wide open and 0 when shut."""
    out, across, up = eye_frame(side)
    q = p - EYE * V(1, side, 1)
    x, y, depth = q @ across, q @ up, q @ out
    if lid <= 0.02:
        return np.full(len(p), 9, np.float32)
    top, low, half = (0.16 + 0.68 * lid) * HIGH, 0.60 * HIGH, 1.04 * WIDE
    arc = clamp(1 - (x / half) ** 2)
    ceiling, floor = -0.16 + (top + 0.0) * arc ** 0.62, -0.16 - (low - 0.16) * arc ** 0.75
    return np.maximum.reduce([y - ceiling, floor - y, np.abs(x) - half, -depth])


def head_field(lids, both=True):
    male = 0.97 if PIERRE else 1.15

    def field(p):
        m = lifted(p)
        m[:, 1] = np.abs(m[:, 1])
        d = ball(m, V(-1.1, 0, 0.75), V(4.1, 3.45, 3.25))
        d = melt(d, ball(m, V(0.7, 2.05 * male, -0.45), V(2.4, 1.55, 1.65)), 1.3)
        d = melt(d, ball(m, V(1.7, 0, -1.65), V(3.0, 1.55, 1.10)), 1.2)
        d = melt(d, bone(m, V(1.4, 0, 0.85), V(4.75, 0, -0.28), 2.1, 0.92)[0], 1.0)
        d = melt(d, ball(m, V(4.55, 0.82, -1.08), V(1.25, 0.98, 0.82)), 0.34)
        d = melt(d, ball(m, V(4.25, 0, -2.12), V(1.05, 0.86, 0.66)), 0.30)
        d = melt(d, ball(m, V(5.28, 0, -0.33), V(0.50, 0.56, 0.40)), 0.28)
        # In profile the far brow and eye would show as a bump on the bridge of the nose.
        far = 0 if both else np.where(p[:, 1] < 0, 0, 9)
        d = melt(d, ball(m, V(2.55, 1.95, 1.75), V(1.2, 0.95, 0.75)) + far, 0.8)
        d = melt(d, np.linalg.norm(m - EYE, axis=1) - 1.27 + far, 0.45)
        # Nostrils, the line under the nose and the mouth.
        d = carve(d, ball(m, V(5.72, 0.30, -0.42), V(0.34, 0.15, 0.12)), 0.08)
        d = carve(d, bone(m, V(5.62, 0, -0.62), V(5.42, 0, -1.22), 0.05, 0.07)[0], 0.12)
        d = carve(d, bone(m, V(5.35, 0.05, -1.35), V(4.55, 0.95, -1.82), 0.07, 0.07)[0], 0.12)
        d = carve(d, bone(m, V(4.55, 0.95, -1.82), V(3.35, 1.55, -1.72), 0.07, 0.04)[0], 0.12)
        for side, lid in zip((-1, 1), lids):
            d = carve(d, aperture(p, side, lid), 0.05)
        return d
    return field


def ear_sheet(side, turn):
    """A cupped triangle, as a grid of points with the inside facing out."""
    n, m = 26, 34
    s, t = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, m))
    wide = 2.25 * (1 - t ** 1.9) ** 0.72
    bow = s * 1.18
    x = 1.25 * (1 - np.cos(bow)) * (wide / 2.0) - 0.30 * t - 0.25 * t * t
    grid = np.stack([x, -np.sin(bow) * wide / math.sin(1.18) * 0.96 + 0.30 * t, t * 4.15], -1).astype(np.float32).reshape(-1, 3)
    back, out, around = turn
    spin = Euler((math.radians(-out), math.radians(-back), math.radians(around)), "XYZ").to_matrix()
    grid = grid @ np.array(spin, np.float32).T + V(-0.95, 2.15, 2.45)
    quads = np.array([[j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i] for j in range(m - 1) for i in range(n - 1)])
    if side < 0:
        grid, quads = grid * V(1, -1, 1), quads[:, ::-1]
    return grid, quads, s.reshape(-1), t.reshape(-1)


# ---------------------------------------------------------------- hair
class Coat:
    """Collects strands of six points until they become one object."""
    def __init__(self, detail=1.0):
        self.points, self.radii, self.colors, self.full = [], [], [], detail ** -0.5

    def add(self, roots, up, comb, length, color, lift=0.45, thick=0.020, wild=0.16, clump=0.5):
        if not len(roots):
            return
        length = np.broadcast_to(np.asarray(length, np.float32).reshape(-1, 1), (len(roots), 1)) * (0.72 + 0.5 * rng.random((len(roots), 1), np.float32))
        swirl = noise(roots * 0.8 + 5) * 0.30 + noise(roots * 2.6 + 1) * 0.22 + rng.normal(0, wild, roots.shape).astype(np.float32)
        comb = comb + swirl
        comb = unit(comb - up * (comb * up).sum(1, keepdims=True))
        # A strand leaves the skin at an angle and lies down toward its tip.
        strand, at = [roots], roots
        for j in range(1, 6):
            rise = lift * (1.25 - 0.24 * j)
            at = at + unit(comb + up * rise) * length / 5
            strand.append(at)
        strand = np.stack(strand, 1)
        if clump:
            # Tips lean toward a neighbor, which breaks the coat into locks.
            lead = np.arange(0, len(roots), 28)
            cells = np.floor(roots[lead] / 0.9).astype(int)
            table = {}
            for n, key in zip(lead, map(tuple, cells)):
                table.setdefault(key, n)
            own = np.floor((roots + noise(roots * 1.5) * 0.35) / 0.9).astype(int)
            guide = np.array([table.get(key, -1) for key in map(tuple, own)])
            has = guide >= 0
            pull = (strand[guide[has]] - strand[has]) * (np.linspace(0, 1, 6)[None, :, None] ** 1.8 * clump * 0.55)
            strand[has] += pull.astype(np.float32)
        self.points.append(strand)
        self.radii.append(np.broadcast_to(np.array([1, 1, 0.92, 0.75, 0.5, 0.12], np.float32) * thick * self.full, (len(roots), 6)))
        self.colors.append(np.broadcast_to(color, (len(roots), 3)))

    def moved(self, matrix):
        other, m = Coat(), np.array(matrix, np.float32)
        other.points = [p @ m[:3, :3].T + m[:3, 3] for p in self.points]
        other.radii, other.colors = list(self.radii), list(self.colors)
        return other

    def build(self, name):
        points, radii, colors = (np.concatenate(x) for x in (self.points, self.radii, self.colors))
        data = bpy.data.hair_curves.new(name)
        data.add_curves([6] * len(points))
        data.position_data.foreach_set("vector", points.astype(np.float32).ravel())
        data.attributes.new("radius", "FLOAT", "POINT").data.foreach_set("value", radii.astype(np.float32).ravel())
        shade = np.ones((len(points), 4), np.float32)
        shade[:, :3] = colors
        data.attributes.new("Col", "FLOAT_COLOR", "CURVE").data.foreach_set("color", shade.ravel())
        data.materials.append(HAIR)
        ob = bpy.data.objects.new(name, data)
        scene.collection.objects.link(ob)
        return ob


def solid(name, points, faces, color, material, matrix=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(points.tolist(), [], faces.tolist() if hasattr(faces, "tolist") else faces)
    shade = np.ones((len(points), 4), np.float32)
    shade[:, :3] = color
    me.color_attributes.new("Col", "FLOAT_COLOR", "POINT").data.foreach_set("color", shade.ravel())
    me.shade_smooth()
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    if matrix is not None:
        ob.matrix_world = matrix
    scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- materials
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, kind, **inputs):
    m = bpy.data.materials.new(name)
    nodes, links = m.node_tree.nodes, m.node_tree.links
    nodes.clear()
    shade, paint, end = nodes.new(kind), nodes.new("ShaderNodeAttribute"), nodes.new("ShaderNodeOutputMaterial")
    paint.attribute_name = "Col"
    links.new(paint.outputs["Color"], shade.inputs["Color" if "Color" in shade.inputs else "Base Color"])
    links.new(shade.outputs[0], end.inputs[0])
    for key, value in inputs.items():
        shade.inputs[key.replace("_", " ")].default_value = value
    return m


HAIR = material("Hair", "ShaderNodeBsdfHairPrincipled", Roughness=0.34, Radial_Roughness=0.42, Coat=0.0, Random_Roughness=0.2)
SKIN = material("Skin", "ShaderNodeBsdfPrincipled", Roughness=0.55)
WET = material("Wet", "ShaderNodeBsdfPrincipled", Roughness=0.04, IOR=1.40, Coat_Weight=0.35 if PIERRE else 1.0, Coat_Roughness=0.01)
SILVER = material("Silver", "ShaderNodeBsdfPrincipled", Roughness=0.28, Metallic=1.0)
LEATHER = material("Leather", "ShaderNodeBsdfPrincipled", Roughness=0.36)


# ---------------------------------------------------------------- building a head
def build_head(lids=(0.8, 0.8), ears=((6, 24, -34), (6, 24, -34)), pupil=0.6, look=(0, 0), detail=1.0, both=True):
    """The head in its own space, as solids and a coat to be moved together."""
    lids = lids if both else (lids[0], 0)
    field, coat, parts = head_field(lids, both), Coat(detail), []
    points, quads = surface(field, V(-6.2, -5.2, -4.2), V(6.6, 5.2, 5.0), 0.085)
    white, (x, y, z) = face_coat(points), lifted(points).T
    bridge = step(0.75, 0.25, np.abs(y)) * step(3.9, 4.7, x) * step(-0.5, 0.0, z)
    pale = V(0.74, 0.66, 0.60) + (V(0.62, 0.38, 0.33) - V(0.74, 0.66, 0.60)) * bridge[:, None]
    skin = np.where(white[:, None], pale, BLACK * 1.3)
    leather = oval(y, z, 0, -0.36, 0.62, 0.40) & (x > 5.0)
    leather |= (np.abs(y) < 0.13) & (z < -0.5) & (z > -1.2) & (x > 5.0)
    pink, dark = V(0.52, 0.20, 0.17), V(0.022, 0.016, 0.015)
    # Pierre's is a black triangle between pink wings.
    nose = np.where((PIERRE & (np.abs(y + 0.05 * OTHER) < 0.48 * clamp((z + 0.80) / 0.64)))[:, None], dark, pink)
    skin = np.where(leather[:, None], nose, skin)
    rim = np.minimum(*(np.abs(aperture(points, s, l)) for s, l in zip((-1, 1), lids)))
    skin = np.where((rim < 0.16)[:, None], V(0.012, 0.009, 0.008), skin)
    parts.append(("Face", points, quads, skin, SKIN))

    roots = scatter(points, quads, int(95000 * detail))
    up = slope(field, roots)
    x, y, z = lifted(roots).T
    bare = oval(y, z, 0, -0.36, 0.60, 0.38) & (x > 5.0)
    lid_gap = np.minimum(aperture(roots, -1, lids[0]), aperture(roots, 1, lids[1]))
    bare |= lid_gap < 0.09
    roots, up, lid_gap = roots[~bare], up[~bare], lid_gap[~bare]
    x, y, z = roots.T
    away = np.linalg.norm(roots - MUZZLE, axis=1)
    comb = unit(roots - MUZZLE) + V(-0.35, 0, 0)
    length = 0.24 + 0.50 * step(1.2, 5.0, away) + 0.75 * step(4.6, 8.5, away) * step(1.5, -2.5, z) + 0.35 * step(7, 10, away)
    length = length * (0.45 + 0.55 * step(0.05, 0.9, lid_gap))
    color = tinted(face_coat(roots), roots)
    # The mouth and the edges of the lids are dark.
    short = lifted(roots)
    groove = np.minimum(bone(short * V(1, 0, 1) + np.abs(short) * V(0, 1, 0), V(5.35, 0.05, -1.35), V(4.4, 1.05, -1.84), 0, 0)[0],
                        bone(short, V(5.6, 0, -0.62), V(5.42, 0, -1.25), 0, 0)[0])
    color = color * (0.30 + 0.70 * step(0.08, 0.22, groove))[:, None]
    for side, lid in zip((-1, 1), lids):
        if lid <= 0.02:
            # A shut eye is one dark curve.
            out, across, above = eye_frame(side)
            q = roots - EYE * V(1, side, 1)
            a, b = q @ across, q @ above
            line = (np.abs(b + 0.10 + 0.42 * clamp(1 - a * a)) < 0.13) & (np.abs(a) < 1.05) & (q @ out > 0)
            color = np.where(line[:, None], BLACK, color)
    coat.add(roots, up, comb, length, color, lift=0.42, thick=0.0165, wild=0.13, clump=0.35)

    for side, turn in zip((-1, 1), ears):
        grid, faces, s, t = ear_sheet(side, turn)
        facing = lambda at: unit(np.cross(at[:, 2] - at[:, 0], at[:, 3] - at[:, 1]))
        normal = np.zeros_like(grid)
        np.add.at(normal, faces.ravel(), np.repeat(facing(grid[faces]), 4, 0))
        normal = unit(normal)
        # The cup opens toward the front before it is turned.
        if facing(ear_sheet(side, (0, 0, 0))[0][faces])[:, 0].mean() < 0:
            normal, faces = -normal, faces[:, ::-1]
        inner = (V(0.52, 0.36, 0.35) if PIERRE else V(0.24, 0.13, 0.11)) * (1 - 0.45 * step(0.6, 1, np.abs(s)))[:, None]
        inner = inner * (1 - 0.80 * step(0.35, 0.85, t + 0.30 * s))[:, None]
        n = len(grid)
        shell = np.concatenate([grid, grid - normal * 0.10])
        paintwork = np.concatenate([inner, np.broadcast_to(BLACK * 1.4, grid.shape)])
        parts.append((f"Ear {side}", shell, np.concatenate([faces, faces[:, ::-1] + n]), paintwork, SKIN))
        pick = scatter(grid, faces, int(9000 * detail))
        near = np.argmin(((pick[::1, None] - grid[None, ::3]) ** 2).sum(-1), 1) * 3 if len(pick) < 12000 else None
        s0, t0, n0 = s[near], t[near], normal[near]
        tip = grid[(t > 0.98)].mean(0)
        rise = unit(tip - pick)
        # Short on the back.
        coat.add(pick - n0 * 0.11, -n0, rise, 0.34, tinted(np.zeros(len(pick), bool), pick), lift=0.35, thick=0.016, wild=0.12, clump=0)
        # Long pale hairs cross the opening from its front edge, and a dark hem runs around it.
        fringe = (np.abs(s0) > 0.55) & (np.abs(s0) < 0.92) & (t0 < 0.55)
        toward = grid[np.clip(near, 0, n - 1)] * 0
        toward = unit(V(0.25, 0, 0.75) + (grid[(t > 0.45) & (np.abs(s) < 0.1)].mean(0) - pick) * 0.45)
        light = np.where(rng.random((len(pick), 1)) < 0.8, V(0.62, 0.57, 0.52), BLACK * 2)
        keep = fringe & (rng.random(len(pick)) < 0.30)
        coat.add(pick[keep] + n0[keep] * 0.02, n0[keep], toward[keep], 0.95, light[keep], lift=0.35, thick=0.012, wild=0.25, clump=0.2)
        # The upper half is lined with short dark fur.
        lined = rng.random(len(pick)) < step(0.20, 0.70, t0 + 0.30 * s0) * 0.9
        coat.add(pick[lined] + n0[lined] * 0.02, n0[lined], rise[lined], 0.42, tinted(np.zeros(lined.sum(), bool), pick[lined]) * 1.5, lift=0.3, thick=0.014, clump=0)
        hem = np.abs(s0) > 0.86
        coat.add(pick[hem], n0[hem], rise[hem], 0.32, BLACK * 1.5, lift=0.5, thick=0.016, clump=0)

    for side in (-1, 1) if both else (-1,):
        out, across, above = eye_frame(side)
        rings, spokes = 60, 72
        a, b = np.meshgrid(np.linspace(0, math.pi * 0.62, rings), np.linspace(0, 2 * math.pi, spokes, endpoint=False), indexing="ij")
        turned = unit(out + across * look[0] * (1) + above * look[1])
        right = unit(np.cross(above, turned))
        top = np.cross(turned, right)
        globe = (turned * np.cos(a)[..., None] + right * (np.sin(a) * np.cos(b))[..., None] + top * (np.sin(a) * np.sin(b))[..., None]).reshape(-1, 3)
        r, angle = a.ravel(), b.ravel()
        px, py = np.sin(r) * np.cos(angle), np.sin(r) * np.sin(angle)
        slit = (px / (0.62 * pupil + 0.06)) ** 2 + (py / (0.42 + 0.30 * pupil)) ** 2
        streak = 0.86 + 0.14 * np.sin(angle * 23 + 2 * np.sin(angle * 5)) + 0.10 * np.sin(angle * 61)
        warm, cool = (V(0.44, 0.210, 0.036), V(0.35, 0.235, 0.055)) if PIERRE else (V(0.44, 0.44, 0.13), V(0.34, 0.45, 0.19))
        iris = (cool + (warm - cool) * step(0.35, 0.85, np.sin(r))[:, None]) * streak[:, None]
        iris = iris * (1 - 0.75 * step(0.80, 0.93, np.sin(r)))[:, None]
        paintwork = iris * step(0.92, 1.12, slit)[:, None] + 0.0015
        # The clear front of the eye bulges a little.
        size = 1.15 + 0.10 * step(0.95, 0.2, r)
        points = (EYE * V(1, side, 1) + globe * size[:, None]).astype(np.float32)
        quads = np.array([[i * spokes + j, (i + 1) * spokes + j, (i + 1) * spokes + (j + 1) % spokes, i * spokes + (j + 1) % spokes]
                          for i in range(rings - 1) for j in range(spokes)])
        parts.append((f"Eye {side}", points, quads, paintwork, WET))

        # Whiskers and brows.
        count = 13
        row, col = np.arange(count) % 4, np.arange(count) // 4
        base = np.stack([4.55 - col * 0.42 + rng.normal(0, 0.05, count), side * (1.45 + col * 0.12), -0.78 - LONG - row * 0.21 + rng.normal(0, 0.04, count)], 1)
        go = unit(np.stack([-0.10 - 0.20 * col + rng.normal(0, 0.08, count), np.full(count, side * 1.0), 0.20 - 0.20 * row + rng.normal(0, 0.06, count)], 1))
        brow = np.stack([2.7 + rng.normal(0, 0.1, 5), side * (1.55 + np.arange(5) * 0.13), np.full(5, 2.15)], 1)
        rise = unit(np.stack([0.25 + rng.normal(0, 0.1, 5), side * (0.15 + 0.16 * np.arange(5)), np.ones(5)], 1))
        start, way = np.concatenate([base, brow]), np.concatenate([go, rise])
        long = np.concatenate([5.6 + rng.normal(0, 0.8, count), 3.0 + rng.normal(0, 0.5, 5)])[:, None]
        droop = np.concatenate([np.full(count, -0.10), np.full(5, -0.14)])[:, None]
        k = np.linspace(0, 1, 6)[None, :, None]
        strand = start[:, None] + way[:, None] * long[:, None] * k + V(-0.55, 0, 1)[None, None] * (droop * long)[:, None] * k * k
        coat.points.append(strand.astype(np.float32))
        coat.radii.append(np.broadcast_to(np.array([1, 0.95, 0.85, 0.7, 0.5, 0.2], np.float32) * 0.026, (len(start), 6)))
        coat.colors.append(np.broadcast_to(V(0.95, 0.93, 0.90), (len(start), 3)))
    return parts, coat


# ---------------------------------------------------------------- building a body
def bend(a, c, first, second, toward):
    """The joint between two bones of fixed length."""
    span = c - a
    d = float(np.linalg.norm(span))
    d = min(max(d, abs(first - second) + 0.05), first + second - 0.02)
    along = unit(span)
    k = (first ** 2 - second ** 2 + d * d) / (2 * d)
    side = toward - along * float(toward @ along)
    return a + along * k + unit(side) * math.sqrt(max(first ** 2 - k * k, 0))


def spline(points, count):
    p = np.asarray(points, np.float32)
    p = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    out = []
    for u in np.linspace(0, len(p) - 3 - 1e-4, count):
        i, t = int(u), u - int(u)
        a, b, c, d = p[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out, np.float32)


def skeleton(pose):
    """Every bone as (part, start, end, radii, flatness, from, to along the part)."""
    # Pierre is very thin, with a tucked waist. Tommy is fat, most of all in the belly.
    limb = 0.84 if PIERRE else 1.12
    bones, paws = [], []

    def paw(part, toe, side, way, long):
        way = unit(way)
        across = unit(np.cross(V(0, 0, 1) if abs(way[2]) < 0.8 else V(1, 0, 0), way))
        top = np.cross(way, across)
        bones.append((part, toe, toe + way * long - top * 0.12, 1.25, 1.02, 1.16, 0.91, 1, side))
        for k in (-1.5, -0.5, 0.5, 1.5):
            tip = toe + way * (long + 0.48 - 0.27 * abs(k)) + across * k * 0.72 - top * 0.27
            bones.append((part, tip, tip + way * 0.52 - top * 0.10, 0.56, 0.46, 1, 0.96, 1, side))
        paws.append((toe, way, across, top, long))
    spine = spline(pose["spine"], 13)
    radii = np.interp(np.linspace(0, 1, 13), [0, 0.12, 0.3, 0.5, 0.68, 0.82, 0.92, 1], [3.2, 3.9, 3.7, 3.9, 4.5, 3.9, 3.1, 2.9] if PIERRE else [4.8, 6.6, 8.0, 8.2, 7.3, 5.4, 4.0, 3.4])
    if pose["view"] == "side":
        radii = radii * np.interp(np.linspace(0, 1, 13), [0, 0.3, 0.45, 0.62, 0.72, 0.86, 1], [1, 1, 1.09, 1.08, 0.98, 0.83, 0.80])
    for i in range(12):
        bones.append((0, spine[i], spine[i + 1], radii[i], radii[i + 1], 0.86 if PIERRE else 1.12, i / 12, (i + 1) / 12, 0))
    for side, leg in zip((-1, 1), pose["hind"]):
        hip, toe = np.array(leg[0], np.float32), np.array(leg[1], np.float32)
        aim = unit(np.array(leg[3], np.float32)) if len(leg) > 3 else V(1, side * 0.22, 0.25)
        # The angle of the foot, or its direction when the leg is in the air.
        air = np.ndim(leg[2]) > 0
        ahead = unit(V(*leg[2])) if air else V(math.cos(math.radians(leg[2])), 0, math.sin(math.radians(leg[2])))
        hock = toe - ahead * 6.6
        knee = bend(hip, hock, 9.0, 9.6, aim)
        for a, b, ra, rb, u, v in ((hip, knee, 4.7 * limb, 3.1 * limb, 0, 0.36), (knee, hock, 2.9 * limb, 1.25, 0.36, 0.70), (hock, toe, 1.08, 1.22, 0.70, 0.90)):
            bones.append((2, a, b, ra, rb, 0.72 if ra > 3.5 else 0.86, u, v, side))
        paw(2, toe, side, ahead if air else V(1, 0, 0), 1.5)
    for side, leg in zip((-1, 1), pose["fore"]):
        shoulder, toe = np.array(leg[0], np.float32), np.array(leg[1], np.float32)
        air = np.ndim(leg[2]) > 0
        ahead = unit(V(*leg[2])) if air else V(math.cos(math.radians(leg[2])), 0, math.sin(math.radians(leg[2])))
        wrist = toe - ahead * 2.6
        elbow = bend(shoulder, wrist, 8.6, 9.2, np.array(leg[3], np.float32) if len(leg) > 3 else V(-1, side * 0.10, 0))
        for a, b, ra, rb, u, v in ((shoulder, elbow, 3.3 * limb, 2.05 * limb, 0, 0.36), (elbow, wrist, 1.95 * limb, 1.18, 0.36, 0.80), (wrist, toe, 1.2, 1.22, 0.80, 0.92)):
            bones.append((1, a, b, ra, rb, 0.78 if ra > 2.5 else 0.92, u, v, side))
        paw(1, toe, side, ahead if air else V(1, 0, 0), 1.1)
    tail = spline(pose["tail"], 15)
    for i in range(14):
        a, b = np.interp([i / 14, (i + 1) / 14], [0, 0.2, 1], [1.35, 1.25, 0.72] if PIERRE else [2.0, 1.40, 0.60])
        bones.append((3, tail[i], tail[i + 1], a, b, 1, i / 14, (i + 1) / 14, 0))
    return bones, paws


def body_field(bones):
    groups = {}
    for b in bones:
        groups.setdefault((b[0], b[8]), []).append(b)

    def field(p):
        limbs = {}
        for key, own in groups.items():
            d = None
            for _, a, b, ra, rb, flat, *_ in own:
                part = bone(p, a, b, ra, rb, flat)[0]
                # The short bones of the back and the tail would bulge at every joint.
                d = part if d is None else melt(d, part, 0.12 if ra < 0.7 or key[0] in (0, 3) else 1.1)
            limbs[key] = d
        trunk = limbs.pop((0, 0))
        out = trunk
        for (part, _), d in limbs.items():
            # Legs melt into the trunk and only touch each other.
            out = np.minimum(out, melt(trunk, d, ({1: 2.6, 2: 2.8, 3: 1.6} if PIERRE else {1: 3.2, 2: 4.6, 3: 3.4})[part]))
        return out
    return field


def build_body(pose, detail=1.0, matrix=None):
    bones, paws = skeleton(pose)
    field = body_field(bones)
    ends = np.concatenate([[b[1], b[2]] for b in bones])
    points, quads = surface(field, ends.min(0) - 7.5, ends.max(0) + 7.5, 0.34)
    if pose.get("floor", True):
        points[:, 2] = np.maximum(points[:, 2], 0.02)

    def read(p):
        """Which bone each point belongs to, and where on it."""
        near = np.full(len(p), 1e9, np.float32)
        part, along, side, front, spine, hand = np.zeros(len(p), int), *np.zeros((5, len(p)), np.float32)
        flow, total = np.zeros_like(p), np.zeros((len(p), 1), np.float32)
        around = np.full(len(p), 90, np.float32)
        for kind, a, b, ra, rb, flat, u, v, of in bones:
            d, t = bone(p, a, b, ra, rb, flat)
            axis = unit(b - a)
            # The coat runs from the head to the tail, and down every leg.
            weight = np.exp(-np.maximum(d, 0) / 0.8)[:, None]
            flow += weight * (-axis if kind == 0 else axis)
            total += weight
            mine = d < near
            near = np.where(mine, d, near)
            part, along = np.where(mine, kind, part), np.where(mine, u + (v - u) * t, along)
            off = p - (a + t[:, None] * (b - a))
            if kind == 0:
                back = unit(np.cross(axis, V(0, 1, 0)) * -1)
                back = back if back @ V(-axis[2], 0, axis[0]) > 0 else -back
                angle = np.degrees(np.arctan2(np.abs(off[:, 1]), off @ back))
                # The trunk comes first, so a hair on a leg keeps its place beside it.
                around, spine = np.where(mine, angle, around), np.where(mine, along, spine)
                hand = np.where(mine, np.sign(off[:, 1]), hand)
            else:
                off = unit(off)
                side = np.where(mine, off[:, 1] * (of or 1), side)
                front = np.where(mine, off @ unit(np.cross(axis, V(0, 1, 0))), front)
                hand = np.where(mine & (of != 0), of, hand)
        return (part, along, side, front, spine, around, hand), flow / total

    white = body_coat(*read(points)[0], points)
    solid("Body", points, quads, np.where(white[:, None], CREAM * 1.1, BLACK * 1.2), SKIN, matrix)
    roots = scatter(points, quads, int(210000 * detail))
    up = slope(field, roots, 0.15)
    place, flow = read(roots)
    part, along, *_, around, _ = place
    length = np.select([part == 0, part == 1, part == 2, part == 3], [
        1.45 + (0.7 * step(110, 170, around) + 0.5 * step(0.80, 0.95, along)) * (1 if pose["view"] == "front" else 0.35),
        np.interp(along, [0, 0.36, 0.6, 0.85, 1], [1.5, 1.10, 0.62, 0.34, 0.22]),
        np.interp(along, [0, 0.36, 0.6, 0.85, 1], [1.5, 1.25, 0.66, 0.34, 0.22]),
        np.interp(along, [0, 0.2, 0.9, 1], [1.4, 1.5, 1.5, 1.2] if PIERRE else [1.4, 1.5, 1.2, 0.8]),
    ])
    keep = roots[:, 2] > (0.10 if pose.get("floor", True) else -99)
    color = tinted(body_coat(*place, roots), roots)
    for toe, way, across, top, long in paws:
        q = roots - toe
        a, b, c = q @ way, q @ across, q @ top
        gap = np.min([np.abs(b - k * 0.72) for k in (-1, 0, 1)], 0)
        toes = (a > long - 0.2) & (a < long + 2) & (np.abs(b) < 1.9) & (np.abs(c) < 1.6)
        color = np.where(toes[:, None], color * (0.22 + 0.78 * step(0.05, 0.24, gap))[:, None], color)
    coat = Coat(detail)
    coat.add(roots[keep], up[keep], flow[keep], length[keep], color[keep],
             lift=0.34, thick=0.034, wild=0.15, clump=0.6)
    if pose.get("floor", True):
        for p in coat.points:
            p[..., 2] = np.maximum(p[..., 2], 0.03)
    return coat


# ---------------------------------------------------------------- the studio
def studio(samples):
    """Soft neutral light from the front and above. The room adds its own."""
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 8
    scene.render.film_transparent = True
    scene.render.use_persistent_data = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("World")
    scene.world = world
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 0.99, 0.97, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.30
    # The dark of the pupils stays dark.
    world.cycles_visibility.glossy = False


def lamp(place, target, size, power):
    data = bpy.data.lights.new("Lamp", "AREA")
    data.size, data.energy = size, power
    ob = bpy.data.objects.new("Lamp", data)
    ob.location = place
    ob.rotation_euler = (Vector(target) - Vector(place)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    return ob


def camera(direction, center, width, size):
    data = bpy.data.cameras.new("Camera")
    data.type, data.ortho_scale = "ORTHO", width
    data.clip_end = 1000
    ob = bpy.data.objects.new("Camera", data)
    ob.location = Vector(center) + Vector(direction).normalized() * 200
    ob.rotation_euler = (-Vector(direction)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    scene.camera = ob
    scene.render.resolution_x, scene.render.resolution_y = size


# ---------------------------------------------------------------- poses
CELL, CM = 400, 0.2  # Pixels to a frame, centimetres to a pixel.


def leap(ground, eye, spine, hip, hind, slant, shoulder, fore, bent, tail, pitch=0.0, yaw=-26.0, knee=(1, 0.22, 0.25), elbow=(-1, 0.1, 0), ears=(8, 30, -34), turn=0, bow=0.0):
    """A pose in profile, traced over a frame of the attention film in its own pixels.
    turn swings him toward the room by some degrees, and bow bends his front end further round."""
    at = lambda xy, y=0.0: V((xy[0] - 200) * CM, (xy[2] if len(xy) > 2 else y) - bow * max(0, (xy[0] - 190) / 100) ** 2, (ground - xy[1]) * CM)
    side = lambda way, v: V(v[0], v[1] * way, v[2])
    return dict(
        view="side", ground=ground, eye=at(eye), pitch=pitch, yaw=yaw, floor=False, ears=(ears, ears), turn=turn,
        spine=[at(p) for p in spine], tail=[at(p) for p in tail],
        hind=[(at(hip, s * 3.3), at(toe, s * 3.0), slant, side(s, knee)) for s, toe in zip((-1, 1), hind)],
        fore=[(at(shoulder, s * 2.9), at(toe, s * 2.2), bent, side(s, elbow)) for s, toe in zip((-1, 1), fore)],
    )


LEAPS = [
    leap(302, (331, 200), [(160, 244), (176, 222), (206, 212), (242, 216), (274, 220), (294, 208)], (188, 236), [(224, 296), (216, 296)], -10,
         (270, 224), [(248, 296), (262, 296)], -78, [(150, 252), (122, 248), (92, 252), (64, 262), (42, 268)], -4),
    leap(302, (316, 157), [(148, 240), (164, 222), (196, 202), (234, 184), (266, 172), (284, 163)], (168, 240), [(198, 296), (184, 296)], -10,
         (258, 190), [(284, 236), (268, 246)], -62, [(135, 245), (108, 246), (80, 254), (52, 266), (26, 270)], 4, elbow=(-0.6, 0.1, -0.8)),
    leap(304, (324, 114), [(146, 202), (168, 190), (202, 170), (240, 152), (272, 137), (292, 124)], (152, 208), [(110, 298), (95, 298)], -62,
         (264, 156), [(312, 186), (302, 190)], -36, [(135, 205), (110, 204), (84, 212), (58, 222), (38, 224)], 8, elbow=(-0.4, 0.1, -1)),
    leap(304, (334, 87), [(152, 150), (176, 144), (212, 131), (250, 117), (282, 104), (302, 95)], (156, 160), [(72, 262), (60, 254)], -124,
         (276, 122), [(330, 152), (318, 156)], -20, [(140, 152), (112, 150), (84, 154), (54, 161), (30, 163)], 6, elbow=(-0.4, 0.1, -1)),
    leap(304, (346, 104), [(170, 136), (194, 138), (228, 134), (266, 127), (298, 118), (316, 110)], (168, 146), [(46, 228), (54, 220)], -141,
         (290, 134), [(372, 157), (358, 161)], -4, [(160, 137), (128, 132), (94, 130), (58, 127), (28, 130)], 0, elbow=(-0.3, 0.1, -1)),
    leap(304, (339, 149), [(146, 136), (170, 144), (208, 150), (250, 158), (286, 163), (308, 155)], (154, 160), [(80, 226), (100, 234)], -136,
         (284, 178), [(346, 260), (326, 262)], -52, [(135, 133), (108, 128), (80, 128), (52, 133), (28, 138)], -6),
    leap(307, (339, 197), [(142, 158), (166, 166), (206, 174), (246, 188), (280, 204), (306, 202)], (154, 184), [(142, 258), (156, 262)], -62,
         (276, 218), [(334, 300), (308, 301)], -44, [(130, 152), (106, 148), (80, 152), (54, 164), (32, 178)], -10),
    leap(310, (342, 209), [(148, 226), (168, 208), (206, 198), (246, 206), (282, 218), (308, 214)], (170, 226), [(192, 304), (174, 304)], -36,
         (274, 230), [(284, 304), (264, 304)], -76, [(138, 230), (112, 232), (82, 240), (52, 252), (25, 256)], -4),
]
# Low on all fours, ready to go: how he sits anywhere but in his box.
CROUCH = leap(304, (328, 213), [(150, 254), (168, 231), (204, 219), (240, 222), (270, 232), (294, 228)], (176, 246), [(234, 297), (218, 297)], 0,
              (266, 246), [(292, 297), (276, 297)], -30, [(142, 254), (122, 270), (98, 282), (74, 285), (54, 278)], -3, yaw=-34, ears=(22, 40, -62))
# Up on straight forelegs with his hind legs folded, staring: how he watches anything new.
WATCH = leap(304, (315, 145), [(158, 227), (174, 210), (206, 198), (238, 189), (264, 180), (281, 166)], (184, 221), [(226, 297), (209, 297)], 0,
             (264, 199), [(284, 297), (268, 297)], -82, [(149, 233), (127, 256), (100, 275), (72, 281), (50, 271)], 0, yaw=-38, ears=(4, 26, -28))
# Round to the other way. The head goes first and the far foreleg crosses in front.
TURNS = [
    leap(304, (312, 184), [(150, 250), (168, 229), (204, 216), (240, 211), (268, 208), (288, 196)], (177, 243), [(218, 297), (201, 297)], 0,
         (266, 224), [(284, 297), (286, 289)], -74, [(142, 253), (121, 269), (96, 281), (72, 284), (52, 276)], -2, yaw=-84, turn=-34, bow=3.5),
    leap(304, (306, 176), [(150, 246), (168, 225), (204, 211), (240, 204), (268, 202), (288, 191)], (177, 240), [(212, 297), (196, 297)], 0,
         (266, 218), [(268, 297, -2.6), (294, 297, -7.2)], -76, [(142, 250), (121, 266), (96, 278), (72, 282), (52, 274)], -4, yaw=-128, turn=-82, bow=3.5),
]


def bust(yaw=0, lids=(0.86, 0.86), pupil=0.45, ears=None, pitch=0, roll=0, up=0.0, look=(0, 0)):
    """Lying in the box and looking out of it, from the front."""
    ears = ears or (4, 30, -30)
    return dict(
        view="front", eye=V(15.6, 0.0, 19.6 + up), pitch=pitch, yaw=yaw, roll=roll, lids=lids, pupil=pupil, ears=(ears, ears), look=look,
        spine=[(-24, 0, 7), (-18, 0, 9.5), (-10, 0, 10), (-2, 0, 9.5), (5, 0, 11), (9.5, 0, 14)],
        tail=[(-26, 0, 5), (-30, 3, 3), (-32, 8, 2), (-30, 13, 2)],
        hind=[],  # Out of sight in the box.
        fore=[((4, s * 3.6, 9.5), (17.5, s * 2.6, 1.4), -3, (-1, s * 0.4, -0.6)) for s in (-1, 1)],
    )


BUSTS = [
    bust(-40, look=(0, 0)), bust(-19), bust(0), bust(19), bust(40),
    bust(0, lids=(0, 0), pitch=-3), bust(4, lids=(0.20, 0.20), pitch=-10, roll=-3, up=-0.9),
    bust(0, lids=(1, 1), pupil=0.68, ears=(-72, -17, 127), up=-1.6, pitch=2),
]


def lie(eye, yaw=-62, pitch=0, roll=0, lids=(0.62, 0.62), pupil=0.4, ears=(6, 30, -34), tail=None, flop=None, hind=None, fore=None):
    """Stretched out on a ledge, or turned over by some degrees with his belly to the room.
    The body is posed as if it stood, so a leg in the air points down here."""
    pose = dict(view="ledge", eye=V(*eye), yaw=yaw, pitch=pitch, roll=roll, lids=lids, pupil=pupil, ears=(ears, ears))
    if flop is None:
        return dict(
            pose, spine=[(-18, 0, 6.6), (-13.5, 0, 8.6), (-6, 0, 8.8), (1.5, 0, 8.6), (8, 0, 9.2), (12.5, 0, 12.0)],
            tail=tail or [(-20, 0, 5), (-25, -3, 2.6), (-25.5, -9, 1.7), (-19, -13, 1.6), (-11, -14.2, 1.6), (-5, -14, 1.6)],
            hind=[((-11.5, s * 6.2, 7.4), (-2.5, s * 9.4, 1.3), -6) for s in (-1, 1)],
            fore=[((7, -3.4, 8.4), (22, -3.4, 1.4), -3, (-1, -0.5, -0.5)), ((7, 3.4, 8.4), (19, 2.2, 1.4), -3, (-1, 0.4, -0.5))],
        )
    # His tail stays on the ledge while the rest of him goes over.
    c, s = math.cos(math.radians(flop)), math.sin(math.radians(flop))
    ground = [(-24.5, -1.5, 5.5), (-27.5, -6, 2.2), (-25, -11.5, 1.6), (-18.5, -13.4, 1.5), (-12.5, -12.8, 2.0), (-8.5, -13.6, 3.4)]
    return dict(
        pose, flop=flop, lift=9.4, floor=False,
        spine=[(-19, 0, -0.5), (-13.5, 0, 1), (-6, 0, 2), (2, 0, 2), (8.5, 0, 1.5), (12.5, 0, 0.5)],
        tail=[(-20, 0, 1), *((x, y * c + (z - 9.4) * s, (z - 9.4) * c - y * s) for x, y, z in ground)], hind=hind, fore=fore,
    )


LIES = [
    lie((17.5, -2.5, 19.5)),
    lie((17.5, -2.5, 19.5), lids=(0, 0)),
    lie((17.0, -2.0, 22.4), yaw=-48, pitch=20, roll=-10, lids=(0, 0), ears=(12, 40, -44)),
    lie((17.5, -2.5, 21.6), yaw=-74, pitch=9, lids=(0.9, 0.9), pupil=0.75, tail=[(-20, 0, 5), (-25, -2, 4), (-29, -4, 8), (-29.5, -5, 14), (-26.5, -5.5, 18)]),
    # On the way over, then on his back with his paws folded, then asking for more.
    lie((20.5, -4.6, 9.0), yaw=-68, pitch=4, roll=-48, lids=(0.4, 0.4), flop=-82,
        hind=[((-12, -4, 0), (-9, -5, -15), (0.3, -0.2, -0.95)), ((-12, 4, 0), (-3, 5, -14), (0.7, 0.2, -0.7))],
        fore=[((7.5, -3, -1.5), (15, -4, -11), (0.6, 0, -0.8)), ((7.5, 3, -1.5), (12, 3.5, -12.5), (0.4, 0, -0.9))]),
    lie((21.5, -4.0, 5.6), yaw=-74, pitch=8, roll=-104, flop=-158,
        hind=[((-12.5, -4, -1), (-21, -8, -8.5), (-0.75, -0.2, -0.65)), ((-12.5, 4, -1), (-18.5, 9, -11), (-0.7, 0.25, -0.65))],
        fore=[((7.5, -3, -2), (12.5, -4.5, -11.5), (0.75, 0, 0.55)), ((7.5, 3, -2), (10.5, 5, -11), (0.7, 0.1, 0.65))]),
    lie((21.5, -4.0, 5.6), yaw=-70, pitch=14, roll=-112, lids=(0, 0), flop=-158,
        hind=[((-12.5, -4, -1), (-24, -8, -8.5), (-0.85, -0.2, -0.5)), ((-12.5, 4, -1), (-21, 9, -10.5), (-0.8, 0.25, -0.55))],
        fore=[((7.5, -3, -2), (17.5, -6, -14.5), (0.6, -0.1, -0.75)), ((7.5, 3, -2), (10.5, 5, -11), (0.7, 0.1, 0.65))]),
    # The first and the last part of rolling over.
    lie((19.5, -3.6, 14.2), yaw=-66, pitch=6, roll=-24, lids=(0.2, 0.2), flop=-40,
        hind=[((-12, -4, 0), (-5, -5.5, -11), (0.75, -0.2, -0.6)), ((-12, 4, 0), (-4, 5, -6.5), (0.9, 0.1, -0.3))],
        fore=[((7.5, -3, -1.5), (17, -4, -9.5), (0.85, 0, -0.5)), ((7.5, 3, -1.5), (19, 4.2, -5), (0.95, 0, -0.2), (-0.5, -0.4, 0.6))]),
    lie((21.2, -4.4, 6.8), yaw=-71, pitch=6, roll=-78, lids=(0.3, 0.3), flop=-120,
        hind=[((-12.2, -4, -0.5), (-15, -6.5, -13.5), (-0.2, -0.2, -0.95)), ((-12.2, 4, -0.5), (-11, 7, -13.5), (0, 0.25, -0.97))],
        fore=[((7.5, -3, -1.8), (14.5, -4.2, -12.5), (0.9, 0, -0.3)), ((7.5, 3, -1.8), (12, 4.2, -13), (0.8, 0, -0.5))]),
]
# Blinks, while he hopes for food and on his back.
LIES += [{**LIES[i], "lids": (0, 0)} for i in (3, 5)]
SIDES = {**{f"leap-{i}": p for i, p in enumerate(LEAPS)}, "crouch": CROUCH, "watch": WATCH, **{f"turn-{i}": p for i, p in enumerate(TURNS)}}
POSES = {
    "tommy": {f"lie-{i}": p for i, p in enumerate(LIES)},
    # The site mirrors him when he faces left. These wear the coat of his other side, so it comes out right.
    "pierre": {**SIDES, **{f"{name}-left": {**p, "other": -1} for name, p in SIDES.items()}, **{f"bust-{i}": p for i, p in enumerate(BUSTS)}},
}


def collar(over, low, high, field):
    """A black strap with a bell and a blank tag. It lies in the fur all the way round."""
    axis = (high - low).normalized()
    front = (Vector((0.5, 0, -1)) - axis * axis.dot(Vector((0.5, 0, -1)))).normalized()
    near = (over.inverted().to_3x3() @ Vector((0.15, -1, 0))).normalized()
    near = (near - axis * near.dot(axis)).normalized()
    hang = (front + near * 1.4).normalized()
    across, middle = axis.cross(hang), low.lerp(high, 0.54)
    ways = [np.array(hang * math.cos(a) + across * math.sin(a), np.float32) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)]
    reach = np.linspace(2, 5.4, 60, dtype=np.float32)
    # From the middle outward to just above the skin. A strap has no dents.
    snug = np.array([reach[np.argmax(np.append(field(np.array(middle, np.float32) + reach[:-1, None] * way) > 0.25, True))] for way in ways])
    snug = np.mean([np.roll(snug, k) for k in range(-3, 4)], 0)
    ring = [middle + Vector(way.tolist()) * float(r) for way, r in zip(ways, snug)]
    points, faces = [], []
    for i, p in enumerate(ring):
        out = (p - middle).normalized()
        points += [p - axis * 0.45, p - axis * 0.45 + out * 0.25, p + axis * 0.45 + out * 0.25, p + axis * 0.45]
        faces += [[i * 4 + k, i * 4 + (k + 1) % 4, ((i + 1) % 64) * 4 + (k + 1) % 4, ((i + 1) % 64) * 4 + k] for k in range(4)]
    solid("Collar", np.array(points, np.float32), faces, V(0.012, 0.011, 0.011), LEATHER, over)
    down = over.inverted().to_3x3() @ Vector((0, 0, -1))
    a, b = np.meshgrid(np.linspace(0, math.pi, 14), np.linspace(0, 2 * math.pi, 20, endpoint=False), indexing="ij")
    ball = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1).reshape(-1, 3)
    quads = [[i * 20 + j, (i + 1) * 20 + j, (i + 1) * 20 + (j + 1) % 20, i * 20 + (j + 1) % 20] for i in range(13) for j in range(20)]
    for where, radii in ((hang * float(snug[0] + 0.5) + down * 0.6, (0.62, 0.62, 0.62)), (hang * float(snug[0] + 0.6) + down * 1.9, (0.16, 0.95, 0.62))):
        solid("Silver", (ball * V(*radii) + np.array(middle + where, np.float32)).astype(np.float32), quads, V(0.55, 0.55, 0.56), SILVER, over)


PIVOT = Matrix.Translation((4, 0, 0))


def build(pose, detail):
    turn = Matrix.Rotation(math.radians(pose.get("yaw", 0)), 4, "Z") @ Matrix.Rotation(-math.radians(pose.get("pitch", 0)), 4, "Y") @ Matrix.Rotation(math.radians(pose.get("roll", 0)), 4, "X")
    # A flop or a turn moves the finished body. The head keeps its own direction.
    over = Matrix.Translation((0, 0, pose.get("lift", 0))) @ Matrix.Rotation(math.radians(pose.get("flop", 0)), 4, "X")
    if "turn" in pose:
        over = PIVOT @ Matrix.Rotation(math.radians(pose["turn"]), 4, "Z") @ PIVOT.inverted()
    # The pose says where the eyes are. In profile that is the near one.
    eye, spot = Vector((3.4, 0, 0.72)), Vector([float(v) for v in pose["eye"]])
    head = Matrix.Translation((over @ spot if "turn" in pose else spot) - turn @ eye) @ turn
    nape = head @ Vector((-2.4, 0, -0.2))
    neck = [Vector([float(v) for v in pose["spine"][-1]]), over.inverted() @ nape]
    parts, coat = build_head(pose.get("lids", (0.8, 0.8)), pose.get("ears", ((8, 30, -34),) * 2), pose.get("pupil", 0.5), pose.get("look", (0, 0)), detail, pose["view"] != "side" or pose["turn"] != 0)
    for name, points, faces, color, mat in parts:
        solid(name, points, faces, color, mat, head)
    coat.moved(head).build("Head coat")
    pose = {**pose, "spine": [*pose["spine"], np.array(neck[1], np.float32)]}
    if not PIERRE:
        collar(over, *neck, body_field(skeleton(pose)[0]))
    # The same fur whatever his face does, or his back would flicker as he blinks.
    global rng
    rng = np.random.default_rng(7)
    body = build_body(pose, detail, over)
    body.moved(over).build("Body coat")
    return head, over


def landmarks(pose, head, over):
    """Where the picture has its eyes, an ear, the tail and the feet, in pixels from the top left."""
    bpy.context.view_layer.update()

    def at(point):
        x, y, _ = world_to_camera_view(scene, scene.camera, point)
        return [round(x * CELL), round((1 - y) * CELL)]
    both = pose["view"] == "front" or pose.get("turn")
    eyes = [at(head @ Vector((3.6, s * 1.78, 0.72))) for s in ((-1, 1) if both else (-1,))]
    found = {"ground": at(Vector((0, 0, 0)))[1], "eyes": eyes, "ear": [at(head @ Vector(p)) for p in ((-0.9, -2.3, 2.6), (-1.6, -4.0, 6.4))]}
    if pose["view"] == "side":
        body = lambda p: at(over @ Vector([float(v) for v in p]))
        found.update(base=body(pose["tail"][0]), tip=body(pose["tail"][-1]), hind=body(pose["hind"][0][1])[0], fore=body(pose["fore"][0][1])[0],
                     mid=body((pose["hind"][0][0] + pose["fore"][0][0]) / 2))
    return found


def clear():
    for ob in list(scene.objects):
        bpy.data.objects.remove(ob)
    bpy.data.orphans_purge(do_recursive=False)


def main():
    studio(args.samples)
    size, found = round(CELL * args.scale), {}
    for name in args.poses or POSES[args.name]:
        pose = POSES[args.name][name]
        global OTHER
        OTHER = pose.get("other", 1)
        place = build(pose, args.detail)
        if pose["view"] == "side":
            middle = Vector((0, 0, (pose["ground"] - CELL / 2) * CM))
            lamp(middle + Vector((45, -110, 95)), middle, 70, 330000)
            lamp(middle + Vector((-90, 20, 110)), middle, 50, 260000)
            camera((0, -1, 0), middle, CELL * CM, (size, size))
        elif pose["view"] == "ledge":
            # The page behind him is black, so a light from behind draws his outline.
            middle, up = Vector((-1.5, 0, 20)), "flop" in pose
            lamp(middle + Vector((50, -95, 85)), middle, 70, 260000 if up else 170000)
            lamp(middle + Vector((-30, 115, 50)), middle, 50, 150000)
            camera((0.05, -1, 0.10), middle, 64, (size, size))
        else:
            middle = Vector((0, 0, 17))
            lamp((95, -45, 80), middle, 60, 200000)
            # Two lights in an eye look like tears.
            lamp((70, 80, 45), middle, 60, 70000).visible_glossy = False
            lamp((-50, 0, 90), middle, 50, 110000)
            camera((1, 0, 0.06), middle, 22, (size, size))
        scene.render.filepath = os.path.join(args.out, name + ".png")
        bpy.ops.render.render(write_still=True)
        found[name] = landmarks(pose, *place)
        print("done", name, flush=True)
        clear()
        # After every frame, so a stopped run keeps what it has.
        with open(os.path.join(args.out, "-".join(["landmarks", *args.poses]) + ".json"), "w") as file:
            json.dump(found, file)


if __name__ == "__main__":
    main()
