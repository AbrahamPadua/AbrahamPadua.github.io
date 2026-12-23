"""Draw a repeating patch of cotton paper: clouds of pulp, long fibres lit
from one side and a fine tooth. scripts/light-paper.mjs packs it for the web.
"""
from pathlib import Path

import numpy as np

SIDE = 256
M = 2 * SIDE    # drawn at twice the size, then averaged down
random = np.random.default_rng(7)
fibres = np.zeros((M, M))


def fibre(x, y, angle, length, bend, width, height):
    t = np.linspace(0, 1, int(length * 1.6))
    way = angle + bend * (t - .5)
    px = x + np.cumsum(np.cos(way)) * length / len(t)
    py = y + np.cumsum(np.sin(way)) * length / len(t)
    taper = np.sin(np.pi * t) ** .5 * height
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            ix, iy = np.floor(px).astype(int) + dx, np.floor(py).astype(int) + dy
            far = (px - ix - .5) ** 2 + (py - iy - .5) ** 2
            np.add.at(fibres, (iy % M, ix % M), taper * np.exp(-far / (2 * width * width)))


def cloud(low, high, seed):
    """Noise between two spatial frequencies. The Fourier transform makes it repeat."""
    f = np.fft.fftfreq(M) * M
    radius = np.hypot(f[None], f[:, None])
    band = np.exp(-(radius / high) ** 2) * (1 - np.exp(-(radius / low) ** 2))
    noise = np.random.default_rng(seed).normal(size=(M, M))
    out = np.fft.ifft2(np.fft.fft2(noise) * band).real
    return out / out.std()


for _ in range(2600):
    fibre(*random.uniform(0, M, 2), random.normal(-.75, .55), random.uniform(18, 95), random.normal(0, .9),
          random.uniform(.55, 1.25), random.uniform(.12, .55) * random.choice([1, 1, -.6]))
fibres = (fibres - fibres.mean()) / fibres.std()
relief = fibres + .8 * cloud(3, 16, 1) + .35 * cloud(30, 120, 2)
lit = np.roll(relief, (1, 1), (0, 1)) - np.roll(relief, (-1, -1), (0, 1))
paper = .62 * lit / lit.std() + .42 * cloud(2, 9, 3) + .38 * fibres + .22 * cloud(60, 200, 5)
paper = paper.reshape(SIDE, 2, SIDE, 2).mean((1, 3))
paper = np.tanh(paper / paper.std() / 2.6) * 2.6
Path(".impeccable/build/fibre.raw").write_bytes(np.rint(np.clip(128 + paper * 42, 0, 255)).astype("u1").tobytes())
