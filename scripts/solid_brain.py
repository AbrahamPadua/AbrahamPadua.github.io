"""Cut a whole brain into 181 closed paper sections.

The former sculpture was a relief. Each sheet had one modelled edge, facing
the homepage camera, and a plain return. Here every sheet is a complete
section through a solid with two hemispheres, so its cut edge follows the
folds on the left, over the crown, down the right and along the base.

Needs Python 3 with NumPy (Blender's own Python works too). Run from the
repository root:

    python scripts/solid_brain.py
    node scripts/sculpt-paper.mjs --base

Distances are plate units: x runs front to back, y runs down from the crown
and w is the distance from the midline. One unit is a millimetre in Blender.
"""
from pathlib import Path
import sys
import numpy as np

ROWS = 128
COUNT, STEMS, FANS = 126, 27, 28
MIDLINE = -85.0          # z of the fissure. Keeps the near face where the camera expects it.
LEAN, TURN = 0.2, 20.0   # each sheet is a shallow V, folded along the midline
STEM = 0.62              # the narrow stem needs a deeper one
PITCH, SKIN = 0.24, 70.0 # how far its rim turns, and how deep that turn goes
# Stations across a sheet, from its left edge to its right edge. They match
# `across` in src/scripts/sculpture/sections.ts.
HALF = [0, .0008, .007, .022, .05, .095, .155, .23, .32, .42, .465, .488]
ACROSS = np.array(HALF + [.5] + [1 - u for u in HALF[::-1]])
OUT = Path('.impeccable/build')
WIDE, CROWN, PLUMP = 46.0, 42.0, 1.75   # reach, height of an average gyrus, and relief
GAP = 76.0               # how far the frontal lobe drops back beside the temporal pole


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, r):
    return np.exp(-(np.asarray(x) / r) ** 2)


def curve(nodes):
    """Hermite interpolation with tangents scaled to uneven nodes."""
    x, y = np.array(nodes, float).T
    m = np.empty_like(y)
    m[1:-1] = (y[2:] - y[:-2]) / (x[2:] - x[:-2])
    m[0], m[-1] = (y[1] - y[0]) / (x[1] - x[0]), (y[-1] - y[-2]) / (x[-1] - x[-2])

    def f(q):
        q = np.asarray(q, float)
        j = np.clip(np.searchsorted(x, q, 'right') - 1, 0, len(x) - 2)
        h = x[j + 1] - x[j]
        t = np.clip((q - x[j]) / h, 0, 1)
        return (y[j] + (y[j + 1] - y[j]) * t * t * (3 - 2 * t)
                + h * t * (1 - t) * ((1 - t) * m[j] - t * m[j + 1]))
    return f


