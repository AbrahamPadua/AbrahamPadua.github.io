// Make an offline Blender packet directly from the live sheet grids.
// node --experimental-strip-types scripts/studio.mjs
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { makeLeaves, bookmarks } from '../src/scripts/sculpture/geometry.ts';
import { makeSpreads } from '../src/scripts/sculpture/spread.ts';

const path = '.impeccable/build/';
await mkdir(path, { recursive: true });
const raw = await readFile('public/art/relief.bin');
const stack = makeLeaves(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), false);
const { position, sheetUV, cutUV, page } = stack.model.attributes;
const { measure } = makeSpreads();
const left = new Float32Array(10);
const right = new Float32Array(10);
const packing = new Float32Array(position.count * 10);
const mix = (x, y, t) => x + (y - x) * t;
const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
// A separate, non-destructive shape key holds the homepage pose. Store
// the original coordinates as the editable basis for the web export.
const meta = stack.sheets.map(
  ({ id, base, kind, segments, ribs, stack, order, page: index, span, breadth }) => {
    const name = kind
      ? ['Audiosweep', 'Music', 'Visual attention'][bookmarks.indexOf(index)]
      : stack === 'fan'
        ? 'Cerebellum'
        : stack === 'stem'
          ? 'Brainstem'
          : 'Cortex';
    for (let j = 0; j <= segments; j++) {
      const row = base + j * (ribs + 1);
      const t = page.getY(row),
        i = page.getX(row);
      measure(right, 0, i, t);
      if (kind) measure(left, 0, i - 1, t);
      for (let k = 0; k <= ribs; k++) {
        const n = row + k;
        const u = sheetUV.getX(n),
          v = sheetUV.getY(n);
        const x = position.getX(n),
          y = position.getY(n),
          z = position.getZ(n);
        const a = stack === 'main' ? 1 : smooth(0.55, 1, t);
        let dx = right[0] * a,
          dy = right[1] * a,
          dz = right[2] * a;
        if (kind) {
          const ripple = Math.sin(Math.PI * u);
          const width = Math.max(0, right[0] - left[0]);
          dx = mix(left[0], right[0], u);
          dy = mix(left[1], right[1], u);
          dz = mix(left[2], right[2], u) + ripple * (2 + width * 0.12);
          if (index === bookmarks[0]) {
            dx += ripple * 3 * Math.sin(23 * t);
            dy += ripple * 7 * (Math.exp(-7 * t) + Math.sin(14 * t));
            const lip = position.getZ(row) + 17 + 16 * ripple;
            dz = mix(dz, lip - z, 1 - smooth(0.65, 0.99, t));
          }
        }
        dy -= Math.max(0, dy) * smooth(383, 501, y) * 0.54;
        packing.set([x, y, z, u, v, dx, dy, dz, cutUV.getX(n), cutUV.getY(n)], 10 * n);
      }
    }
    return { id, base, stack, order, segments, ribs, span, breadth, name, kind, page: index };
  }
);
await writeFile(path + 'paper.f32', new Uint8Array(packing.buffer));
await writeFile(path + 'paper.json', JSON.stringify(meta));
console.log(meta.length, 'numbered meshes,', position.count, 'material points');
stack.dispose();
