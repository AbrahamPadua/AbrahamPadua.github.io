// Turn the closed sections into the compact measurements the renderer reads.
//
//   node scripts/sculpt-paper.mjs --base           the solid from solid_brain.py
//   node scripts/sculpt-paper.mjs --from-blender   the cuts edited in Blender
//
// Both write public/art/relief.bin. The outlines are copied unchanged. This
// step adds the normals of the folded surface, the light that reaches each
// groove and the depth of the three inserts among their neighbours.
import { readFile, writeFile } from 'node:fs/promises';

const inStudio = process.argv.includes('--from-blender');
if (!inStudio && !process.argv.includes('--base')) throw Error('Supply --from-blender or --base');
const raw = await readFile('.impeccable/build/' + (inStudio ? 'profiles.bin' : 'sections.bin'));
const source = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));

const rows = 128;
const across = 25;
const count = 126,
  stems = 27,
  fans = 28;
const sheets = count + stems + fans;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const { sin, cos, PI, exp } = Math;
const bell = (x, r) => exp(-((x / r) ** 2));

const sizes = { near: rows + 1, crown: across, base: across, far: rows + 1 };
const points = Object.values(sizes).reduce((a, b) => a + b);
if (source.length !== 3 * sheets * points) throw Error('Unexpected number of measurements');

// Each point is x, y down the plate, z, normal, sky.
let cursor = 0;
const read = (n) =>
  Array.from({ length: n }, () => [
    source[cursor++] / 16,
    source[cursor++] / 16,
    source[cursor++] / 16,
    ...[0, 0, 1, 1],
  ]);
const cuts = Array.from({ length: sheets }, () =>
  Object.fromEntries(Object.entries(sizes).map(([edge, n]) => [edge, read(n)])),
);

// The normal of the surface swept by one edge through its own stack. It
// carries the broad studio light over the folds.
const stacks = [
  [0, count],
  [count, count + stems],
  [count + stems, sheets],
];
for (const [first, end] of stacks) {
  for (const edge of Object.keys(sizes)) {
    let outward = 0;
    for (let i = first; i < end; i++) {
      const line = cuts[i][edge];
      const before = cuts[Math.max(first, i - 1)][edge],
        after = cuts[Math.min(end - 1, i + 1)][edge];
      const { near, far } = cuts[i];
      const hub = [0, 1, 2].map((d) => (near[rows / 2][d] + far[rows / 2][d]) / 2);
      for (let j = 0; j < line.length; j++) {
        const a = line[Math.max(j - 1, 0)],
          b = line[Math.min(line.length - 1, j + 1)];
        const l = [after[j][0] - before[j][0], before[j][1] - after[j][1], after[j][2] - before[j][2]];
        const d = [b[0] - a[0], a[1] - b[1], b[2] - a[2]];
        const n = [d[1] * l[2] - d[2] * l[1], d[2] * l[0] - d[0] * l[2], d[0] * l[1] - d[1] * l[0]];
        const size = Math.max(0.001, Math.hypot(...n));
        for (let c = 0; c < 3; c++) line[j][3 + c] = n[c] / size;
        outward += (n[1] * (hub[1] - line[j][1]) + n[2] * (line[j][2] - hub[2])) / size;
      }
    }
    // All of an edge winds the same way, so one sign settles the stack.
    if (outward < 0)
      for (let i = first; i < end; i++)
        for (const p of cuts[i][edge]) for (let c = 3; c < 6; c++) p[c] *= -1;
  }
}

