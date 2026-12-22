// Offline contact projection on the same triangles that Chrome draws.
// Run via sculpt-paper.mjs after exporting the contours from Blender.
// No spatial search or iterative relaxation runs in the browser.
import { clearance } from './contacts.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeLeaves } from '../src/scripts/sculpture/geometry.ts';
import { attachFit, packFit } from './pack-fit.mjs';

function fit(table, compact) {
  const book = makeLeaves(table, compact, undefined, false);
  const { sheets, model } = book;
  const pos = model.attributes.position.array,
    orig = pos.slice();
  const weights = new Float32Array(pos.length / 3);
  for (const s of sheets) {
    for (let j = 0; j <= s.segments; j++)
      for (let k = 0; k <= s.ribs; k++) {
        const n = s.base + j * (s.ribs + 1) + k;
        weights[n] =
          (k === 0 ? 0.2 : k === 4 ? 0.55 : 1) *
          (s.id < 5 || (s.id >= 121 && s.id < 130) || (s.id >= 149 && s.id < 157) || s.id >= 179
            ? 0.18
            : 1);
      }
  }
  const hits = [];
  // A unit here is about a pixel on the full-size plate. Trim with a
  // little clearance for quantization and the folds near the binding.
  const cost = 1.08;
  function solve(pages, axis, sign, reach, join) {
    const groups = pages.map((i) => sheets[i]);
    let worst = 0,
      count = 0,
      owners = 0;
    for (let n = 0; n < groups.length; n++)
      for (let m = n + 1; m < groups.length && m <= n + reach; m++) {
        const a = groups[n],
          b = groups[m];
        let near = Infinity;
        if (join && !(a.id < 126 && b.id >= 126)) continue;

        if (sign === 1 ? a.max[axis] + cost < b.min[axis] : a.min[axis] - cost > b.max[axis])
          continue;
        if (a.min.some((v, d) => d !== axis && (v > b.max[d] || a.max[d] < b.min[d]))) continue;
        clearance(pos, a.folded, b.folded, axis, sign, cost, (gap, i, j, k, l, x, y, z, w) => {
          near = Math.min(near, gap);
          if (gap < 0.01) count++;
          const den =
            weights[i] * x * x + weights[j] * y * y + weights[k] * z * z + weights[l] * w * w;
          if (den > 1e-7)
            hits.push([
              i * 3 + axis,
              j * 3 + axis,
              k * 3 + axis,
              l * 3 + axis,
              x * sign,
              y * sign,
              z * sign,
              w * sign,
              1 / den,
            ]);
        });
        if (near < 0) {
          owners++;
          worst = Math.min(worst, near);
        }
      }
    if (owners)
      console.log(
        join ? 'joint' : groups[0].stack,
        owners,
        'pairs,',
        count,
        'contacts, worst penetration',
        -worst.toFixed(2),
      );
  }
  const seq = (a, b) => Array.from({ length: b - a }, (_, j) => a + j);
  // A separating constraint involves four material samples. Share the
  // movement by inverse mass. The tips and silhouette move the least.
  function correct(iters) {
    for (let iter = 0; iter < iters; iter++) {
      let peak = 0;
      for (let n = 0; n < hits.length; n++) {
        const [i, j, k, l, x, y, z, w, v] = hits[iter % 2 ? n : hits.length - 1 - n];
        const need = cost - (pos[i] * x + pos[j] * y + pos[k] * z + pos[l] * w);
        if (need <= 0.0001) continue;
        peak = Math.max(peak, need);
        const delta = need * v * 1.05;
        pos[i] += weights[Math.floor(i / 3)] * x * delta;
        pos[j] += weights[Math.floor(j / 3)] * y * delta;
        pos[k] += weights[Math.floor(k / 3)] * z * delta;
        pos[l] += weights[Math.floor(l / 3)] * w * delta;
      }
      if (peak < 0.0005) break;
    }
    hits.length = 0;
  }
  // Once the contacts start to separate, fair the curves along the
  // grain. The final passes only enforce the separation inequalities.
  function smoothFit() {
    const before = pos.slice();
    for (const s of sheets.slice(0, 181)) {
      const step = (s.ribs + 1) * 3;
      for (const axis of [0, 1]) {
        const keys = [0, 4, 5, s.stack === 'fan' ? 12 : 8, s.ribs];
        for (let j = 0; j <= s.segments; j++) {
          for (const k of keys) {
            const p = 3 * s.base + j * step + k * 3 + axis;
            let total = 0,
              w = 0;
            for (let h = Math.max(-4, -j); h <= Math.min(s.segments - j, 4); h++) {
              const idx = p + h * step,
                f = 5 - Math.abs(h);
              total += (before[idx] - orig[idx]) * f;
              w += f;
            }
            pos[p] += 0.81 * (orig[p] + total / w - before[p]);
          }
        }
      }
    }
  }
  function bounds() {
    for (const s of sheets) {
      s.min = [Infinity, Infinity, Infinity];
      s.max = [-Infinity, -Infinity, -Infinity];
      const stride = s.ribs + 1;
      for (let j = s.base * 3; j < (s.base + stride * (s.segments + 1)) * 3; j += 3)
        for (let c = 0; c < 3; c++) {
          s.min[c] = Math.min(s.min[c], pos[j + c]);
          s.max[c] = Math.max(s.max[c], pos[j + c]);
        }
    }
  }
  function seam() {
    bounds();
    solve(seq(0, 181), 1, -1, 181, true);
    correct(11);
  }
  for (let pass = 0; pass < (compact ? 26 : 22); pass++) {
    console.time('iteration');
    seam();
    bounds();
    solve(seq(0, 126), 0, 1, pass < 6 ? 3 : 126);
    solve(seq(126, 153), 0, 1, 27);
    solve(seq(153, 181), 1, -1, 28);
    correct(pass < 6 ? 9 : pass < 11 ? 34 : 84);
    if (pass < 6) smoothFit();
    console.timeEnd('iteration');
  }

  const fit = packFit(sheets, orig, pos);
  book.dispose();
  return fit;
}
const raw = readFileSync(0);
const table = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const fitted = attachFit(table, fit(table, false), fit(table, true));
writeFileSync('public/art/relief.bin', new Uint8Array(fitted));
console.log('Fitted desktop and phone meshes', fitted.byteLength, 'bytes');
