// The outlines of the paper brain travel as the difference between each number
// and a guess made from its neighbours: the point before it, the same point on
// the sheet before, and the point before that one. The differences are small,
// so gzip packs them to less than half. It loses nothing, the browser unpacks
// it by itself, and it does not depend on how the host compresses a .bin.
// scripts/relief.mjs packs them.
//
// Each part of the table is a grid. A point is a fixed number of columns, and
// a sheet a fixed number of values.
export const magic = 0x36505250;

/* The file starts with the mark, how many values and how many parts there are,
   then the end, columns and sheet length of each part. The low bytes and the
   high bytes follow, one column of one part at a time. */
export async function unpackRelief(packed: BufferSource) {
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const [mark, n, parts] = new Int32Array(bytes, 0, 3);
  if (mark !== magic) throw Error('Invalid paper sections');
  const grids = new Int32Array(bytes, 12, 3 * parts), start = 12 + 12 * parts;
  const low = new Uint8Array(bytes, start, n), high = new Uint8Array(bytes, start + n, n);
  const values = new Int16Array(n);
  let from = 0;
  for (let g = 0; g < grids.length; g += 3) {
    const [to, columns, sheet] = grids.subarray(g, g + 3), rows = (to - from) / columns;
    for (let c = 0; c < columns; c++)
      for (let i = from + c, p = from + c * rows; i < to; i += columns, p++) {
        const code = low[p] | (high[p] << 8);
        let value = code & 1 ? ~(code >> 1) : code >> 1;
        if (i >= from + columns) value += values[i - columns];
        if (sheet && i >= from + sheet) value += values[i - sheet];
        if (sheet && i >= from + sheet + columns) value -= values[i - sheet - columns];
        values[i] = value;
      }
    from = to;
  }
  return values.buffer;
}
// A phone draws every other row, so it has a smaller file of its own.
export const reliefURL = (compact: boolean) => (compact ? '/art/relief-small.bin' : '/art/relief.bin');
export async function loadRelief(compact: boolean) {
  const response = await fetch(reliefURL(compact));
  if (!response.ok) throw Error('Page measurements unavailable');
  return response.arrayBuffer();
}
