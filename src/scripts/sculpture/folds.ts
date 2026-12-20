import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4 } from 'three';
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
  let capacity = count * segments * (segments < 80 ? 19 : 26);
  let sheetUV = new Float32Array(capacity*2), crease = new Float32Array(capacity);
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
    sheetUV = enlarge(sheetUV, 2);
    crease = enlarge(crease, 1);
  }
  function vertex(p: Point, id: number, page: number, band: number) {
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
    crease[j] = Math.max(0,Math.min(1,band));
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
      const swapped = k===n-1 && offset!==0;
      for (let i = 0; i < points.length; i++) {
        const band = points[i][field]-k;
        loop[i] = vertex(points[i], id, page, swapped ? 1-band : band);
      }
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

  // Give each cut a paper coordinate system of its own. Its first few
  // millimetres wrap around the measured, irregular edge. The rest of the
  // sheet runs inwards, with an independent free corner at each end.
  const compact = segments < 80;
  const sheets = groups.map((g, id) => {
    if (!g.front.length) throw Error('Empty paper contour ' + id);
    const fanwise = g.stack === 'fan';
    const span = fanwise ? g.right - g.left : g.high - g.low;
    const breadth = Math.max(38, span * (fanwise ? .64 : .722) + Math.min(14, span * .08));
    const back: number[] = [];
    const lip = Math.min(.045, 6.4 / breadth);
    const along = (v: number) => Math.min(1,Math.max(0,
      (fanwise ? xyz[v*3]-g.left : g.high-xyz[v*3+1])/span));
    if (g.kind) {
      for (const v of g.front) {
        sheetUV[v*2] = pages[v*4+2];
        sheetUV[v*2+1] = pages[v*4+1];
      }
    } else {
      for (const v of g.front) {
        sheetUV[v*2] = crease[v]*lip;
        sheetUV[v*2+1] = along(v);
      }

      // Stitch the exact cuts to a regular two-dimensional lattice. A
      // zipper of triangles can keep every knot of the detailed fore-edge
      // without propagating its irregular spacing into the entire page.
      const edge = Array.from(new Set(g.seams)).sort((a,b)=>along(a)-along(b));
      if (edge.length<2) throw Error('Missing paper edge ' + id);
      const across = compact ? 14 : 22;
      const down = compact ? 24 : 40;
      while (vertices + edge.length + across*(down+1) >= capacity) grow();
      const seam = vertices;
      for (const v of edge) {
        const j = vertices++;
        for(let d=0; d<3; d++) {
          xyz[j*3+d]=xyz[v*3+d];
          pages[j*4+d]=pages[v*4+d];
        }
        pages[j*4+3]=-1;
        uv[j*2]=uv[v*2];
        uv[j*2+1]=uv[v*2+1];
        sheetUV[j*2]=sheetUV[v*2]=lip;
        sheetUV[j*2+1]=sheetUV[v*2+1];
        ids[j]=id;
      }
      const start = vertices;
      let knot = 0;
      for (let r=0; r<=down; r++) {
        const v=r/down;
        while(knot<edge.length-2 && along(edge[knot+1])<v) knot++;
        const a=edge[knot], b=edge[knot+1];
        const f=Math.max(0,Math.min(1,(v-along(a))/Math.max(.00001,along(b)-along(a))));
        const at=(array: Float32Array, stride: number, d: number) =>
          array[a*stride+d]*(1-f)+array[b*stride+d]*f;
        const x=fanwise ? g.left+v*span : at(xyz,3,0);
        const y=fanwise ? at(xyz,3,1) : g.high-v*span;
        const z=at(xyz,3,2);
        const binding = f<.5 ? a : b;
        const t = at(pages,4,1);
        for (let k=1; k<=across; k++) {
          const j=vertices++;
          const u=k/across;
          // The long parts disappear edge-on into the binding. There is
          // full paper width all the way to the last row, even at a tip.
          xyz[j*3]=x;
          xyz[j*3+1]=y;
          xyz[j*3+2]=z-(1-lip)*breadth*u;
          uv[j*2]=uv[binding*2];
          uv[j*2+1]=uv[binding*2+1];
          pages[j*4]=pages[binding*4];
          pages[j*4+1]=t;
          pages[j*4+2]=pages[binding*4+2];
          pages[j*4+3]=-1-u;
          sheetUV[j*2]=lip+(1-lip)*u;
          sheetUV[j*2+1]=v;
          ids[j]=id;
          if (k>1 && r) {
            const prev=j-across;
            back.push(prev-1,j-1,prev,prev,j-1,j);
          }
        }
      }
      for (let a=seam,b=start; a<start-1 || b<start+down*across;) {
        if (a<start-1 && (b===start+down*across || sheetUV[2*a+3]<sheetUV[(b+across)*2+1])) {
          back.push(a,a+1,b);
          a++;
        } else {
          back.push(a,b+across,b);
          b+=across;
        }
      }
    }
    const faces = new Uint32Array(g.front.length + back.length);
    faces.set(g.front);
    faces.set(back,g.front.length);
    const geometry = new BufferGeometry();
    geometry.setIndex(new BufferAttribute(faces,1));
    return {
      id,
      geometry,
      matrix: new Matrix4(),
      kind: g.kind,
      page: g.page,
      stack: g.stack,
      order: id >= fan ? id - fan : id >= stem ? id - stem : id,
      pivot: (g.left + g.right) / 2,
      center: (g.low + g.high) / 2,
      depth: g.depth,
      span, breadth,
      front: faces.subarray(0,g.front.length),
      back: faces.subarray(g.front.length),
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
  model.setAttribute('sheetUV', new BufferAttribute(sheetUV.subarray(0,vertices*2),2));
  // Each complete BufferGeometry owns its triangles. They share the vertex
  // buffers so a lifted sheet can leave the batch without a GPU copy.
  for (const s of sheets) {
    for(const [name,attribute] of Object.entries(model.attributes)) s.geometry.setAttribute(name,attribute);
  }
  const index = new BufferAttribute(indices, 1).setUsage(DynamicDrawUsage);
  model.setIndex(index);
  model.setDrawRange(0, used);
  let remaining: Uint32Array | undefined;
  function detach(sheet?: typeof sheets[number]) {
    let count=used;
    if (sheet) {
      remaining ??= new Uint32Array(indices.length);
      count=0;
      for (const other of sheets) {
        if (other === sheet) continue;
        remaining.set(other.front,count);
        count+=other.front.length;
      }
      for (const i of exposed) if (ids[i]!==sheet.id) remaining[count++]=i;
      index.array=remaining;
    } else index.array=indices;
    index.clearUpdateRanges();
    index.addUpdateRange(0,count);
    index.needsUpdate=true;
    model.setDrawRange(0,count);
  }
  function dispose() {
    for(const sheet of sheets) sheet.geometry.dispose();
    model.dispose();
  }
  return { model, sheets, segments, detach, dispose };
}

export type PaperStack = ReturnType<typeof fitSheets>;
export type PaperSheet = PaperStack['sheets'][number];
