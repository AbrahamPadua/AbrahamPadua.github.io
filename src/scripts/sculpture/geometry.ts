import { fitCuts } from './fit.ts';
import { makeInserts, turns } from './insert.ts';
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4 } from 'three';

export const width = 1586;
export const height = 992;
export const bookmarks = [27, 57, 86];
export const count = 126;

function smooth(start: number, end: number, x: number) {
  const u = Math.min(1, Math.max(0, (x - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

export function makeLeaves(table: ArrayBuffer, compact: boolean, cut?: number, fit = true) {
  const records = new Int16Array(table);
  const [version, rows, stems, fans] = records;
  const inserts = count + stems + fans;
  const end = 4 + 8 * (rows + 1) * (inserts + bookmarks.length);
  if ((version !== 2 && version !== 3) || records.length < end || (version === 3 && records.length <= end + 4)) {
    throw Error('Invalid paper sections');
  }
  const defs: {
    start: number;
    page: number;
    kind: number;
    stack: string;
    order: number;
    segments: number;
    ribs: number;
    base: number;
  }[] = [];
  let total = 0;
  function plan(id: number, kind = 0) {
    const chapter = id - inserts;
    const fan = !kind && id >= count + stems;
    const stack = id < count || kind ? 'main' : fan ? 'fan' : 'stem';
    const order = id - (fan ? count + stems : stack === 'stem' ? count : 0);
    const segments = kind || stack === 'main' ? (compact ? 64 : 128) : compact ? 32 : 64;
    const ribs = kind ? (compact ? 48 : 72) : compact ? 14 : 18;
    const start = 4 + id * (rows + 1) * 8;
    const page = kind
      ? bookmarks[chapter]
      : id < count
        ? id
        : Math.round((records[start] / 16 - 163) / 10);
    defs.push({ start, page, kind, stack, order, segments, ribs, base: total });
    total += (segments + 1) * (ribs + 1);
  }
  for (let i = 0; i < inserts; i++) plan(i);
  for (let i = 0; i < bookmarks.length; i++) plan(inserts + i, 1);
  const keys = makeInserts(
    defs[inserts].ribs,
    defs[inserts].segments,
    records,
    bookmarks,
    defs[0].ribs
  );

  const xyz = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const cutUV = new Uint16Array(total * 2);
  const plane = new Float32Array(total * 4);
  const hull = new Int16Array(total * 4);
  const ids = new Float32Array(total);
  const model = new BufferGeometry();
  model.setAttribute('position', new BufferAttribute(xyz, 3));
  model.setAttribute('sheetUV', new BufferAttribute(uv, 2));
  model.setAttribute('cutUV', new BufferAttribute(cutUV, 2, true));
  model.setAttribute('page', new BufferAttribute(plane, 4));
  model.setAttribute('hull', new BufferAttribute(hull, 4, true));
  model.setAttribute('piece', new BufferAttribute(ids, 1));

  // Every ruled surface continues all the way around the back of the
  // sculpture. The first few ribs turn tightly around a thin rolled lip.
  // The broad hidden face gets the same UVs in the binding and in a hand.
  const sheets = defs.map(({ start, page, kind, stack, order, segments, ribs, base }, id) => {
    if (id === inserts && fit && version === 3) fitCuts(table, end * 2, compact, defs, xyz, uv);
    const fan = stack === 'fan',
      small = stack !== 'main';
    const faces = new Uint32Array(6 * segments * ribs);
    const outer = kind ? ribs : 5;
    const stride = ribs + 1;
    // Keep one bend inside each return even at rest. A straight chord
    // between lip and spine can be seen edge-on through the next gap.
    const closed = [0, 4, 5, fan ? 12 : 8, ribs];
    const folded = kind ? faces : new Uint32Array(segments * (closed.length - 1) * 6);
    const step = kind ? 1 : small ? 2 : compact ? 2 : 4;
    const airborne = kind ? faces : new Uint32Array((segments / step) * ribs * 6);
    let left = Infinity,
      right = -Infinity,
      top = -Infinity,
      bottom = Infinity,
      depth = 0,
      back = Infinity;
    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      const a = start + 8 * rows * v;
      const x = records[a] / 16 - width / 2,
        y = height / 2 - records[a + 1] / 16;
      const z = records[a + 2] / 16,
        length = records[a + 3] / 16;
      const t = kind ? v : 0.5 - 0.5 * Math.cos(Math.PI * v);
      const hinge = small ? Math.min(125, Math.max(0, Math.round((x + 630) / 10))) : page;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
      depth = Math.max(depth, z);
      back = Math.min(back, z - length);
      // Where one leaf rises above its neighbour, the projecting lip
      // rolls forward to expose a wider crescent of the actual face.
      const rise = small || kind || order === 0 ? 0 : z - records[a - 8 * (rows + 1) + 2] / 16;
      const reveal = Math.min(1, Math.max(0, (rise - 32) / 97));
      const shoulder = small || kind ? 0 : Math.max(0, records[a + 5] / 2048);
      const tip = kind === 1 && page === bookmarks[0] ? 17 * Math.exp(-v * 29) : 0;
      const slope = fan
        ? 0.257 + 0.026 * Math.cos(order * 0.26 + v * 4)
        : (0.205 + 0.015 * Math.sin(order * 0.15 + v * 6.5)) * Math.min(1, 0.43 + 0.036 * order);
      // The cheeks of the lower fan meet at a pin. From there their
      // backs turn in opposite directions. Roll the outer corners back
      // into the silhouette instead of extruding them straight through it.
      let fanX = 0,
        fanY = 0,
        returnX = 0,
        returnY = 0;
      if (fan) {
        const half = fans / 2;
        const upper = order < half ? 1 : -1;
        const root = Math.exp(-((t / 0.225) ** 2));
        const turn = Math.min(1, t * 11);
        const rim = Math.min(1, Math.min(order, fans - 1 - order) / 3.3);
        const corner = Math.min(1, Math.max(0, (t - 0.69) / 0.31));
        const pressure = corner * corner * (3 - 2 * corner);
        const tuck = Math.min(1, (Math.max(0, order - half - 3) / 8.8) ** 1.4);
        fanX = 0.84 * root + 0.1 + 0.21 * pressure + 0.2 * tuck * turn;
        fanY =
          upper *
          turn *
          (0.72 + 0.36 * t) *
          (0.53 + 0.47 * rim) *
          (1 - 0.11 * pressure - 0.37 * tuck);
        returnX = 18 + 6 * root;
        returnY = (1 - Math.min(1, (fans - 1 - order) / 4)) * 19;
      }
      // The tilted tips above Audiosweep expose a wider face. Keep
      // enough paper behind the hook to cover the turn under parallax.
      const hook =
        !small && !kind && order >= 16 && order < bookmarks[0]
          ? Math.exp(-(((y - 310) / 91) ** 2) - ((order - 22) / 5) ** 2)
          : 0;
      const lip = Math.min(length * 0.48, small ? 56 : 78);
      // Curve the frontal sheets back into the stack. At the crown
      // their neighbours turn the other way. Long sheets relax again
      // near the spine, so the pages do not all bow in one direction.
      const turn = smooth(17, 22, order);
      const body = Math.min(1, (127 - order) / 7);
      const cheek = 1 + 0.13 * Math.sin(order * 0.18 + v * 5.31) + 0.08 * Math.cos(7.3 * v - order * 0.1);
      const bow = Math.min(15.5, length * 0.27) * cheek;
      const short = Math.max(0, 1 - length / 320);
      const grain = Math.cos(order * 0.183 - 1.04 + v * 3.1);
      const taper = Math.min(1, Math.max(0, (length - 210) / 155));
      const rear = Math.max(0, Math.min(1, (order - 94) / 8)) * Math.max(0, 1 - t * 3);
      const crown = small ? 0 : Math.max(0, Math.min(1, (26 - order) / 7)) * Math.max(0, 1 - 4 * t);
      const row = base + j * stride;
      for (let k = 0; k <= ribs; k++) {
        const n = row + k;
        const u = kind
          ? k / ribs
          : k <= outer
            ? ((k === 0
                ? 0
                : k === 1
                  ? 0.009
                  : k === 2
                    ? 0.081
                    : k === 3
                      ? 0.254
                      : k === 4
                        ? 0.53
                        : 1) *
                lip) /
              length
            : (lip + ((length - lip) * (k - outer)) / (ribs - outer)) / length;
        const d = length * u;
        const rim = k === 0 ? 1 : k === 1 ? 0.45 : 0;
        const arc = Math.sin(u * Math.PI);
        const rake = Math.min(length * 0.56, 152);
        const inward = (1 + 0.98 * reveal + 0.62 * hook) * slope * rake * Math.tanh(d / rake);
        const wave = arc * (4.1 * Math.sin(t * 6.28 + page * 0.3) - x * 0.004);
        // The studio exporter measures every fan fore-edge at x, y - 0.51.
        // Bend the back from that same datum so exporting twice cannot
        // shift the hinge, even when the face reverses direction.
        const round = smooth(0.32, 1, d / Math.min(169, length));
        let sweep;
        if (fan) {
          sweep = (14.7 + 2.7 * Math.sin(13 * v + order * 0.31)) * round * (1 + 0.35 * Math.sin(t * Math.PI));
        } else if (small) {
          const deep = smooth(0, 1, d / Math.min(136, length));
          sweep = deep * (Math.min(length * 0.31, 21.6) * cheek + d * 0.09 + grain * arc * 9);
        } else {
          const easeBack = smooth(0.29, 1, u);
          const flush = 0.115 * d + rear * 16 + bow * (0.28 + 1.88 * short) + grain * arc * 3.8;
          const cup = Math.min(38, flush) * (1 - easeBack * taper) + easeBack * taper * (grain * 13.7 - 6.7);
          sweep = body * round * (turn * cup + (1 - turn) * (0.40 * cup - 46 * easeBack));
        }
        const side = (rim - (fan ? 1 : 0.5)) * 1.02 - inward + wave - sweep;
        const cap =
          (stack === 'stem' ? 0.29 : 1) *
          (1 - 2 * t) *
          Math.min(1, d / 30) *
          3.8 *
          (1 - 4 * t * (1 - t)) ** 5 +
          rear * 8.5 * Math.sin(Math.PI * u) * smooth(0, 0.31, u) * Math.exp(-t * 22);
        // Turn down the shoulder inside each ridge, leaving the measured
        // fore-edge and all the pen and touch contact coordinates intact.
        const fold =
          small || kind ? 0 : (1.52 + 11.7 * shoulder) * (1 - Math.exp(-(((1.7 * d) / 94) ** 2)));
        xyz[n * 3] = kind
          ? x + arc * 3.6 + u * wave
          : fan
            ? x + side * fanX - returnX * u * u
            : x + side + 0.38 * shoulder * Math.tanh(d / 24);
        xyz[n * 3 + 1] = kind
          ? y - tip * u * u + (4 - y) * u * u * 0.054 + arc * (t - 0.5) * 4
          : fan
            ? y - 0.51 - side * fanY + returnY * u * u
            : y + cap - fold - y * 0.06 * u * u -
              crown * Math.max(0, sweep) * 1.25 +
              4.6 * arc * Math.cos(v * 4.2 + page * 0.03);
        xyz[n * 3 + 2] = z - d;
        ids[n] = id;
        uv[n * 2] = u;
        uv[n * 2 + 1] = v;
        plane[n * 4] = hinge;
        plane[n * 4 + 1] = t;
        plane[n * 4 + 2] = kind ? u : d;
        plane[n * 4 + 3] = kind || (fan ? -2 : small ? -1 : 0);
        for (let c = 0; c < 4; c++)
          hull[n * 4 + c] = Math.max(-32767, Math.min(32767, records[a + 4 + c] * 16));
        if (j && k) connect(faces, 6 * ((k - 1) * segments + (j - 1)), n, n - 1, stride);
      }
      if (kind) keys.bind(id - inserts, j, x, y, z, xyz, row);
      if (j && !kind) {
        for (let k = 1; k < closed.length; k++)
          connect(
            folded,
            6 * ((k - 1) * segments + j - 1),
            row + closed[k],
            row + closed[k - 1],
            stride
          );
        if (j % step === 0)
          for (let k = 1; k <= ribs; k++) {
            connect(
              airborne,
              6 * ((k - 1) * (segments / step) + j / step - 1),
              row + k,
              row + k - 1,
              stride * step
            );
          }
      }
    }
    const span = fan ? right - left : top - bottom;
    // Develop the cut edge onto the loose sheet. Some of the profile is
    // bend (it straightens with distance), some is the actual cut. Keep
    // that contour visible in both the breeze and the lifted paper.
    for (let n = base; n < base + stride * (segments + 1); n++) {
      const u = uv[2 * n],
        v = uv[2 * n + 1];
      const across = (depth - xyz[3 * n + 2]) / (depth - back);
      const length = fan ? (xyz[3 * n] - left) / span : (top - xyz[3 * n + 1]) / span;
      const edge = kind ? (turns[id - inserts] > 0 ? 1 - u : u) : u + (small ? 0.145 : 0.218) * (across - u);
      const along = kind ? v : v + 0.24 * (length - v);
      cutUV[2 * n] = Math.round(Math.min(1, Math.max(0, edge)) * 65535);
      cutUV[2 * n + 1] = Math.round(Math.min(1, Math.max(0, along)) * 65535);
    }
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(model.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(new BufferAttribute(faces, 1));
    return {
      id,
      page,
      kind,
      stack,
      order,
      base,
      segments,
      ribs,
      pivot: (left + right) / 2,
      center: (top + bottom) / 2,
      depth,
      span,
      breadth: Math.max(44, span * (fan ? 0.64 : 0.722) + Math.min(14, span * 0.08)),
      folded,
      airborne,
      geometry,
      matrix: new Matrix4(),
    };
  });


  // Keep the individual geometries, including their reverse sides. Combine
  // the submitted triangles for the resting stack in one draw. Only a
  // pulled leaf needs its own mesh and a denser grid around its free end.
  const unbound = sheets.reduce((sum, s) => sum + Math.max(s.folded.length, s.airborne.length), 0);
  const indices = new Uint32Array(unbound);
  const index = new BufferAttribute(indices, 1).setUsage(DynamicDrawUsage);
  model.setIndex(index);
  const target = sheets.find((s) => s.kind === 1 && s.page === cut);
  const frontCount = target?.folded.length ?? 0;
  function detach(sheet?: (typeof sheets)[number]) {
    let n = 0;
    if (target && sheet !== target) {
      indices.set(target.folded);
      n = frontCount;
    }
    for (const s of sheets) {
      if (s === sheet || s === target) continue;
      indices.set(s.folded, n);
      n += s.folded.length;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    model.setDrawRange(0, n);
  }
  detach();
  function dispose() {
    for (const s of sheets) s.geometry.dispose();
    keys.texture.dispose();
    model.dispose();
  }
  return { model, sheets, frontCount, detach, dispose, inserts: keys.texture };
}

function connect(dst: Uint32Array, i: number, b: number, a: number, stride: number) {
  dst[i] = a - stride;
  dst[i + 1] = a;
  dst[i + 2] = b;
  dst[i + 3] = b;
  dst[i + 4] = b - stride;
  dst[i + 5] = a - stride;
}

export type PaperStack = ReturnType<typeof makeLeaves>;
export type PaperSheet = PaperStack['sheets'][number];
