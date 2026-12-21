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
const { data: folds, width: columns } = stack.inserts.image;
const right = new Float32Array(10);
const packing = new Float32Array(position.count * 13);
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
      for (let k = 0; k <= ribs; k++) {
        const n = row + k;
        const u = sheetUV.getX(n),
          v = sheetUV.getY(n);
        const x = position.getX(n),
          y = position.getY(n),
          z = position.getZ(n);
        const slide = (stack === 'main' ? 1 : smooth(0.55, 1, t)) * (1 - smooth(0.012, 0.51, u));
        let dx = right[0] * slide, dy = right[1] * slide, dz = right[2] * slide;
        let px = x, py = y, pz = z;
        if (kind) {
          const chapter = bookmarks.indexOf(index);
          const step = 4 * columns * (segments + 1);
          const grip = chapter * 2 * step + 4 * (j * columns + k);
          const key = grip + step;
          const tuck = 96 * (1 - 2 * t);
          // The web shader samples these exact material points too.
          px = folds[key];
          py = folds[key+1] - tuck * (1 - folds[key+3]);
          pz = folds[key+2];
          if (chapter === 0) {
            const seated = 1 - folds[grip+3];
            dx = folds[grip] - x + right[0] * seated;
            dy = folds[grip+1] - y + (right[1] - tuck) * seated;
            dz = folds[grip+2] - z + right[2] * seated;
          } else {
            dx = right[0];
            dy = right[1] - tuck;
            dz = right[2];
          }
        }
        if (!kind) dy -= Math.max(0, dy) * smooth(383, 501, y) * 0.54;
        packing.set([x, y, z, u, v, dx, dy, dz, cutUV.getX(n), cutUV.getY(n), px, py, pz], 13 * n);
      }
    }
    return { id, base, stack, order, segments, ribs, span, breadth, name, kind, page: index };
  }
);
await writeFile(path + 'paper.f32', new Uint8Array(packing.buffer));
await writeFile(path + 'paper.json', JSON.stringify(meta));
console.log(meta.length, 'numbered meshes,', position.count, 'material points');
stack.dispose();
