"""Draws the symbols on the loose sheets in pencil: public/art/pencil-*.webp.

Lines and shading are laid down as pressure, and the tooth of the paper decides
where the lead catches. The lamp is up on the left. Run: python scripts/pencil.py
"""
import re
from pathlib import Path
import numpy as np
from PIL import Image, ImageChops, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates
from scipy.stats import norm

ROOT = Path(__file__).parent.parent
GRAPHITE = 49
LAMP = -0.52, -0.6


class Sheet:
    def __init__(self, box, long_side, seed):
        self.x, self.y, w, h = box
        self.k = long_side / max(w, h)
        self.size = round(w * self.k), round(h * self.k)
        self.rng = np.random.default_rng(seed)
        self.X, self.Y = np.meshgrid(self.x + np.arange(self.size[0]) / self.k, self.y + np.arange(self.size[1]) / self.k)
        noise = lambda s: (lambda n: (n - n.mean()) / n.std())(gaussian_filter(self.rng.standard_normal(self.size[::-1]), s))
        # Fine tooth, with a broader unevenness under it, spread evenly over 0 to 1.
        self.tooth = norm.cdf(0.97 * noise(0.8) + 0.24 * noise(2.6))
        self.lines = np.zeros(self.size[::-1])
        self.tone = np.zeros(self.size[::-1])

    def stroke(self, points, width, pressure, wobble=0.4, overshoot=0.0):
        """One pass of the point along a smooth line through the points."""
        p = dense(np.asarray(points, float))
        if overshoot:
            for end, inner in ((0, 1), (-1, -2)):
                d = p[end] - p[inner]
                p[end] = p[end] + d / (np.linalg.norm(d) + 1e-9) * overshoot * self.rng.uniform(0.2, 1)
        t = np.linspace(0, 1, len(p))
        # The hand drifts slowly. It never shakes.
        drift = sum(self.rng.normal(0, wobble / f, 2) * np.sin(2 * np.pi * (f * t[:, None] * 0.9 + self.rng.random(2))) for f in (1, 2, 3.3))
        p = (p + drift - (self.x, self.y)) * self.k * 2
        press = pressure * (1 + 0.2 * np.sin(2 * np.pi * (t * self.rng.uniform(0.6, 1.8) + self.rng.random())))
        # It leans harder on the side away from the lamp, and lifts at the ends.
        press = press * (0.78 + 0.44 * np.clip(p.sum(1) / sum(self.size) / 2, 0, 1))
        press = press * np.clip(np.minimum(t, 1 - t) / 0.07 + 0.7, 0, 1)
        lay = Image.new('L', (self.size[0] * 2, self.size[1] * 2))
        ink = ImageDraw.Draw(lay)
        r = width * self.k
        for a, b, v in zip(p, p[1:], press):
            v = int(255 * min(1, v))
            ink.line([*a, *b], fill=v, width=max(1, round(2 * r)))
            ink.ellipse([b[0] - r, b[1] - r, b[0] + r, b[1] + r], fill=v)
        lay = gaussian_filter(np.asarray(lay.resize(self.size, Image.BOX), float) / 255, 0.2 * r)
        self.lines = 1 - (1 - self.lines) * (1 - 0.86 * lay)

    def line(self, points, width=0.5, pressure=0.6, passes=2, **more):
        for i in range(passes):
            self.stroke(points, width * (1 - 0.18 * i), pressure * (1 - 0.25 * i), **more)

    def inside(self, shapes):
        """Signed distance to the outline of the shapes, positive inside."""
        area = Image.new('1', self.size)
        for shape in shapes:
            one = Image.new('1', self.size)
            ImageDraw.Draw(one).polygon([tuple(p) for p in (np.asarray(shape) - (self.x, self.y)) * self.k], fill=1)
            area = ImageChops.logical_xor(area, one)
        area = np.asarray(area)
        return (distance_transform_edt(area) - distance_transform_edt(~area)) / self.k

    def shade(self, depth, tone, pivot=(-70, 175)):
        """Tone laid with the side of the lead, in the long arcs of a wrist
        that rests below on the left. The strokes merge. They only show where
        the pressure changes and where they stop at an outline."""
        across = np.hypot(self.X - pivot[0], self.Y - pivot[1])
        along = np.arctan2(self.Y - pivot[1], self.X - pivot[0]) * across.mean()

        def streaks(fine, long):
            grid = self.rng.standard_normal((400, 60))
            at = [(across / fine) % 397, (along / long) % 57]
            return map_coordinates(grid, at, order=3, mode='wrap')

        stop = np.clip(depth + 0.45 * streaks(0.9, 40) + 0.1, 0, 0.7) / 0.7
        press = 1 + 0.2 * streaks(0.62, 26) + 0.1 * streaks(2.2, 34)
        self.tone = 1 - (1 - self.tone) * (1 - np.clip(tone * press, 0, 1) * stop)

    def save(self, name, folder='public/art'):
        line = np.clip((self.lines * 1.5 - 0.35 - 0.62 * self.tooth) * 2.1 + 0.2, 0, 1) * np.clip(self.lines * 3, 0, 1) * 0.86
        # A light tone only touches the tops of the grain. More pressure fills it in.
        t = self.tone
        side = t * (0.86 + 1.5 * (0.5 - self.tooth) * (1 - 0.7 * t))
        ink = 1 - (1 - line) * (1 - np.clip(side, 0, 0.8))
        # Gray on white. The page multiplies it onto the sheet.
        image = Image.fromarray((255 - ink * (255 - GRAPHITE)).astype(np.uint8))
        path = ROOT / folder / f'pencil-{name}.webp'
        image.save(path, quality=62, method=6)
        print(path.name, image.size, f'{path.stat().st_size / 1024:.0f} KB')


