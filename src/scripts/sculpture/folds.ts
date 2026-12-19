import { BufferAttribute } from 'three';
import type { makeLeaves } from './geometry';

type Book = ReturnType<typeof makeLeaves>;
type Field = 'main' | 'fan' | 'stem' | 'bottom' | 'fork';
type Point = Record<Field, number> & {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
  t: number;
  across: number;
};

function cross(a: Point, b: Point, key: Field, value: number) {
  // Always compute the crossing in increasing order, so adjacent triangles
  // that visit an edge in opposite directions get the very same vertex.
  if (a[key] > b[key]) [a, b] = [b, a];
  const f = (value - a[key]) / (b[key] - a[key]);
  const lerp = (s: number, t: number) => s + f * (t - s);
  const p = {
    x: lerp(a.x, b.x),
    y: lerp(a.y, b.y),
    z: lerp(a.z, b.z),
    u: lerp(a.u, b.u),
    v: lerp(a.v, b.v),
    t: lerp(a.t, b.t),
    across: lerp(a.across, b.across),
    main: lerp(a.main, b.main),
    stem: lerp(a.stem, b.stem),
    fan: lerp(a.fan, b.fan),
    bottom: lerp(a.bottom, b.bottom),
    fork: lerp(a.fork, b.fork),
  };
  p[key] = value;
  return p;
}

function half(poly: Point[], key: Field, at: number, sign: number) {
  const result: Point[] = [];
  let a = poly[poly.length - 1];
  for (const b of poly) {
    if ((a[key] - at) * (b[key] - at) < 0) result.push(cross(a, b, key, at));
    if (sign * (b[key] - at) >= 0) result.push(b);
    a = b;
  }
  return result;
}

