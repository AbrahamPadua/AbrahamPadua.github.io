// Pack the outlines of the paper brain for the browser.
//
//   node --experimental-strip-types scripts/relief.mjs
//
// assets/sculpture/relief.bin holds everything that was measured. Each device
// gets a file with only the numbers it reads: every row and the desktop fit,
// or every other row and the phone fit. The paper comes out the same to the
// last bit, and tests/geometry.mjs checks that it does.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { magic, unpackRelief } from '../src/scripts/sculpture/relief.ts';
import { across, bookmarks, count, cutLeaves } from '../src/scripts/sculpture/sections.ts';

export const master = new URL('../assets/sculpture/relief.bin', import.meta.url);
const shape = ([, rows, stems, fans]) => {
  const sheets = count + stems + fans, near = 8 * (rows + 1), far = 7 * (2 * across.length + rows + 1);
  const sides = 4 + near * (sheets + bookmarks.length);
  return { rows, sheets, near, far, sides, end: sides + far * sheets };
};
// [end, columns, length of a sheet]
const outlines = (values) => {
  const { near, far, sides, end } = shape(values);
  return [[4, 1, 0], [sides, 8, near], [end, 7, far]];
};

export async function packRelief(table, parts) {
  const values = new Int16Array(table), n = values.length;
  parts ??= [...outlines(values), [n, 1, 0]];
  const low = Buffer.alloc(n), high = Buffer.alloc(n);
  let from = 0;
  for (const [to, columns, sheet] of parts) {
    const rows = (to - from) / columns, first = from;
    if (!Number.isInteger(rows)) throw Error('A part of the table is not a grid');
    const at = (i) => (i < first ? 0 : values[i]);
    for (let i = from; i < to; i++) {
      const guess = at(i - columns) + (sheet ? at(i - sheet) - at(i - sheet - columns) : 0);
      // Keep 16 bits, then put the sign in the lowest one.
      const d = ((values[i] - guess) << 16) >> 16, code = d < 0 ? ~d * 2 + 1 : d * 2;
      const c = (i - from) % columns, p = from + c * rows + (i - from - c) / columns;
      low[p] = code;
      high[p] = code >> 8;
    }
    from = to;
  }
  const head = Buffer.from(new Int32Array([magic, n, parts.length, ...parts.flat()]).buffer);
  const packed = gzipSync(Buffer.concat([head, low, high]), { level: 9, memLevel: 9 });
  if (!Buffer.from(await unpackRelief(packed)).equals(Buffer.from(table))) throw Error('The outlines change when they are packed');
  return packed;
}

/* Keep what one device reads. */
export function trim(table, compact) {
  const source = new Int16Array(table), { rows, sheets, near, far, sides, end } = shape(source);
  const step = compact ? 2 : 1, kept = (length) => Array.from({ length: length / step + 1 }, (_, i) => i * step);
  const out = [...source.subarray(0, 4)];
  out[1] = rows / step;
  for (let s = 0; s < sheets + bookmarks.length; s++)
    for (const r of kept(rows)) out.push(...source.subarray(4 + near * s + 8 * r, 4 + near * s + 8 * (r + 1)));
  for (let s = 0; s < sheets; s++) {
    const at = sides + far * s, body = at + 14 * across.length;
    out.push(...source.subarray(at, body));
    for (const r of kept(rows)) out.push(...source.subarray(body + 7 * r, body + 7 * (r + 1)));
  }
  // The fit skips over zeros. Written out in full it is a grid as well.
  const meta = new DataView(table, end * 2), lengths = [meta.getUint32(0, true), meta.getUint32(4, true)];
  const packed = source.subarray(end + 4 + (compact ? lengths[0] : 0)).subarray(0, lengths[+compact]), whole = [];
  for (const value of packed)
    if (value < -16384) for (let k = value + 32768; k >= 0; k--) whole.push(0);
    else whole.push(value);
  const size = compact ? [0, whole.length] : [whole.length, 0];
  const start = out.length + 4;
  out.push(...new Int16Array(new Uint32Array(size).buffer));
  for (const value of whole) out.push(value);
  const result = new Int16Array(out).buffer;
  const parts = [...outlines(new Int16Array(result)), [start, 1, 0]];
  let to = start;
  const cut = cutLeaves(result, compact);
  for (const stack of ['main', 'small']) {
    const group = cut.sheets.filter(({ kind, stack: name }) => !kind && (name === 'main') === (stack === 'main'));
    // Stem and cerebellum have the same grid.
    const [{ segments, closed }] = group;
    if (group.some((sheet) => sheet.segments !== segments || sheet.closed.length !== closed.length)) throw Error('Uneven sheets');
    to += group.length * (segments + 1) * 2 * closed.length;
    parts.push([to, 2 * closed.length, (segments + 1) * 2 * closed.length]);
  }
  return { table: result, parts };
}
export async function writeRelief(table) {
  for (const compact of [false, true]) {
    const cut = trim(table, compact), out = await packRelief(cut.table, cut.parts);
    const name = compact ? 'relief-small.bin' : 'relief.bin';
    writeFileSync(new URL('../public/art/' + name, import.meta.url), out);
    console.log(name, out.length, 'bytes');
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href)
  await writeRelief(await unpackRelief(readFileSync(master)));