def blur(a, sigma, axis=0):
    r = int(4 * sigma + 1)
    k = np.exp(-.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    pad = [(0, 0)] * a.ndim
    pad[axis] = (r, r)
    return np.apply_along_axis(lambda v: np.convolve(v, k, 'valid'), axis, np.pad(a, pad, 'edge'))


# ---------------------------------------------------------------- the hull
FRONT, REAR = 161.0, 1416.0
# Profile seen from the side. The frontal pole, temporal pole and occipital
# pole keep their places on the homepage, with the small nicks faired out.
crown = curve([
    [161, 512], [166, 452], [182, 392], [212, 325], [251, 267], [286, 230], [327, 196], [377, 162],
    [430, 134], [490, 108], [552, 87], [620, 69], [690, 55], [760, 45], [830, 39], [890, 37],
    [950, 41], [1010, 53], [1070, 73], [1130, 102], [1189, 143], [1240, 191], [1290, 252],
    [1334, 320], [1370, 391], [1396, 452], [1410, 497], [1416, 532]])
lower = curve([
    [161, 516], [166, 556], [182, 598], [212, 638], [251, 668], [300, 688], [350, 696], [400, 700],
    [440, 692], [474, 702], [506, 738], [556, 768], [606, 776], [655, 768], [700, 750], [750, 733],
    [810, 723], [870, 717], [930, 706], [990, 682], [1050, 646], [1110, 606], [1165, 584],
    [1215, 580], [1262, 599], [1306, 628], [1346, 652], [1378, 634], [1402, 594], [1416, 536]])
# Seen from above: narrow forehead, widest at the parietal lobes.
half_width = curve([
    [161, 0], [164, 34], [174, 66], [193, 107], [218, 154], [248, 208], [288, 264], [343, 312],
    [410, 348], [500, 379], [600, 408], [710, 432], [820, 447], [920, 450], [1010, 440],
    [1100, 414], [1180, 374], [1250, 322], [1310, 258], [1355, 193], [1386, 131], [1404, 84],
    [1413, 42], [1416, 0]])


def fissure(x):
    """Depth of the cleft between the hemispheres, above and below."""
    tall = lower(x) - crown(x)
    pole = np.maximum(smooth(330, 190, x), smooth(1230, 1360, x))
    return np.minimum(tall * (.27 + .22 * pole), 200), np.where(
        x < 700, smooth(470, 250, x), smooth(1200, 1350, x)) * tall * .43


def hull(x, s):
    """One hemisphere. s = -1 fissure, 0 crest, 0..1 side, 1 base, 2 midline."""
    x, s = np.broadcast_arrays(np.asarray(x, float), np.asarray(s, float))
    top, bottom, wide = crown(x), lower(x), np.maximum(half_width(x), 0)
    temporal = smooth(415, 590, x) * smooth(1120, 900, x)
    crest = .22 * wide
    foot = wide * (.36 + .27 * temporal)
    angle = np.pi * np.clip(s, 0, 1)
    upper = angle < np.pi / 2
    k = np.maximum(np.sin(angle), 0)
    inner = np.where(upper, crest, foot)
    w = inner + (wide - inner) * k ** np.where(upper, 1, .72 - .1 * temporal)
    y = top + (bottom - top) * (.5 - .5 * np.cos(angle))
    cleft, below = fissure(x)
    # Over the crest and down into the cleft.
    r = np.clip(1 + s, 0, 1)
    over = s < 0
    w = np.where(over, crest * r, w)
    y = np.where(over, top + 38 * (1 - r) ** 2 + (cleft - 38) * (1 - np.sqrt(np.maximum(0, 1 - (1 - r) ** 14))), y)
    # Under the temporal lobes and up to the stem, flatter at the forehead.
    q = np.clip(2 - s, 0, 1)
    under = s > 1
    rise = 18 + 108 * smooth(400, 500, x) * smooth(1120, 900, x) + 46 * smooth(960, 1130, x) * smooth(1380, 1290, x)
    lift = rise * (1 - smooth(.42, 1, q)) + below * (1 - np.sqrt(np.maximum(0, 1 - (1 - q) ** 10)))
    w = np.where(under, foot * q, w)
    y = np.where(under, bottom - lift, y)
    return np.stack([x, y, w], -1)


# --------------------------------------------------------------- the sulci
# How firmly each sulcus holds the surface down, how much deeper its floor is
# cut, then points on the plate (front view of the left side). The map follows
# standard lateral anatomy, so the major gyri can be named. Leave 80 to 110
# units between neighbours. Healthy gyri are broad and press against each
# other. Crowding or widening the grooves makes the brain look shrunken.
SIDE = [
    # lateral sulcus
    (4, 8, [512,716],[522,650],[548,592],[612,560],[690,528],[770,486],[850,452],[930,424],[985,384],[1010,338],[1002,296]),
    # lateral sulcus: anterior horizontal ramus
    (.8, 4, [548,592],[506,566],[462,548],[420,546]),
    # lateral sulcus: anterior ascending ramus
    (.8, 4, [560,586],[546,536],[524,492],[520,446]),
    # central sulcus
    (6, 18, [899,30],[870,86],[836,130],[830,180],[822,238],[782,280],[752,326],[744,374],[716,420],[700,462]),
    # precentral sulcus, superior part
    (5, 16, [786,72],[766,112],[754,154],[744,204]),
    # precentral sulcus, inferior part
    (1.6, 8, [706,250],[668,296],[640,344],[628,396],[606,440],[604,490]),
    # postcentral sulcus
    (1.8, 8, [984,58],[948,106],[932,158],[934,210],[906,262],[868,306],[842,354],[828,402],[806,440]),
    # superior frontal sulcus
    (2.4, 10, [744,204],[690,172],[625,188],[560,206],[495,221],[440,245],[392,284],[350,304]),
    # a branch along the superior frontal gyrus
    (.7, 3, [486,162],[528,146],[572,140]),
    (.8, 3, [628,122],[672,118],[714,104]),
    # middle frontal sulcus, in two pieces
    (.35, 0, [622,250],[566,262],[516,286]),
    (.45, 0, [446,314],[396,350],[352,384],[312,424]),
    # inferior frontal sulcus
    (2.4, 10, [646,336],[592,326],[536,352],[482,368],[438,412],[392,440],[352,486]),
    # frontopolar
    (.7, 3, [212,424],[258,392],[304,346]),
    (.5, 2, [198,498],[246,484],[290,446]),
    # frontomarginal sulcus
    (1, 5, [194,566],[244,574],[296,556],[348,550]),
    # lateral orbital sulcus
    (.35, 1, [268,640],[322,628],[374,634],[432,616]),
    # superior temporal sulcus
    (3, 6, [672,630],[755,590],[835,553],[915,520],[990,490],[1052,452],[1094,406],[1118,360],[1128,314]),
    # inferior temporal sulcus
    (1.2, 5, [812,652],[860,634],[905,608],[955,582],[1000,570],[1045,560]),
    # intraparietal sulcus
    (3, 12, [934,210],[986,200],[1042,214],[1098,224],[1150,258],[1194,304],[1234,352],[1232,398]),
    # lateral occipital sulcus
    (1.8, 6, [1318,446],[1268,440],[1210,434],[1164,452]),
    # superior parietal
    (1.4, 6, [1006,138],[1058,150],[1110,146],[1160,176],[1206,224]),
    # parieto-occipital, then superior occipital
    (.5, 2, [1286,282],[1282,322],[1300,358]),
    (1, 5, [1358,392],[1314,398],[1276,382]),
    # inferior occipital
    (1.6, 6, [1112,536],[1160,516],[1214,515],[1272,536],[1322,566],[1360,592]),
]
# The faces the camera never saw. ABOVE and BELOW give (x, distance from the
# midline). AHEAD and BEHIND give (distance from the midline, y) on a pole.
ABOVE = [
    # superior frontal, precentral, central, postcentral, intraparietal, parieto-occipital
    (5, 18, [902,14],[896,52],[884,96]),
    (1, 5, [824,30],[806,86]),
    (1.2, 6, [1000,40],[988,96]),
    (.6, 3, [1252,34],[1246,64],[1240,96]),
    (.3, 0, [1092,46],[1100,90]),
]
AHEAD = [
    (.7, 3, [112,252],[134,312],[146,366],[142,424],[122,480]),  # superior frontal
    (1, 5, [58,566],[104,588],[152,578],[196,590]),               # frontomarginal
]
BEHIND = [
    (1, 5, [36,430],[84,452],[138,428],[196,446]),                # transverse occipital
    (.8, 4, [40,546],[92,536],[146,560],[198,548]),
]
BELOW = [
    (.5, 2, [250,70],[320,78],[400,72]),
    (.4, 2, [300,150],[352,190],[410,172]),
    (.4, 2, [560,214],[650,226],[750,222],[850,214],[960,196],[1070,176],[1180,150]),
    (.4, 2, [640,318],[740,330],[840,326]),
    (.4, 2, [1230,92],[1290,84],[1340,60]),
]


def trace(points, step=6.0):
    """Even samples of a rounded path through the given points."""
    p = np.array(points, float)
    at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    q = np.linspace(0, at[-1], max(3, int(at[-1] / step)))
    return np.stack([curve(np.c_[at, p[:, k]])(q) for k in range(p.shape[1])], -1)


def meander(p, phase):
    """A drawn line is too straight for a sulcus. Let it wander a few units
    between its two ends, which stay where the map puts them."""
    way = np.gradient(p, axis=0)
    way /= np.maximum(1e-6, np.linalg.norm(way, axis=1, keepdims=True))
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    hold = smooth(0, 45, np.minimum(s, s[-1] - s))
    off = hold * (9 * np.sin(s / 34 + phase) + 2.5 * np.sin(s / 17 + 2.1 * phase))
    return p + off[:, None] * np.stack([-way[:, 1], way[:, 0]], -1)


def on_side(p):
    x, y = p.T
    x = np.clip(x, FRONT + 3, REAR - 3)
    t = np.clip((y - crown(x)) / (lower(x) - crown(x)), 0, 1)
    # The floor of a groove sits inside the hull, so from the side it looks
    # closer to mid-height than its line. Start that much further out.
    y = y - 17 * (1 - 2 * t) * smooth(0, .06, np.minimum(t, 1 - t))
    t = np.clip((y - crown(x)) / (lower(x) - crown(x)), 0, 1)
    return hull(x, np.arccos(1 - 2 * t) / np.pi)


def on_top(p, base=False):
    x, w = p.T
    fine = np.linspace(-1, .5, 400) if not base else np.linspace(2, .5, 400)
    out = []
    for xx, ww in zip(np.clip(x, FRONT + 3, REAR - 3), w):
        line = hull(xx, fine)
        out.append(line[np.argmin(np.abs(line[:, 2] - ww))])
    return np.array(out)


def on_pole(p, rear):
    out = []
    xs = np.linspace(REAR - 1.5, REAR - 260, 260) if rear else np.linspace(FRONT + 1.5, FRONT + 260, 260)
    face = hull(xs[:, None], np.linspace(-.9, 1.9, 300)[None])
    for w, y in p:
        out.append(face.reshape(-1, 3)[np.argmin(((face[..., 2] - w) ** 2 + (face[..., 1] - y) ** 2).ravel())])
    return np.array(out)


def spurs(lines, seed):
    """Short side branches. They pinch the long gyri into the soft knuckles of
    a real cortex, first on one side of a sulcus and then on the other."""
    rng = np.random.default_rng(seed)
    out = []
    for i, (strength, _, line) in enumerate(lines):
        if strength < 1:
            continue
        s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        at, sign = 40 + 26 * rng.random(), 1 if i % 2 else -1
        while at < s[-1] - 34:
            j = int(np.searchsorted(s, at))
            way = line[min(j + 2, len(line) - 1)] - line[max(j - 2, 0)]
            way /= np.linalg.norm(way)
            turn = sign * (1.12 + .3 * rng.random())
            reach = 32 + 22 * rng.random()
            t = np.linspace(0, 1, 9)[:, None]
            bend = turn - sign * .5 * t
            step = np.concatenate([way[0] * np.cos(bend) - way[1] * np.sin(bend),
                                   way[0] * np.sin(bend) + way[1] * np.cos(bend)], 1)
            q = line[j, :2] + np.cumsum(step, 0) * reach / 9
            # Leave room before the next sulcus.
            free = min((nearest(on_hull(q[-3:]), other[2])[0].min() for k, other in enumerate(lines) if k != i), default=99)
            if free > 44:
                out.append((.3, 0, on_hull(np.r_[line[j:j + 1, :2], q])))
                sign = -sign
            at += 62 + 40 * rng.random()
    return out


def on_hull(p):
    """The point of the near side straight under (x, y)."""
    x = np.clip(p[:, 0], FRONT + 3, REAR - 3)
    t = np.clip((p[:, 1] - crown(x)) / (lower(x) - crown(x)), 0, 1)
    return hull(x, np.arccos(1 - 2 * t) / np.pi)


def grow(lines, seed):
    """Fill the open cortex with short secondary sulci. Each one starts at the
    point farthest from every groove and wanders along the middle of its gap."""
    rng = np.random.default_rng(seed)
    x = FRONT + (REAR - FRONT) * (.5 - .5 * np.cos(np.linspace(.09, np.pi - .09, 190)))
    s = np.r_[np.linspace(-.86, 0, 16)[:-1], np.linspace(0, 1, 90), np.linspace(1, 1.8, 20)[1:]]
    grid = hull(x[:, None], s[None])
    pts = grid.reshape(-1, 3)
    far = np.full(len(pts), 1e9)
    for line in lines:
        far = np.minimum(far, nearest(pts, line[2])[0])
    # The pole tips, the cleft and the hidden middle of the base stay plain.
    allowed = (pts[:, 2] > 26)
    # The temporal pole and the margin over the cerebellum stay smooth and full.
    edge = (s[None] > .66) & (s[None] < 1.35)
    allowed &= ~(edge & (((x > 420) & (x < 770)) | ((x > 1010) & (x < 1350)))[:, None]).ravel()
    # The side is drawn by hand. Over the crest the gyri fill in by themselves.
    room = (84 - 26 * smooth(.12, .02, s)[None] * (smooth(1120, 1040, x) * smooth(380, 470, x))[:, None]).ravel()
    made = []
    for _ in range(90):
        score = np.where(allowed, far / room, 0)
        i = int(np.argmax(score))
        if score[i] < 1:
            break
        path = [pts[i]]
        for way in (1, -1):
            at, head, branch = pts[i], None, []
            for _ in range(13):
                d = pts - at
                r = np.linalg.norm(d, axis=1)
                ring = np.flatnonzero((r > 13) & (r < 21) & allowed)
                if not len(ring):
                    break
                u = d[ring] / r[ring, None]
                ahead = np.zeros(len(ring)) if head is None else u @ head
                if head is None:
                    if way < 0 and len(path) > 1:
                        back = path[1] - path[0]
                        ahead = u @ (-back / np.linalg.norm(back))
                        ring, ahead = ring[ahead > .5], ahead[ahead > .5]
                    if not len(ring):
                        break
                    best = ring[np.argmax(far[ring] + rng.uniform(0, 4, len(ring)))]
                else:
                    keep = ahead > .55
                    if not keep.any():
                        break
                    ring, ahead = ring[keep], ahead[keep]
                    best = ring[np.argmax(far[ring] + 12 * ahead + rng.uniform(0, 5, len(ring)))]
                if far[best] < .7 * room[best]:
                    break
                head = (pts[best] - at) / np.linalg.norm(pts[best] - at)
                at = pts[best]
                branch.append(at)
            path = path + branch if way == 1 else branch[::-1] + path
        if len(path) < 3:
            allowed[np.linalg.norm(pts - pts[i], axis=1) < 26] = False
            continue
        p = np.array(path)
        p[1:-1] = .5 * p[1:-1] + .25 * (p[2:] + p[:-2])
        line = (.8 if room[i] < 70 else .25, 2, trace(p))
        made.append(line)
        far = np.minimum(far, nearest(pts, line[2])[0])
    return made


def nearest(pts, line):
    """Distance to a polyline sampled every few units, and where it was met."""
    best = np.full(len(pts), 1e9)
    at = np.zeros(len(pts))
    lo, hi = line.min(0) - 130, line.max(0) + 130
    near = np.flatnonzero(((pts > lo) & (pts < hi)).all(1))
    for part in np.array_split(near, max(1, len(near) // 6000)):
        if not len(part):
            continue
        d = ((pts[part, None] - line[None]) ** 2).sum(-1)
        j = d.argmin(1)
        best[part] = np.sqrt(d[np.arange(len(part)), j])
        at[part] = j / (len(line) - 1)
    return best, at


def network(side):
    def vary(p, amount):
        # The right hemisphere has the same anatomy, never an exact mirror.
        if side > 0:
            return p
        q = p.copy()
        q[:, 0] += amount * (np.sin(p[:, 1] / 71 + 1.3) + .6 * np.sin(p[:, 0] / 97))
        q[:, 1] += .62 * amount * np.sin(p[:, 0] / 83 + .4)
        return q
    lines = [(d, r, on_side(vary(meander(trace(p), 1.7 * i), 13))) for i, (d, r, *p) in enumerate(SIDE)]
    lines += spurs(lines, 21 if side > 0 else 34)
    lines += [(d, r, on_top(vary(trace(p), 9))) for d, r, *p in ABOVE]
    lines += [(d, r, on_top(vary(trace(p), 7), True)) for d, r, *p in BELOW]
    lines += [(d, r, on_pole(trace(p), False)) for d, r, *p in AHEAD]
    lines += [(d, r, on_pole(trace(p), True)) for d, r, *p in BEHIND]
    return lines + grow(lines, 4 if side > 0 else 11)


def inflate(lines):
    """Blow the cortex up between its sulci, like a quilt between seams.

    Solves  u / WIDE**2 - laplacian(u) = 1  over the hull with u held down
    along every sulcus. For a gyrus of half width r the height sqrt(2 u) is a
    half circle of radius r, so neighbours meet in a narrow crease and no
    flat ground is left between them. Broad gyri level off near WIDE."""
    x = FRONT + (REAR - FRONT) * (.5 - .5 * np.cos(np.linspace(.02, np.pi - .02, 440)))
    s = np.r_[np.linspace(-1, 0, 56)[:-1], np.linspace(0, 1, 230), np.linspace(1, 2, 96)[1:]]
    p = hull(x[:, None], s[None])
    pin = np.zeros(p.shape[:2])
    crease = np.zeros(p.shape[:2])
    flat = p.reshape(-1, 3)
    for strength, notch, line in lines:
        length = np.linalg.norm(np.diff(line, axis=0), axis=1).sum()
        d, at = nearest(flat, line)
        end = smooth(0, min(46, .4 * length), np.minimum(at, 1 - at) * length)
        seam = np.exp(-(d / 4.6) ** 2).reshape(pin.shape)
        end = end.reshape(pin.shape)
        pin = np.maximum(pin, strength * (.04 + .96 * end ** 2) * seam)
        crease = np.maximum(crease, notch * end * np.exp(-(d / 11) ** 2).reshape(pin.shape))

    # Cotangent weights on the two triangles of every cell.
    a, b, c, d = p[:-1, :-1], p[1:, :-1], p[1:, 1:], p[:-1, 1:]

    def cot(o, m, n):
        u, v = m - o, n - o
        return (u * v).sum(-1) / np.maximum(1e-3, np.linalg.norm(np.cross(u, v), axis=-1))
    along = np.zeros((p.shape[0] - 1, p.shape[1]))
    around = np.zeros((p.shape[0], p.shape[1] - 1))
    along[:, :-1] += cot(c, a, b) / 2
    around[1:] += cot(a, b, c) / 2
    along[:, 1:] += cot(a, c, d) / 2
    around[:-1] += cot(c, d, a) / 2
    slant = (cot(b, c, a) + cot(d, a, c)) / 2
    along, around, slant = (np.clip(w, 1e-4, 40) for w in (along, around, slant))
    cell = (np.linalg.norm(np.cross(b - a, c - a), axis=-1) + np.linalg.norm(np.cross(c - a, d - a), axis=-1)) / 2
    mass = np.full(p.shape[:2], 1e-3)
    for m, n in ((0, 0), (0, 1), (1, 0), (1, 1)):
        mass[m:len(mass) - 1 + m, n:mass.shape[1] - 1 + n] += cell / 4
    hold = mass * (pin + WIDE ** -2)
    diagonal = hold.copy()
    diagonal[:-1] += along; diagonal[1:] += along
    diagonal[:, :-1] += around; diagonal[:, 1:] += around
    diagonal[:-1, :-1] += slant; diagonal[1:, 1:] += slant

    def apply(u):
        out = hold * u
        for w, one, two in ((along, np.s_[:-1], np.s_[1:]), (around, np.s_[:, :-1], np.s_[:, 1:]),
                            (slant, np.s_[:-1, :-1], np.s_[1:, 1:])):
            f = w * (u[one] - u[two])
            out[one] += f
            out[two] -= f
        return out
    u = np.zeros_like(mass)
    r = mass - apply(u)
    z = r / diagonal
    q, e = z.copy(), (r * z).sum()
    for _ in range(1500):
        g = apply(q)
        k = e / (q * g).sum()
        u += k * q
        r -= k * g
        if np.abs(r / diagonal).max() < 1e-2:
            break
        z = r / diagonal
        e, old = (r * z).sum(), e
        q = z + e / old * q
    # Paper cannot follow a sharp seam, so the foot of each roll is eased.
    height = np.sqrt(2 * np.maximum(u, 0) + 49) - 7
    relief = PLUMP * (height - CROWN) - crease
    # A bank steeper than this would push one page through the next.
    for axis, limit in ((0, 1.9), (1, 2.6)):
        h = np.moveaxis(relief, axis, 0)
        gap = np.moveaxis(np.linalg.norm(np.diff(p, axis=axis), axis=-1), axis, 0) * limit
        for i in range(1, len(h)):
            h[i] = np.minimum(h[i], h[i - 1] + gap[i - 1])
        for i in range(len(h) - 2, -1, -1):
            h[i] = np.minimum(h[i], h[i + 1] + gap[i])
    return x, s, blur(blur(relief, .8, 0), .8, 1)


def overlap(x, y, stations, h, line):
    """Stand the temporal lobe out in front of the frontal lobe.

    The two are only joined deep inside. On a real brain the temporal pole
    hangs clear, so in front of the lateral sulcus the surface drops away, and
    behind it the pole starts at full height. The step is steeper than a page
    leans, so one page there shows its whole face with shadow behind it."""
    way = np.gradient(line, axis=0)
    p = np.stack([x, y], -1).reshape(-1, 2)
    near = np.concatenate([((q[:, None] - line[None]) ** 2).sum(-1).argmin(1) for q in np.array_split(p, 200)])
    off = p - line[near]
    away = np.hypot(*off.T) * np.sign(way[near, 0] * off[:, 1] - way[near, 1] * off[:, 0])
    away, at = away.reshape(x.shape), (near / (len(line) - 1)).reshape(x.shape)
    hold = 1 - smooth(.2, .62, at)
    front = hold * GAP * np.exp(-(np.minimum(away, 0) / 44) ** 2) * (1 - smooth(0, 16, away))
    round_off = 1 - np.sqrt(np.clip(1 - (1 - np.clip(away / 60, 0, 1)) ** 2, 0, 1))
    pole = 14 - (GAP + 10) * round_off
    rise = hold * bell(away, 90) * (away > 0) * np.maximum(0, pole - h)
    # Both lobes keep their undersides.
    return h - front * smooth(.97, .75, stations) + rise * smooth(1.2, 1, stations)


def folds(x, stations, lines):
    """Height of the cortex over the hull at every sample of the sheets."""
    gx, gs, relief = inflate(lines)
    i = np.clip(np.searchsorted(gx, x) - 1, 0, len(gx) - 2)
    j = np.clip(np.searchsorted(gs, stations) - 1, 0, len(gs) - 2)
    f = np.clip((x - gx[i]) / (gx[i + 1] - gx[i]), 0, 1)[:, None]
    g = np.clip((stations - gs[j]) / (gs[j + 1] - gs[j]), 0, 1)[None]

    def at(a):
        return ((a[i][:, j] * (1 - g) + a[i][:, j + 1] * g) * (1 - f)
                + (a[i + 1][:, j] * (1 - g) + a[i + 1][:, j + 1] * g) * f)
    return 8 + at(relief)


# -------------------------------------------------------------- the sheets
MARKS = [27, 57, 86]
GUIDES = [curve([[y, x] for x, y in g]) for g in [
    [[500,109],[489,138],[489,172],[500,202],[481,232],[455,265],[440,302],[434,338],[417,363],[399,387],[393,420],[389,452],[386,480],[397,509],[400,539],[409,573],[421,602],[432,631],[433,661],[431,686],[430,711]],
    [[741,32],[737,71],[729,110],[723,148],[723,186],[728,222],[736,259],[742,297],[743,335],[739,373],[735,410],[732,447],[731,484],[730,521],[728,558],[726,596],[727,633],[732,672],[739,713],[744,753],[743,791]],
    [[1062,66],[1052,101],[1043,136],[1039,175],[1040,216],[1042,257],[1043,298],[1042,338],[1040,378],[1040,418],[1040,459],[1037,498],[1030,534],[1021,571],[1013,607],[1011,645],[1015,689],[1021,733],[1024,775],[1022,815],[1016,852]]]]
GRID_Y = np.arange(-40, 900, 8.0)
GRID_X = np.arange(40, 1540, 2.0)


def numbering():
    """Continuous sheet number at any point of the plate."""
    table = np.empty((len(GRID_Y), len(GRID_X)))
    n = np.linspace(0, COUNT, 1261)
    soft = [blur(g(GRID_Y), 3) for g in GUIDES]
    for j in range(len(GRID_Y)):
        a, m, b = (g[j] for g in soft)
        x = curve([[0, FRONT + 2], [4, 181], [8, 207], [14, 266 + .3 * (a - 425)], [27, a], [39, 555 + .35 * (a - 425)], [57, m], [71, 876], [86, b], [103, 1218], [121, 1385], [126, REAR]])(n)
        x = np.maximum.accumulate(x + 1e-6 * n)
        table[j] = np.interp(GRID_X, x, n)
        table[j] += np.minimum(0, GRID_X - x[0]) * .1 + np.maximum(0, GRID_X - x[-1]) * .1

    def sheet(x, y):
        i = np.clip((x - GRID_X[0]) / 2, 0, len(GRID_X) - 1.001)
        j = np.clip((y - GRID_Y[0]) / 8, 0, len(GRID_Y) - 1.001)
        a, b = i.astype(int), j.astype(int)
        f, g = i - a, j - b
        return ((table[b, a] * (1 - f) + table[b, a + 1] * f) * (1 - g)
                + (table[b + 1, a] * (1 - f) + table[b + 1, a + 1] * f) * g)
    return sheet


def slope(n):
    """The V deepens towards the forehead. The front pages must lean further
    than the homepage tilts, or black shows between them. Same as `vee`."""
    return LEAN + .13 * smooth(38, 20, n) + .11 * smooth(18, 4, n)


def pleat(n):
    """The fold is sharper right beside the cleft, so the narrow strip of each
    page along the crown still shows a face from the side."""
    return 36 * smooth(6, 24, n) * smooth(COUNT, COUNT - 24, n)


def fold_back(w, lean=LEAN, extra=0):
    r = np.hypot(w, TURN)
    return lean * r + extra * (1 - np.exp(-r / 70))


def pitch(n):
    """The turn fades towards the poles, where the pages change size fast."""
    return PITCH * smooth(2, 30, n) * smooth(COUNT, COUNT - 14, n)


def hemisphere(side, stations):
    """Sample the folded surface along x at each station around the section,
    then find where every sheet crosses it."""
    x = FRONT + (REAR - FRONT) * (.5 - .5 * np.cos(np.linspace(.006, np.pi - .006, 1500)))
    base = hull(x[:, None], stations[None])
    # A notch in the outline where the temporal pole begins. It is cut here
    # and not in `lower`, which would move the small sulci all over the brain.
    base[..., 1] -= 20 * bell(x - 496, 27)[:, None] * smooth(.6, 1, stations)
    # Normals of the smooth hull, from finite differences on the same formula.
    e = .7
    dx = hull(np.clip(x + e, FRONT, REAR)[:, None], stations[None]) - hull(np.clip(x - e, FRONT, REAR)[:, None], stations[None])
    ds = hull(x[:, None], stations[None] + .002) - hull(x[:, None], stations[None] - .002)
    normal = np.cross(ds, dx)
    normal /= np.maximum(1e-9, np.linalg.norm(normal, axis=-1, keepdims=True))
    middle = hull(x, .5)
    flip = np.sign((normal * (base - np.stack([x, middle[:, 1], 0 * x], -1)[:, None])).sum(-1))
    normal *= np.where(flip == 0, 1, flip)[..., None]
    normal = blur(blur(normal, 5, 0), 1.2, 1)
    normal /= np.maximum(1e-9, np.linalg.norm(normal, axis=-1, keepdims=True))
    lines = network(side)
    h = folds(x, stations, lines)
    h *= 1 - .9 * smooth(.55, 1, -stations) - .9 * smooth(1.55, 2, stations)
    # Keep the outline along the crest calm. The central sulcus still nicks it.
    nick = bell(x - 893, 34)[:, None]
    h = np.where(h < 8, 8 + (h - 8) * (1 - (.55 + .35 * smooth(520, 420, x)[:, None]) * (1 - nick) * bell(stations - .01, .06 + .05 * smooth(520, 420, x)[:, None])), h)
    # The narrow step onto the temporal lobes has no room for folds below.
    step = smooth(410, 450, x) * smooth(600, 540, x)
    h *= 1 - .8 * step[:, None] * smooth(.93, 1.05, stations)
    h = overlap(base[..., 0], base[..., 1], stations, h, lines[0][2][:, :2])
    # Nor has the rim over the notch between the stem and the cerebellum.
    notch = smooth(880, 930, x) * smooth(1110, 1050, x)
    h *= 1 - .75 * notch[:, None] * smooth(.8, .95, stations)
    # Fold each section within its own plane. The cut stays one smooth line
    # even at the poles, where the surface faces along the stack.
    # Folds stay shallow at the very tip, where a page is too small to hold
    # a deep one without coming to a point.
    size = smooth(-30, 190, half_width(x)) * (.48 + .52 * smooth(180, 370, x))
    size = size[:, None]
    h = 8 + (h - 8) * (1 - .3 * smooth(.45, 1, np.abs(normal[..., 0]))) * (1 - .4 * smooth(.8, .99, normal[..., 1] * -1))
    flat = np.linalg.norm(normal[..., 1:], axis=-1)
    aim = normal * [0, 1, 1] / np.maximum(flat, 1e-6)[..., None]
    reach = size / np.maximum(flat, .52)
    reach = np.where(h < 0, np.minimum(reach, .42 * half_width(x)[:, None] / np.maximum(1, -h)), size)
    pts = base + aim * (h * reach)[..., None]
    pts[..., 2] = np.maximum(pts[..., 2], 2.5 * np.minimum(1, np.minimum(1 + stations, 2 - stations) * 40))
    # Leaves spread over the crown of a gyrus and gather in the groove.
    arc = np.r_[0, np.cumsum(np.diff(x))]
    even = np.linspace(0, arc[-1], 1257)
    flat = np.stack([np.interp(even, arc, h[:, j]) for j in range(h.shape[1])], 1)
    bend = np.gradient(np.gradient(blur(flat, 9), axis=0), axis=0)
    spacing = np.clip(1 - 26 * bend, .5, 1.6)
    drift = np.cumsum(1 / spacing - 1, axis=0) * .05
    drift -= blur(drift, 62)
    drift = blur(drift, 1.5, 1)
    drift = np.stack([np.interp(arc, even, drift[:, j]) for j in range(h.shape[1])], 1)
    drift *= (smooth(FRONT, FRONT + 70, x) * smooth(REAR, REAR - 70, x))[:, None]
    sheet = numbering()
    # Pages turn back a little under the surface. Both this turn and the
    # spread depend on the depth below the hull alone, so an edge down in a
    # groove lines up with the inside of the page beside it.
    sunk = np.exp(-np.maximum(0, (30 - h) * reach) / SKIN)
    # Seen from the side the cuts follow the drawn lines, whatever the V does.
    # At the poles the pages close over the form instead.
    wide = np.maximum(0, half_width(x))[:, None]
    # The last stretch at either end curls over, which leaves a broad round
    # tip. The sheets around Audiosweep stand straight to hold its tab.
    level = np.clip((pts[..., 1] - crown(x)[:, None]) / (lower(x) - crown(x))[:, None], 0, 1)
    first = sheet(pts[..., 0], pts[..., 1])
    # Audiosweep keeps its drawn place, so its page has room to open.
    drift *= 1 - np.exp(-((first - MARKS[0]) / 7) ** 2)
    curl = np.where(first < MARKS[0], smooth(0, 11, MARKS[0] - first), smooth(4, 22, first - MARKS[0]))
    level = np.clip(level, .1 * curl, 1 - .1 * curl)
    beside = hull(x[:, None], np.arccos(1 - 2 * level) / np.pi)[..., 2]
    n = sheet(pts[..., 0], pts[..., 1])
    for _ in range(8):
        lean = slope(n)
        drawn = smooth(8, 25, n) * (1 - .65 * smooth(62, 92, n) - .35 * smooth(100, 122, n))
        shift = fold_back(pts[..., 2], lean, pleat(n)) - fold_back(wide + (beside - wide) * drawn, lean, pleat(n))
        n = .5 * n + .5 * sheet(pts[..., 0] - shift + pitch(n) * SKIN * (1 - sunk), pts[..., 1])
    n = n + drift * sunk
    out = np.empty((COUNT, len(stations), 3))
    for j in range(len(stations)):
        rise = np.maximum.accumulate(n[:, j] + 1e-7 * np.arange(len(x)))
        for d in range(3):
            out[:, j, d] = np.interp(np.arange(COUNT) + .5, rise, pts[:, j, d])
    # Ease each cut along its own length. Paper does not hold a sharp notch.
    for i, sheet in enumerate(out):
        near = smooth(27, 36, i) * smooth(74, 52, i)
        if near:
            flank = np.abs(stations - .5) <= .5
            cut = spread(sheet[flank], near)
            sheet[flank] = cut + (ease(cut, 26 * near) - cut) * smooth(500, 570, cut[:, 1:2])
        # The small pages at the forehead get rounder corners.
        sheet[:] = ease(sheet, 5 + 9 * smooth(36, 14, i))
    return out


def spread(line, amount):
    """Even out the points of a cut. A page that steps over the gap beside the
    temporal pole has none on the way, and could not turn there in a curve."""
    at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    even = np.r_[0, np.cumsum(blur(np.diff(at), 9))]
    even = at + amount * (even * at[-1] / even[-1] - at)
    return np.stack([np.interp(even, at, line[:, d]) for d in range(3)], -1)


def ease(line, radius):
    """Round a cut by the same distance everywhere, however its points fall."""
    at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
    w = np.exp(-.5 * ((at[:, None] - at[None]) / radius) ** 2)
    gap = np.gradient(at)
    w *= np.maximum(gap, 1e-3)[None]
    # Hold the two ends, which meet the other hemisphere at the fissure.
    end = np.minimum(at, at[-1] - at)
    soft = (w / w.sum(1, keepdims=True)) @ line
    return line + (soft - line) * smooth(0, 2 * radius, end)[:, None]


def cortex():
    v = np.linspace(0, 1, ROWS + 1)
    r = .5 + .5 * np.cos(np.linspace(0, np.pi, 41))
    stations = np.r_[-r[:-1], v, 1 + r[::-1][1:]]
    # order: fissure .. crest, side, base .. midline
    left, right = hemisphere(1, stations), hemisphere(-1, stations)
    top, foot = 40, 40 + ROWS
    seam = .5 * (left[:, [0, -1]] + right[:, [0, -1]])
    seam[..., 2] = 0
    left[:, [0, -1]] = right[:, [0, -1]] = seam
    left[..., 2] = MIDLINE + left[..., 2]
    right[..., 2] = MIDLINE - right[..., 2]
    L, R = left[:, top:foot + 1], right[:, top:foot + 1]
    return (L, R, bridge(left[:, top::-1], right[:, top::-1]),
            bridge(left[:, foot:], right[:, foot:]))


def bridge(left, right):
    """Join two crests across the midline. The stations are evenly placed
    between them, so a page can never fold back over itself."""
    out = np.empty((len(left), len(ACROSS), 3))
    for sheet, a, b in zip(out, left, right):
        sheet[:, 2] = a[0, 2] + (b[0, 2] - a[0, 2]) * ACROSS
        for half, line in ((slice(0, 13), a), (slice(12, None), b)):
            # 0 at the crest, 1 at the midline
            at = np.abs(line[:, 2] - line[0, 2]) / max(1e-6, abs(MIDLINE - line[0, 2]))
            at = np.maximum.accumulate(at + 1e-6 * np.arange(len(at)))
            u = ACROSS[half] * 2
            u = np.minimum(u, 2 - u)
            for d in (0, 1):
                sheet[half, d] = np.interp(u, at / at[-1], line[:, d])
    return out


def stem():
    """Pons and medulla. A round column, cut parallel to the cortex."""
    v = np.linspace(0, 1, ROWS + 1)
    t = .5 - .5 * np.cos(np.pi * v)
    # Pons in front, then a step in to the medulla.
    tip = curve([[669, 752], [716, 792], [770, 822], [826, 838], [858, 868], [880, 918], [906, 948], [946, 958]])
    L, R, T, B = [], [], [], []
    for i in range(STEMS):
        base = 675 + 10.35 * i
        side = np.sqrt(max(.3, 1 - ((i - 13) / 14.2) ** 2))

        def cut(t, w, wide, side=side, base=base, i=i):
            roof = np.interp(np.abs(w), *hull(base, np.linspace(2, 1, 60))[:, [2, 1]].T) + 5
            floor = tip(base) - 2 * np.sin(.72 * i) - 5 * (w / 90) ** 2 * side
            y = roof + (floor - roof) * t
            x = (base + 26 * smooth(742, 937, base) * (.74 + .26 * t) + .115 * (y - roof)
                 - 22 * np.sin(t * np.pi + i / 74) + 2.2 * np.sin(t * 6.3 + i * .32)
                 - 14 * bell(base - 883, 57) * smooth(841, 946, y) + fold_back(w, STEM) - fold_back(.7 * wide + 24, STEM))
            return x, y
        wide = side * (118 + 26 * bell(t - .33, .2) - 52 * smooth(.42, 1, t))
        # Every page ends in a rounded tip.
        wide = 9 + (wide - 9) * np.sqrt(np.clip(1 - (np.maximum(0, t - .6) / .401) ** 3, 0, 1))
        for out, sign in ((L, 1), (R, -1)):
            x, y = cut(t, wide, wide)
            out.append(np.stack([x, y, MIDLINE + sign * wide], -1))
        for out, end in ((T, 0), (B, 1)):
            w = wide[-end] * (1 - 2 * ACROSS)
            x, y = cut(float(end), w, wide[-end])
            out.append(np.stack([x, y + np.zeros_like(w), MIDLINE + w], -1))
    return map(np.array, (L, R, T, B))


# Paths of the cerebellar folia on the near side. The upper set runs down to
# the crease and the lower set opens out from there. Leaves between these
# seven are interpolated, so no two of them can cross.
FOLIA = {
    0: [[950,734],[955,720],[958,700],[988,667],[1031,625],[1090,599],[1140,587],[1170,584],[1184,586]],
    6: [[1015,764],[1029,725],[1022,697],[1046,656],[1097,625],[1162,608],[1222,603],[1262,610],[1275,616]],
    13: [[1071,752],[1098,734],[1121,718],[1143,707],[1184,703],[1238,703],[1288,695],[1312,693],[1318,694]],
    14: [[1071,755],[1099,741],[1122,727],[1144,717],[1184,714],[1238,714],[1289,705],[1312,702],[1318,702]],
    20: [[1026,765],[1046,772],[1079,776],[1117,780],[1164,790],[1210,797],[1257,796],[1284,789],[1291,785]],
    24: [[987,753],[1000,779],[1024,807],[1064,832],[1120,848],[1168,853],[1208,850],[1232,842],[1240,837]],
    27: [[950,737],[962,766],[984,794],[1013,826],[1052,852],[1098,868],[1138,871],[1164,868],[1174,865]],
}
KNOTS = [0, .11, .19, .31, .49, .69, .85, .952, 1]


def cerebellum():
    """Two lobes joined at the vermis. Folia run right around the back."""
    v = np.linspace(0, 1, ROWS + 1)
    t = .5 - .5 * np.cos(np.pi * v)
    L, R, T, B = [], [], [], []
    drawn = {i: np.stack([blur(curve(np.c_[KNOTS, np.array(path)[:, d]])(t), 1.6) for d in range(2)], -1)
             for i, path in FOLIA.items()}
    for i in range(FANS):
        a = min(i, FANS - 1 - i) / (FANS / 2 - 1)
        keys = [k for k in drawn if (k < FANS // 2) == (i < FANS // 2)]
        path = np.stack([drawn[k] for k in keys])
        px, py = (np.array([curve(np.c_[keys, path[:, j, d]])(i) for j in range(len(t))]) for d in range(2))
        level = py[ROWS * 5 // 8] - 706
        body = 322 * np.sqrt(1 - min(.965, abs(level) / (172 if level > 0 else 126)) ** 2)
        wide = body * (.3 + .7 * np.sin(np.pi * np.clip(.06 + .8 * t, 0, 1)) ** .8)
        wide = wide * (1 - .3 * smooth(.8, 1, t))
        # Every leaf climbs a little towards the vermis, like a shallow roof.
        # From either side its face then covers the slot above the next one.
        run = np.stack([np.gradient(px), np.gradient(py)])
        run /= np.linalg.norm(run, axis=0)
        roof = (.26, .3)
        for out, sign in ((L, 1), (R, -1)):
            out.append(np.stack([px, py, MIDLINE + sign * wide], -1))
        for out, end in ((T, 0), (B, -1)):
            w = wide[end] * (1 - 2 * ACROSS)
            r = np.abs(1 - 2 * ACROSS)
            x = px[end] + (12 * np.sqrt(np.maximum(0, 1 - r ** 5)) - 34 * bell(w, 20) * (.4 + .6 * a) if end else 0 * w)
            climb = roof[bool(end)] * (wide[end] - np.abs(w))
            out.append(np.stack([x + run[1][end] * climb, py[end] - run[0][end] * climb, MIDLINE + w], -1))
    return map(np.array, (L, R, T, B))


def sections():
    parts = [cortex(), stem(), cerebellum()]
    return [np.concatenate(p) for p in zip(*(tuple(p) for p in parts))]


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    L, R, T, B = sections()
    # The three inserts keep a row in the file. Their paths are measured
    # against the neighbouring sheets when the web data is written.
    data = np.concatenate([a.reshape(len(a), -1) for a in (L, T, B, R)], 1)
    out = np.rint(data * 16)
    assert np.isfinite(out).all() and np.abs(out).max() < 32767
    out.astype('<i2').tofile(OUT / 'sections.bin')
    print(len(L), 'closed sections,', L.shape[1], 'points on each side,', T.shape[1], 'across the crown and base')
