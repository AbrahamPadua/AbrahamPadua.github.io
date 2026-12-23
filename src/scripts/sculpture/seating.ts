// A fit is measured at the ribs used by the bound mesh. The full
// paper grid interpolates that displacement in material space, so the
// camera, picking pass and detached paper all start on the same surface.
type Cut = { base: number; segments: number; ribs: number; closed: number[]; kind: number };

export function fitCuts(
  table: ArrayBuffer,
  offset: number,
  compact: boolean,
  sheets: Cut[],
  xyz: Float32Array,
  uv: Float32Array,
) {
  const meta = new DataView(table, offset);
  const lengths = [meta.getUint32(0, true), meta.getUint32(4, true)];
  if (offset + 8 + 2 * (lengths[0] + lengths[1]) !== table.byteLength)
    throw Error('Invalid paper sections');
  const data = new Int16Array(
    table,
    offset + 8 + (compact ? 2 * lengths[0] : 0),
    lengths[+compact],
  );
  let cursor = 0;
  let skip = 0;
  function read() {
    if (skip > 0) {
      skip--;
      return 0;
    }
    const value = data[cursor++];
    if (value < -16384) {
      skip = value + 32768;
      return 0;
    }
    return value / 32;
  }
  for (const { base, segments, ribs, closed: anchors, kind } of sheets) {
    if (kind) continue;
    for (let j = 0; j <= segments; j++) {
      const start = base + j * (ribs + 1);
      for (let d = 0; d < 2; d++) {
        let prev = start;
        let from = read();
        xyz[3 * start + d] += from;
        for (let k = 1; k < anchors.length; k++) {
          const next = start + anchors[k];
          const to = read();
          if (from || to) {
            const du = uv[next * 2] - uv[prev * 2];
            for (let i = prev + 1; i <= next; i++) {
              const t = (uv[i * 2] - uv[prev * 2]) / du;
              xyz[i * 3 + d] += from + (to - from) * t;
            }
          }
          prev = next;
          from = to;
        }
      }
    }
  }
  if (cursor !== data.length || skip) throw Error('Invalid fit for bound paper');
}
