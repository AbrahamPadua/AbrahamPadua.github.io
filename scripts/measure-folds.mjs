// Fit non-crossing cuts in the valleys of the paper plate. Store a scalar
// field over the existing binding mesh, never a second colour image.
// Run with node --experimental-strip-types scripts/measure-folds.mjs
import sharp from 'sharp';
import { readFile, writeFile } from 'node:fs/promises';
import { bookmarks, count, makeBinding, width, height } from '../src/scripts/sculpture/geometry.ts';

const table = await readFile('public/art/relief.bin');
const binding = makeBinding(table.buffer.slice(table.byteOffset, table.byteOffset + table.byteLength));
const { data: gray, info } = await sharp('assets/plates/paper.png')
  .removeAlpha()
  .greyscale()
  .raw()
  .toBuffer({ resolveWithObject: true });
if (info.width !== width || info.height !== height) throw Error('Check plate dimensions');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, f) => a + (b - a) * f;
function line(points, x) {
  let k = 1;
  while (k < points.length - 1 && points[k][0] < x) k++;
  const [a, y] = points[k - 1],
    [b, z] = points[k];
  return mix(y, z, clamp((x - a) / (b - a), 0, 1));
}

// Find a smooth path for every seam. Move alternate seams, then let their
// neighbours move. Fixed chapter boundaries keep the orange markers clear.
function fit(n, min, max, guess, vertical, fixed = []) {
  const step = 3,
    samples = Math.ceil((max - min) / step) + 1;
  const radius = 19,
    choices = radius * 2 + 1;
  const base = Array.from({ length: n + 1 }, (_, i) =>
    Float32Array.from({ length: samples }, (_, j) => guess(i, min + step * j))
  );
  const cuts = base.map((xs) => xs.slice());
  const score = new Float64Array(samples * choices),
    previous = new Int16Array(score.length);
  const values = new Int16Array(score.length);
  for (let pass = 0; pass < 8; pass++) {
    for (let i = 1 + (pass % 2); i < n; i += 2) {
      if (fixed.includes(i)) continue;
      let best = -1;
      for (let j = 0; j < samples; j++) {
        const c = min + step * j,
          center = base[i][j];
        const gap = cuts[i + 1][j] - cuts[i - 1][j];
        const clearance = Math.min(3.2, Math.max(0.1, (gap - 1.5) / 2));
        const lo = cuts[i - 1][j] + clearance,
          hi = cuts[i + 1][j] - clearance;
        const sample = (p) => gray[vertical ? c * width + p : p * width + c] ?? 0;
        let high = Infinity;
        const a = j * choices;
        for (let k = 0; k < choices; k++) {
          const b = a + k,
            x = Math.round(center) + k - radius;
          values[b] = x;
          if (x < lo || x > hi) {
            score[b] = Infinity;
            continue;
          }
          const value = 0.6 * sample(x) + 0.2 * (sample(x - 1) + sample(x + 1));
          const valley = (value - (sample(x - 4) + sample(x + 4)) * 0.5) / 62;
          const spacing = x - (lo + hi) * 0.5;
          let energy = (value < 7 ? 0 : valley + value / 310) + 0.006 * (x - center) ** 2 + 0.009 * spacing ** 2;
          if (j) {
            let low = Infinity,
              id = -1;
            const middle = a - choices + clamp(x - values[a - choices], 0, choices - 1);
            for (let p = Math.max(a - choices, middle - 7); p < Math.min(a, middle + 8); p++) {
              const dx = values[p] - x;
              const cost = score[p] + 0.11 * dx * dx;
              if (cost < low) {
                low = cost;
                id = p;
              }
            }
            energy += low;
            previous[b] = id;
          }
          score[b] = energy;
          if (energy < high) {
            best = b;
            high = energy;
          }
        }
        if (high === Infinity) throw Error('Disconnected guide at ' + [n, i, j, c, center, lo, hi]);
      }
      for (let j = samples - 1; j >= 0; j--) {
        cuts[i][j] = values[best];
        best = previous[best];
      }
    }
  }
  // Smooth changes in direction over roughly one crease width. The traces
  // retain their broader waves without reproducing individual fibres.
  for (let i = 1; i < n; i++) {
    if (fixed.includes(i)) continue;
    for (let pass = 0; pass < 20; pass++) {
      const xs = cuts[i],
        next = xs.slice();
      for (let j = 1; j < xs.length - 1; j++) next[j] = 0.25 * (xs[j - 1] + 2 * xs[j] + xs[j + 1]);
      cuts[i] = next;
    }
  }
  return (along, across) => {
    const j = clamp((along - min) / step, 0, samples - 1.0001);
    const row = Math.floor(j);
    const at = (i) => mix(cuts[i][row], cuts[i][row + 1], j - row);
    let a = 0,
      b = n;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (at(m) < across) a = m;
      else b = m;
    }
    return a + clamp((across - at(a)) / (at(b) - at(a)), 0, 1);
  };
}
const primary = fit(
  count,
  15,
  801,
  (i, y) => {
    const a = binding.edge(i, 0),
      b = binding.edge(i, 1);
    return binding.edge(i, clamp((y - a.y) / (b.y - a.y), 0, 1)).x;
  },
  true,
  bookmarks
);
const stalks = 27,
  blades = 28;