def dense(p):
    """A Catmull-Rom curve through the points."""
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        t = np.linspace(0, 1, 18, endpoint=False)[:, None]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return np.vstack([*out, p[-1:]])


def ease(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def utak():
    """Written, not set: the strokes of the word in the order a hand makes them."""
    s = Sheet((-20, -700, 2560, 980), 1600, 7)
    u = [(85, 560), (170, 592), (285, 600), (385, 572), (430, 487), (385, 392), (285, 350), (205, 345), (300, 338), (400, 300), (449, 202), (395, 85), (245, 34), (135, 44), (55, 70)]
    ta = [(130, 432), (101, 380), (118, 322), (175, 306), (262, 334), (400, 450), (560, 548), (770, 598), (930, 562)]
    stem = [(372, 428), (300, 325), (236, 205), (196, 95), (178, -8)]
    wave = [(70, 486), (150, 432), (255, 411), (350, 434), (497, 497), (625, 545), (743, 571), (840, 558), (922, 522)]
    parts = [(0, u), (535, ta), (535, stem), (1510, wave), (1510, [(x, y - 356) for x, y in wave]), (1510, [(502, 512), (494, 330), (499, 128)]), (2494, [(-262, -8), (-266, -212)]), (2494, [(-366, -108), (-160, -114)])]
    for x, points in parts:
        for width, pressure, wobble in ((15, 0.72, 3), (12, 0.56, 7), (9, 0.46, 10)):
            s.stroke([(x + a, -b) for a, b in points], width, pressure, wobble=wobble, overshoot=10)
    s.save('utak')


def plane():
    """A folded dart in the same graphite as the two loose pages."""
    s = Sheet((0, 0, 106, 72), 530, 42)
    tip, far, valley = (102, 4), (4, 25), (34, 37)
    keel, ridge, wing = (38, 65), (49, 44), (76, 66)
    seam = (55, 49)
    # The two wings catch the lamp. The inner folds turn away from it.
    for face, tone in (
        ([far, valley, tip], 0.06 + 0.18 * ease(18, 38, s.Y)),
        ([valley, keel, ridge, tip], 0.25 + 0.34 * ease(64, 35, s.Y)),
        ([keel, ridge, seam], 0.77),
        ([ridge, wing, tip], 0.06 + 0.27 * ease(97, 51, s.X)),
    ):
        depth = s.inside([face])
        s.shade(depth, tone + 0.12 * ease(2.5, 0, depth))
    for a, b in ((far, valley), (valley, keel), (keel, ridge), (keel, seam), (ridge, wing)):
        s.line([a, b], 0.58, 0.72, wobble=0.21, overshoot=0.8)
    for point in (far, valley, ridge, wing):
        s.line([point, tip], 0.55, 0.65, wobble=0.27, overshoot=1.1)
    s.save('plane', 'src/styles')


def trident():
    """The UC San Diego trident on its exact outline, traced from the supplied logo."""
    source = (ROOT / 'scripts/trident.txt').read_text()
    shapes = [np.array([[float(n) for n in p.split()] for p in re.findall(r'[\d.]+ [\d.]+', part)]) for part in source.split('Z') if part.strip()]
    s = Sheet((-4, -4, 108, 108), 1000, 11)
    depth = s.inside(shapes)
    # Forged metal: each arm turns away from the lamp toward its lower right edge.
    gy, gx = np.gradient(gaussian_filter(np.minimum(depth, 7), 0.9 * s.k))
    away = (gx * LAMP[0] + gy * LAMP[1]) * s.k
    edge = ease(7.5, 0, depth)
    fall = 0.14 * ease(20, 95, s.X * 0.35 + s.Y * 0.65)
    s.shade(depth, 0.17 + 0.8 * fall + edge * np.clip(0.3 * away, -0.12, 0.3))
    for shape in shapes:
        turns = [i for i in range(len(shape)) if corner(shape, i)] or [0]
        for a, b in zip(turns, turns[1:] + [turns[0] + len(shape)]):
            side = np.array([shape[i % len(shape)] for i in range(a, b + 1)])
            if np.linalg.norm(np.diff(side, axis=0), axis=1).sum() > 1:
                s.line(side, 0.4, 0.6, wobble=0.2, overshoot=0.7)
    s.save('trident')


def corner(shape, i, reach=2.2):
    """A real change of direction, not a step of the trace."""
    def away(step):
        j, d = i, 0
        while d < reach:
            d += np.linalg.norm(shape[(j + step) % len(shape)] - shape[j % len(shape)])
            j += step
        v = shape[j % len(shape)] - shape[i]
        return v / (np.linalg.norm(v) + 1e-9)
    return away(1) @ away(-1) > -0.93 and np.linalg.norm(shape[i] - shape[i - 1]) > 0.45


if __name__ == '__main__':
    for draw in (utak, trident, plane):
        draw()