// Split the original front triangles along measured paper valleys. Every
// intersection inherits the original UV, depth and binding coordinates.
// The same curved fronts remain in the draw range after the last landing.
export function fitSheets(book: Book, measurements: ArrayBuffer) {
  const { model, pieces, segments } = book;
  const src = model.attributes;
  const fields = new Int16Array(measurements);
  const [version, rows, stems, fans] = fields;
  const count = pieces.findIndex((p) => p.kind > 0);
  if (version !== 1 || fields.length !== 4 + 5 * (rows + 1) * (count + 1))
    throw Error('Invalid fold measurements');
  const stem = pieces.length,
    fan = stem + stems;
  const groups = Array.from({ length: fan + fans }, (_, id) => ({
    stack: id < stem ? 'main' : id < fan ? 'stem' : 'fan',
    page: pieces[id]?.page ?? 0,
    kind: pieces[id]?.kind ?? 0,
    left: Infinity,
    right: -Infinity,
    low: Infinity,
    high: -Infinity,
    depth: 0,
    front: [] as number[],
    seams: [] as number[],
    cell: -1,
    corners: new Map<number, number>(),
  }));

  let vertices = 0;
  // Reserve space for the measured cuts. Only the inserts and the seven
  // scroll-facing sides need to be copied from the original geometry.
  let capacity = count * segments * 19;
  let xyz = new Float32Array(capacity * 3),
    uv = new Float32Array(capacity * 2);
  let pages = new Float32Array(capacity * 4),
    ids = new Float32Array(capacity);
  function grow() {
    capacity = Math.ceil(capacity * 1.35);
    const enlarge = (array: Float32Array, stride: number) => {
      const result = new Float32Array(capacity * stride);
      result.set(array);
      return result;
    };
    xyz = enlarge(xyz, 3);
    uv = enlarge(uv, 2);
    pages = enlarge(pages, 4);
    ids = enlarge(ids, 1);
  }
  function vertex(p: Point, id: number, page: number) {
    const g = groups[id];
    // An intersection belongs to both adjacent triangles, but never to
    // a neighbouring sheet. Match at the precision of a float attribute.
    if (g.cell !== page) {
      g.corners.clear();
      g.cell = page;
    }
    const key = Math.round(p.t * 2 ** 26) * 2 ** 25 + Math.round(p.across * 2 ** 24);
    const cached = g.corners.get(key);
    if (cached !== undefined) return cached;
    if (vertices >= capacity) grow();
    const j = vertices++;
    g.corners.set(key, j);
    xyz[j * 3] = p.x;
    xyz[j * 3 + 1] = p.y;
    xyz[j * 3 + 2] = p.z;
    uv[j * 2] = p.u;
    uv[j * 2 + 1] = p.v;
    pages[j * 4] = page;
    pages[j * 4 + 1] = p.t;
    pages[j * 4 + 2] = -1 + 0.5 * p.across;
    ids[j] = id;
    g.left = Math.min(g.left, p.x);
    g.right = Math.max(g.right, p.x);
    g.low = Math.min(g.low, p.y);
    g.high = Math.max(g.high, p.y);
    g.depth = Math.max(g.depth, p.z);
    return j;
  }
  const loop: number[] = [];
  function strips(poly: Point[], page: number, field: Field, offset: number, n: number) {
    if (poly.length < 3) return;
    let min = Infinity,
      max = -Infinity;
    for (const p of poly) {
      min = Math.min(min, p[field]);
      max = Math.max(max, p[field]);
    }
    const first = Math.min(n - 1, Math.floor(min));
    const last = Math.min(n - 1, Math.max(first, Math.ceil(max) - 1));
    for (let k = first; k <= last; k++) {
      let points = k > first ? half(poly, field, k, 1) : poly;
      if (k < last) points = half(points, field, k + 1, -1);
      if (points.length < 3) continue;
      const id = offset + k,
        g = groups[id];
      for (let i = 0; i < points.length; i++) loop[i] = vertex(points[i], id, page);
      for (let i = 2; i < points.length; i++) g.front.push(loop[0], loop[i - 1], loop[i]);
      for (let i = 0; i < points.length; i++) {
        const a = points[i],
          b = points[(i + 1) % points.length];
        const seam = k === n - 1 && offset ? k : k + 1;
        if (a[field] !== seam || b[field] !== seam || Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 0.008) continue;
        g.seams.push(loop[i], loop[(i + 1) % points.length]);
      }
    }
  }
  function split(poly: Point[], page: number) {
    if (poly.some((p) => p.bottom < 0)) {
      strips(poly.every((p) => p.bottom <= 0) ? poly : half(poly, 'bottom', 0, -1), page, 'main', 0, count);
    }
    if (!poly.some((p) => p.bottom > 0)) return;
    const lower = poly.every((p) => p.bottom >= 0) ? poly : half(poly, 'bottom', 0, 1);
    if (lower.some((p) => p.fork < 0)) strips(half(lower, 'fork', 0, -1), page, 'stem', stem, stems);
    if (lower.some((p) => p.fork >= 0)) strips(half(lower, 'fork', 0, 1), page, 'fan', fan, fans);
  }
  function corner(i: number, j: number, k: number): Point {
    const r = (j * rows) / segments,
      a = Math.min(rows - 1, Math.floor(r));
    const start = 4 + ((i + k) * (rows + 1) + a) * 5;
    const val = (index: number) =>
      fields[start + index] + (r - a) * (fields[start + index + 5] - fields[start + index]);
    const piece = pieces[i],
      v = piece.base + j * (piece.ribs + 1) + k;
    return {
      x: src.position.getX(v),
      y: src.position.getY(v),
      z: src.position.getZ(v),
      u: src.uv.getX(v),
      v: src.uv.getY(v),
      across: k,
      t: j / segments,
      main: val(0) / 128,
      bottom: val(1),
      fork: val(2),
      fan: val(3) / 128,
      stem: val(4) / 128,
    };
  }
  const exposed: number[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const { base, ribs, exposed: visible, kind } = pieces[i];
    const g = groups[i];
    if (!kind) {
      let a = corner(i, 0, 0),
        d = corner(i, 0, 1);
      for (let j = 1; j <= segments; j++) {
        const b = corner(i, j, 0),
          c = corner(i, j, 1);
        split([a, b, c], i);
        split([c, d, a], i);
        a = b;
        d = c;
      }
      if (!visible) continue;
    } else {
      const { pivot, center, height } = pieces[i];
      g.left = g.right = pivot;
      g.low = center - height / 2;
      g.high = center + height / 2;
      g.depth = 300;
    }
    const target = kind ? g.front : exposed;
    const size = (segments + 1) * (ribs + 1);
    if (vertices + size > capacity) grow();
    const start = vertices;
    xyz.set(src.position.array.subarray(3 * base, 3 * (base + size)), start * 3);
    uv.set(src.uv.array.subarray(2 * base, 2 * (base + size)), start * 2);
    pages.set(src.page.array.subarray(4 * base, 4 * (base + size)), start * 4);
    ids.fill(i, start, start + size);
    vertices += size;
    for (let j = 0; j < segments; j++)
      for (let k = kind ? 0 : 2; k < ribs; k++) {
        const a = start + j * (ribs + 1) + k,
          b = a + ribs + 1;
        target.push(a, b, b + 1, b + 1, a + 1, a);
      }
  }

  // Taper each hidden back to its own tips, including the boundary where
  // a vertical sheet ends over the horizontally layered fan.
  const starts = new Uint32Array(vertices);
  const sheets = groups.map((g, id) => {
    if (!g.front.length) throw Error('Empty paper contour ' + id);
    const vertical = g.stack !== 'fan';
    const origin = vertical ? g.low : g.left;
    const length = (vertical ? g.high : g.right) - origin;
    const back: number[] = [];
    const steps = id < stem ? 3 : 2;
    function rib(v: number) {
      if (starts[v]) return starts[v];
      if (vertices + steps + 1 > capacity) grow();
      const t = Math.min(1, Math.max(0, (xyz[3 * v + (vertical ? 1 : 0)] - origin) / length));
      const z = xyz[3 * v + 2];
      const depth = id < stem ? 1.87 * z + 21 : 0.79 * z + 20;
      const span = Math.max(18, depth * Math.pow(4 * t * (1 - t), 0.21));
      starts[v] = vertices;
      for (let k = 0; k <= steps; k++) {
        const j = vertices++;
        xyz[3 * j] = xyz[3 * v];
        xyz[3 * j + 1] = xyz[3 * v + 1];
        xyz[3 * j + 2] = z - (span * k) / steps;
        uv[2 * j] = uv[2 * v];
        uv[2 * j + 1] = uv[2 * v + 1];
        pages[4 * j] = pages[4 * v];
        pages[4 * j + 1] = pages[4 * v + 1];
        pages[4 * j + 2] = pages[4 * v + 2];
        pages[4 * j + 3] = -1 - k / steps;
        ids[j] = id;
      }
      return starts[v];
    }
    for (let j = 0; j < g.seams.length; j += 2) {
      let a = rib(g.seams[j]),
        b = rib(g.seams[j + 1]);
      for (let k = 0; k < steps; k++, a++, b++) back.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return {
      id,
      kind: g.kind,
      page: g.page,
      stack: g.stack,
      order: id >= fan ? id - fan : id >= stem ? id - stem : id,
      pivot: (g.left + g.right) / 2,
      center: (g.low + g.high) / 2,
      depth: g.depth,
      span: Math.max(g.high - g.low, g.right - g.left),
      front: new Uint32Array(g.front),
      back: new Uint32Array(back),
    };
  });
  const full = exposed.length + sheets.reduce((n, s) => n + s.front.length + s.back.length, 0);
  const indices = new Uint32Array(full);
  let used = 0;
  for (const s of sheets) {
    indices.set(s.front, used);
    used += s.front.length;
  }
  indices.set(exposed, used);
  used += exposed.length;
  model.setAttribute('position', new BufferAttribute(xyz.subarray(0, vertices * 3), 3));
  model.setAttribute('uv', new BufferAttribute(uv.subarray(0, vertices * 2), 2));
  model.setAttribute('page', new BufferAttribute(pages.subarray(0, vertices * 4), 4));
  model.setAttribute('piece', new BufferAttribute(ids.subarray(0, vertices), 1));
  model.setIndex(new BufferAttribute(indices, 1));
  model.setDrawRange(0, used);
  return { model, sheets, segments };
}
