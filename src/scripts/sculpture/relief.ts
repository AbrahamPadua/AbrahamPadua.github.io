// The outlines of the paper brain travel as differences between neighbouring
// points, low bytes before high ones, inside gzip. That is half the size and
// loses nothing, and it does not depend on how the host compresses a .bin.
// Each part of the table repeats after a fixed number of columns.
function parts([, rows, stems, fans]: Int16Array, length: number) {
  const sheets = 126 + stems + fans;
  const near = 4 + 8 * (rows + 1) * (sheets + 3);
  // Seven numbers at 2 × 25 stations and at each row of the far side.
  const far = near + 7 * (50 + rows + 1) * sheets;
  return [[4, near, 8], [near, far, 7], [far, length, 1]];
}
const through = (data: BufferSource, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer();

export function packRelief(table: ArrayBuffer) {
  const values = new Int16Array(table), n = values.length, bytes = new Uint8Array(2 * n);
  const put = (at: number, value: number) => {
    bytes[at] = value;
    bytes[n + at] = value >> 8;
  };
  for (let i = 0; i < 4; i++) put(i, values[i]);
  for (const [from, to, columns] of parts(values, n))
    for (let i = from; i < to; i++) put(i, values[i] - (i < from + columns ? 0 : values[i - columns]));
  return through(bytes, new CompressionStream('gzip'));
}
export async function unpackRelief(packed: BufferSource) {
  const bytes = new Uint8Array(await through(packed, new DecompressionStream('gzip')));
  const n = bytes.length / 2, values = new Int16Array(n);
  for (let i = 0; i < n; i++) values[i] = bytes[i] | (bytes[n + i] << 8);
  for (const [from, to, columns] of parts(values, n))
    for (let i = from + columns; i < to; i++) values[i] += values[i - columns];
  return values.buffer;
}
export async function loadRelief() {
  const response = await fetch('/art/relief.bin');
  if (!response.ok) throw Error('Page measurements unavailable');
  return unpackRelief(await response.arrayBuffer());
}
