export function packFit(sheets, before, after) {
  const encoded = [];
  let skip = 0;
  function flush() {
    if (skip) encoded.push(-32769 + skip);
    skip = 0;
  }
  for (const { base, segments, ribs, closed: bound, kind } of sheets) {
    if (kind) continue;
    const anchors = bound;
    for (let j = 0; j <= segments; j++) {
      const start = base + j * (ribs + 1);
      for (let d = 0; d < 2; d++)
        for (const k of anchors) {
          const n = (start + k) * 3 + d;
          const delta = Math.round((after[n] - before[n]) * 32);
          if (!Number.isFinite(delta) || Math.abs(delta) >= 16384) throw Error('Invalid fit');
          if (delta === 0) {
            if (++skip === 16384) flush();
          } else {
            flush();
            encoded.push(delta);
          }
        }
    }
  }
  flush();
  return new Int16Array(encoded);
}
export function attachFit(table, full, small) {
  const size = table.byteLength;
  const buffer = new ArrayBuffer(size + 8 + full.byteLength + small.byteLength);
  new Uint8Array(buffer).set(new Uint8Array(table));
  new Int16Array(buffer)[0] = 5;
  const meta = new DataView(buffer, size);
  meta.setUint32(0, full.length, true);
  meta.setUint32(4, small.length, true);
  new Int16Array(buffer, size + 8).set(full);
  new Int16Array(buffer, size + 8 + full.byteLength).set(small);
  return buffer;
}
