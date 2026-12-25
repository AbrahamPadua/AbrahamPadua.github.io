// The orange pages share their slots with the white ones. Put both in the
// pose the vertex shader draws and count the edges that pass through a face
// of the other, from a closed bookmark to a fully open print. A page that
// ignores its neighbours scores between 250 and 4700.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { bookmarks, count, makeLeaves } from '../src/scripts/sculpture/geometry.ts';
import { stations } from '../src/scripts/sculpture/insert.ts';
import { makeSpreads } from '../src/scripts/sculpture/spread.ts';
import { unpackRelief } from '../src/scripts/sculpture/relief.ts';

const table = await unpackRelief(await readFile(new URL('../assets/sculpture/relief.bin', import.meta.url)));
const { measure } = makeSpreads();
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const cell = 12;

// Triangles in buckets, so an edge only meets the faces around it.
function faces(points, index) {
  const map = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const v = [index[i], index[i + 1], index[i + 2]].map((n) => 3 * n);
    const lo = [0, 1, 2].map((c) => Math.floor(Math.min(...v.map((n) => points[n + c])) / cell));
    const hi = [0, 1, 2].map((c) => Math.floor(Math.max(...v.map((n) => points[n + c])) / cell));
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let z = lo[2]; z <= hi[2]; z++) {
          const key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
          const list = map.get(key);
          if (list) list.push(v);
          else map.set(key, [v]);
        }
  }
  return map;
}
function hits(a, b, points, [p, q, r]) {
  const d = [0, 1, 2].map((c) => b[c] - a[c]);
  const e = [0, 1, 2].map((c) => points[q + c] - points[p + c]);
  const f = [0, 1, 2].map((c) => points[r + c] - points[p + c]);
  const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]];
  const det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
  if (Math.abs(det) < 1e-9) return false;
  const s = [0, 1, 2].map((c) => a[c] - points[p + c]);
  const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
  if (u < 0 || u > 1) return false;
  const g = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]];
  const v = (d[0] * g[0] + d[1] * g[1] + d[2] * g[2]) / det;
  if (v < 0 || u + v > 1) return false;
  const t = (f[0] * g[0] + f[1] * g[1] + f[2] * g[2]) / det;
  return t >= 0 && t <= 1;
}
function crossings(points, index, map, other) {
  const seen = new Set(),
    found = [];
  for (let i = 0; i < index.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [m, n] = [index[i + k], index[i + ((k + 1) % 3)]].sort((a, b) => a - b);
      const id = m * 4194304 + n;
      if (seen.has(id)) continue;
      seen.add(id);
      const a = points.subarray(3 * m, 3 * m + 3),
        b = points.subarray(3 * n, 3 * n + 3);
      const steps = Math.ceil((2 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])) / cell) + 1;
      const keys = new Set();
      for (let s = 0; s <= steps; s++) {
        const at = [0, 1, 2].map((c) => Math.floor((a[c] + ((b[c] - a[c]) * s) / steps) / cell) + 512);
        keys.add(at[0] * 1048576 + at[1] * 1024 + at[2]);
      }
      const tried = new Set();
      search: for (const key of keys)
        for (const face of map.get(key) ?? []) {
          if (tried.has(face)) continue;
          tried.add(face);
          if (!hits(a, b, other, face)) continue;
          found.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, m, face[0] / 3]);
          break search;
        }
    }
  return found;
}

const report = process.argv.includes('--report');
// shortcut: a few fibres may touch where the white cuts themselves jump from
// row to row, and more for a moment on the way out. Add stations between the
// seven in insert.ts if either number has to grow.
const held = [0, 2, 6];
const limit = (stage) => (held.includes(stage) ? 25 : 180);
for (const compact of [false, true]) {
  const book = makeLeaves(table, compact);
  const { position, page, sheetUV, hull } = book.model.attributes;
  const { data: keys, width: cols } = book.inserts.image;
  const shift = new Float32Array(20);
  for (const [chapter, mark] of bookmarks.entries()) {
    const sheet = book.sheets.find((s) => s.kind && s.page === mark);
    const { segments, ribs, base } = sheet;
    const whites = book.sheets.slice(Math.max(0, mark - 24), Math.min(count, mark + 26));
    for (const stage of report ? [0, 0.5, 1.05, 1.5, 2, 2.6, 3.4, 4.2, 5, 6] : [0, 0.5, 1.5, 2, 2.6, 4.2, 6]) {
      // Audiosweep rests on the second station and only then expands.
      const open = chapter ? stage / 6 : Math.min(1, stage / 2);
      const lift = chapter ? 0 : Math.max(0, (stage - 2) / 4);
      const move = (out, n, p, t, weight) => {
        measure(shift, 0, p, t);
        for (let c = 0; c < 3; c++)
          out[n + c] += shift[3 * chapter + c] * weight * open * (chapter ? 1 : 1 + lift * shift[9]);
      };
      const white = position.array.slice();
      for (const s of whites)
        for (let n = s.base; n < s.base + (s.segments + 1) * (s.ribs + 1); n++)
          move(white, 3 * n, page.getX(n), page.getY(n), 1 - smooth(0.012, 0.51, sheetUV.getX(n)));
      const orange = new Float32Array(3 * position.count);
      for (let j = 0; j <= segments; j++) {
        const t = j / segments;
        const lag = 0.47 * t * smooth(1, 2, stage);
        const q = Math.min(6, Math.max(0, stage - lag * Math.sin(Math.PI * (stage < 2 ? stage / 2 : (stage - 2) / 4))));
        const from = Math.min(stations - 2, Math.floor(q));
        for (let k = 0; k <= ribs; k++) {
          const a = 4 * ((chapter * (segments + 1) + j) * cols + from * (ribs + 2) + k);
          const n = 3 * (base + j * (ribs + 1) + k);
          const key = [0, 1, 2, 3].map((c) => keys[a + c] + (keys[a + 4 * (ribs + 2) + c] - keys[a + c]) * (q - from));
          for (let c = 0; c < 3; c++) orange[n + c] = key[c];
          // The texture filter reads halfway between the two neighbours.
          for (const p of [mark - 1, mark]) move(orange, n, p, hull.getW(n / 3), key[3] / 2);
        }
      }
      const index = Uint32Array.from(whites.flatMap((s) => [...s.folded]));
      const found = [
        ...crossings(orange, sheet.folded, faces(white, index), white),
        ...crossings(white, index, faces(orange, sheet.folded), orange),
      ];
      if (report) {
        // Group by row and rib of the orange grid, and by the white page.
        const tally = {};
        for (const f of found) {
          const [o, w] = page.getW(f[3]) > 0.5 ? [f[3], f[4]] : [f[4], f[3]];
          const j = Math.floor((o - base) / (ribs + 1)), k = (o - base) % (ribs + 1);
          const key = 't' + (Math.floor((10 * j) / segments) / 10).toFixed(1) + ' u' + (Math.floor((5 * k) / ribs) / 5).toFixed(1) + ' p' + (page.getX(w) - mark);
          tally[key] = (tally[key] ?? 0) + 1;
        }
        const top = Object.entries(tally).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => k + ':' + n).join(', ');
        console.log(compact ? 'phone' : 'desktop', mark, 'stage', stage, 'crossings', found.length, '|', top);
      } else assert.ok(found.length <= limit(stage), `Bookmark ${mark} cuts the white pages ${found.length} times at stage ${stage}`);
    }
  }
  book.dispose();
}
if (!report) console.log('Bookmarks stay in the gap between their neighbours');
