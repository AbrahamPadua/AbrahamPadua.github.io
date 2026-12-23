// Offline only. The first sweeps distribute contact corrections along the
// paper. The last sweep fixes each side of the stack in turn, leaving both
// the editable Blender contours and the web's interactive grid intact.
import { readFileSync, writeFileSync } from 'node:fs';
import { bookmarks, count, makeLeaves } from '../src/scripts/sculpture/geometry.ts';
import { surface } from './surface.mjs';
import { packRelief } from '../src/scripts/sculpture/relief.ts';
import { packFit, attachFit } from './section-data.mjs';

function fit(table, compact) {
  const book = makeLeaves(table, compact);
  const { sheets, model } = book;
  const p = model.attributes.position.array,
    orig = p.slice();
  const end = sheets.findIndex((s) => s.kind);
  const fan = sheets.findIndex((s) => s.stack === 'fan');
  const white = sheets.slice(0, end);
  const mesh = surface(white, p);
  // A high mass at the tips lets the interior take most of the bend.
  const w = new Float32Array(p.length / 3);
  for (const { base, ribs, segments, id } of white) {
    for (let j = 0; j <= segments; j++)
      for (let k = 0; k <= ribs; k++) {
        w[base + j * (ribs + 1) + k] =
          (k === 0 || k === ribs ? 0.08 : 1) * (j === 0 || j === segments ? 0.54 : 1);
      }
  }
  function distribute(axis, sign) {
    return mesh.projector(axis, sign, (gap, space, a, b, c, d, i, j, k, l) => {
      const sum = w[a] * i * i + w[b] * j * j + w[c] * k * k + w[d] * l * l;
      const scale = (sign * (space - gap)) / sum;
      p[3 * a + axis] += scale * w[a] * i;
      p[3 * b + axis] += scale * w[b] * j;
      p[3 * c + axis] += scale * w[c] * k;
      p[3 * d + axis] += scale * w[d] * l;
    });
  }
  const x = distribute(0, 1),
    y = distribute(1, -1);
  const slot = (a, b) => b < count && bookmarks.some((mark) => a < mark && mark <= b);
  function sweep(pass, join) {
    mesh.refit();
    const forward = pass % 2 === 0;
    for (let i = 0; i < end; i++)
      for (let j = i + 1; j < end; j++) {
        const a = forward ? i : end - 1 - j;
        const b = forward ? j : end - 1 - i;
        if ((a < count && b >= count) !== join) continue;
        (join || a >= fan ? y : x)(a, b, slot(a, b) ? 5.3 : 1.06);
      }
  }
  function smooth() {
    const before = p.slice();
    for (const { base, segments, ribs, closed } of white) {
      const step = 3 * (ribs + 1);
      for (let j = 0; j <= segments; j++)
        for (const k of closed)
          for (let d = 0; d < 2; d++) {
            const index = 3 * base + j * step + 3 * k + d;
            let total = 0,
              weight = 0;
            for (let t = Math.max(-4, -j); t <= Math.min(segments - j, 4); t++) {
              const at = index + t * step,
                mass = 5 - Math.abs(t);
              total += (before[at] - orig[at]) * mass;
              weight += mass;
            }
            p[index] += 0.76 * (orig[index] + total / weight - before[index]);
          }
    }
  }

  // The soft solve can disturb a previously satisfied contact. Finish in
  // binding order. Here only the next sheet may move, so another contact
  // on the same sheet can only increase the earlier clearances.
  function seat(axis, sign) {
    return mesh.projector(axis, sign, (gap, space, a, b, c, d, i, j, k, l) => {
      const delta = sign * (space - gap + 0.0005);
      if (i > 0) p[a * 3 + axis] += delta;
      if (j > 0) p[b * 3 + axis] += delta;
      if (k > 0) p[c * 3 + axis] += delta;
      if (l > 0) p[d * 3 + axis] += delta;
    });
  }
  const right = seat(0, 1),
    down = seat(1, -1);
  function polish() {
    mesh.refit();
    for (let b = 1; b < end; b++) {
      for (let a = 0; a < b; a++) {
        const margin = slot(a, b) ? 4.85 : 0.78;
        if ((b >= count && a < count) || a >= fan) down(a, b, margin);
        else if (b < fan) right(a, b, margin);
      }
      mesh.refit(b);
    }
  }

  const stages = compact ? 16 : 22;
  for (let pass = 0; pass < stages; pass++) {
    sweep(pass, true);
    sweep(pass, false);
    if (pass < 4) smooth();
    if ((pass + 1) % 4 === 0)
      console.log(compact ? 'Phone' : 'Desktop', pass + 1, 'of', stages, 'passes');
  }
  polish();
  const correction = packFit(sheets, orig, p);
  book.dispose();
  return correction;
}

const raw = readFileSync(0);
const table = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const out = await packRelief(attachFit(table, fit(table, false), fit(table, true)));
writeFileSync('public/art/relief.bin', new Uint8Array(out));
console.log('Seated both sizes in', out.byteLength, 'bytes');