// Horizon visibility. A deep groove sees less of the dome than a crest.
// Look at each face square on: from both sides, from above and from below.
function horizon(edge, across, down, up) {
  const size = 85,
    slices = 20;
  const bins = new Map();
  const all = cuts.flatMap((cut) => cut[edge]);
  const flat = all.map((p) => [p[across], down(p), up(p)]);
  const key = (a, b) => Math.floor(a / size) * 64 + Math.floor(b / size);
  for (const q of flat) {
    const cell = key(q[0], q[1]);
    if (!bins.has(cell)) bins.set(cell, []);
    bins.get(cell).push(q);
  }
  const sky = new Float32Array(slices);
  for (const [n, p] of flat.entries()) {
    sky.fill(0);
    const cell = key(p[0], p[1]);
    for (let ix = -2; ix <= 2; ix++)
      for (let iy = -2; iy <= 2; iy++)
        for (const q of bins.get(cell + ix * 64 + iy) ?? []) {
          const dz = q[2] - p[2];
          if (dz < 1) continue;
          const dx = q[0] - p[0],
            dy = q[1] - p[1];
          const d2 = dx * dx + dy * dy;
          if (d2 > 24000) continue;
          const cast = ((dz * dz) / (d2 + dz * dz + 60)) * (1 - d2 / 24000);
          const k = (slices + Math.round((Math.atan2(dy, dx) * slices) / (2 * PI))) % slices;
          if (cast > sky[k]) sky[k] = cast;
        }
    let shade = 0;
    for (let k = 0; k < slices; k++)
      shade += sky[k] * (1 - 0.44 * sin((2 * PI * k) / slices) - 0.23 * cos((2 * PI * k) / slices));
    all[n][6] = clamp(0.98 - (1.5 * shade) / slices, 0.1, 1);
  }
}
horizon('near', 0, (p) => p[1], (p) => p[2]);
horizon('far', 0, (p) => p[1], (p) => -p[2]);
horizon('crown', 0, (p) => p[2] + 600, (p) => -p[1]);
horizon('base', 0, (p) => p[2] + 600, (p) => p[1]);

// The orange inserts slide between two sheets and follow the gap down, so
// they move with any change to their neighbours. Only the height is drawn.
// Their lower ends stay up inside the cortex.
const midline = -85;
const marks = [
  [27, 109, 711, 711],
  [57, 32, 791, 750],
  [86, 66, 852, 690],
];
const inserts = marks.map(([at, top, bottom, foot], index) => {
  const beside = (y) => {
    // Average the two cuts that touch the insert at this height.
    const hit = [cuts[at - 1].near, cuts[at].near].map((line) => {
      let best = line[0];
      for (const p of line) if (Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p;
      return best;
    });
    return [(hit[0][0] + hit[1][0]) / 2, (hit[0][2] + hit[1][2]) / 2];
  };
  const path = Array.from({ length: rows + 1 }, (_, j) => {
    const t = j / rows;
    const spare = clamp((t - 0.5) / 0.5) ** 2 * (bottom - foot);
    const y = top + (bottom - top) * t - spare;
    return [beside(y)[0], y];
  });
  for (let pass = 0; pass < 70; pass++) {
    const before = path.map((p) => p[0]);
    for (let j = 1; j < rows; j++) path[j][0] = (before[j - 1] + 2 * before[j] + before[j + 1]) / 4;
  }
  return path.map(([px, py]) => {
    let z = Math.max(8, beside(py)[1]);
    if (index === 0) {
      // A bank can overhang several cuts. Follow the highest edge in reach
      // of the opening and fall away at the limits of its footprint.
      z = 8;
      for (let sheet = at - 8; sheet < at + 8; sheet++)
        for (const p of cuts[sheet].near) {
          const dx = Math.max(0, Math.abs(p[0] - px) - 42);
          const dy = Math.max(0, Math.abs(p[1] - py) - 12);
          z = Math.max(z, p[2] - (dx * dx + dy * dy) * 0.047);
        }
      z += 18 * bell(py - 265, 101);
    }
    // The back edge stops short of the cleft between the hemispheres.
    return [px, py, z, z - midline - 14, 0, 0, 1, 1];
  });
});

const main = 4 + (sheets + inserts.length) * (rows + 1) * 8;
const data = new Int16Array(main + sheets * (points - rows - 1) * 7);
data.set([4, rows, stems, fans]);
let k = 4;
function put(value, scale) {
  const n = Math.round(value * scale);
  if (!Number.isFinite(n) || Math.abs(n) > 32767) throw Error('Invalid sheet measurement ' + k);
  data[k++] = n;
}
for (const { near, far } of cuts)
  for (const [j, p] of near.entries()) {
    const reach = p[2] - far[j][2];
    if (reach < 8) throw Error('The two sides of a sheet touch at ' + k);
    for (const v of [p[0], p[1], p[2], reach]) put(v, 16);
    for (let c = 3; c < 7; c++) put(p[c], 2048);
  }
for (const path of inserts)
  for (const p of path) for (let c = 0; c < 8; c++) put(p[c], c < 4 ? 16 : 2048);
for (const cut of cuts)
  for (const edge of ['crown', 'base', 'far'])
    for (const p of cut[edge]) for (let c = 0; c < 7; c++) put(p[c], c < 3 ? 16 : 2048);
if (k !== data.length) throw Error('Missing measurements');
await writeFile('public/art/relief.bin', new Uint8Array(data.buffer));
console.log(sheets, 'closed sheets and', inserts.length, 'inserts,', data.byteLength, 'bytes');