const stem = fit(stalks, 641, 968, (i, y) => 685 + 10.55 * i + 0.23 * Math.max(0, y - 757), true);
const fan = fit(
  blades,
  930,
  1338,
  (j, x) => {
    const mid = 743 - 0.155 * (x - 1100);
    const rise = Math.max(63, mid - 615 + 0.4 * (x - 1100) - 0.003 * Math.max(0, 1100 - x) ** 2);
    const fall = Math.max(63, 891 + 0.47 * (x - 1100) - mid);
    return mid + ((j - 14) * (j < 14 ? rise : fall)) / 14;
  },
  false
);
const crown = [
  [674, 800],
  [688, 752],
  [715, 727],
  [765, 721],
  [805, 712],
  [840, 711],
  [892, 713],
  [946, 703],
  [998, 692],
  [1026, 672],
  [1069, 637],
  [1110, 614],
  [1163, 595],
  [1205, 585],
  [1228, 590],
  [1264, 605],
  [1286, 620],
  [1309, 649],
  [1328, 669],
  [1347, 749],
];
// Near the stem the projected paper turns sharply back into the hinge.
// Keep the beginnings of the horizontal leaves together at the crown.
function fanLeaf(x, y) {
  const mid = 758 - 0.12 * (x - 1010);
  const top = line(crown, x);
  const level = Math.max((1150 - x) * 0.02935, (x - 1175) * 0.046);
  const upper = level + ((14 - level) * (y - top)) / Math.max(35, mid - top);
  const lower = 14 + (14 * (y - mid)) / Math.max(87, 891 + 0.47 * (x - 1100) - mid);
  const t = clamp((x - 1030) / 125, 0, 1) * clamp((y - 615) / 36, 0, 1);
  // Continue the field beyond the last blade. Capping at 28 here would
  // fold the last seam back on itself where the lower silhouette drops.
  return mix(Math.max(0, y < mid ? upper : lower), fan(x, y), t * t * (3 - 2 * t));
}
const rows = 96; // the desktop mesh, resampled for smaller screens
const data = new Int16Array(4 + (count + 1) * (rows + 1) * 5);
data.set([1, rows, stalks, blades]);
let ptr = 4;
for (let i = 0; i <= count; i++)
  for (let j = 0; j <= rows; j++) {
    const { x, y } = binding.edge(i, j / rows);
    // Protect both sides of an open binding. The field is continuous along
    // the remaining seams, so no visible ink is lost between two pieces.
    let q = bookmarks.includes(i) || i === 0 || i === count ? i : primary(y, x);
    for (const mark of bookmarks) {
      if (i < mark) q = Math.min(q, mark - 0.12);
      if (i > mark) q = Math.max(q, mark + 0.12);
    }
    data[ptr++] = Math.round(q * 128);
    data[ptr++] = Math.round(clamp(y - line(crown, x), -80, 80) * 16);
    data[ptr++] = Math.round(clamp(x - 949 - (y - 758) * 0.39, -99, 99) * 16);
    data[ptr++] = Math.round((x < 900 || x > 1350 || y < 540 ? 0 : fanLeaf(x, y)) * 128);
    data[ptr++] = Math.round((x < 640 || x > 1100 || y < 580 ? 0 : stem(y, x)) * 128);
  }
// The projected relief bends sharply over the gap between fan and stem.
// Keep measurements strictly ordered along the binding on either side.
for (let j = 0; j <= rows; j++) {
  const stride = (rows + 1) * 5;
  for (let i = 1; i < count; i++) {
    const a = 4 + 5 * j + i * stride;
    data[a] = Math.max(data[a], data[a - stride] + 5);
  }
}
const binary = Buffer.from(data.buffer);
await writeFile('public/art/folds.bin', binary);
console.log(count, 'main sheets,', stalks, 'in stem,', blades, 'in lower fan,', binary.length, 'bytes');
