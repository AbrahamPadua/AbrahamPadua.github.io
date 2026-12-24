import { fitCuts } from './seating.ts';
import { makeInserts, turns } from './insert.ts';
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4 } from 'three';

export const width = 1586;
export const height = 992;
export const bookmarks = [27, 57, 86];
export const count = 126;

const clamp16 = (x: number) => Math.max(-32767, Math.min(32767, Math.round(x)));

// A sheet is a complete section through the brain. Its outline is stored as
// four cuts: the near side, the crown, the base and the far side. These are
// the stations from one side to the other, close together at both cuts and
// at the cleft between the hemispheres. scripts/solid_brain.py uses the same.
const half = [0, 0.0008, 0.007, 0.022, 0.05, 0.095, 0.155, 0.23, 0.32, 0.42, 0.465, 0.488];
export const across = [...half, 0.5, ...half.map((u) => 1 - u).reverse()];
const last = across.length - 1;
const mirror = (list: number[]) => [...list, 12, ...list.map((k) => last - k).reverse()];
const full = across.map((_, k) => k);
// Which stations each device draws, then those kept in the bound stack.
const layouts = {
  main: [
    [full, mirror([0, 3, 5, 8, 9, 11])],
    [mirror([0, 1, 3, 4, 5, 7, 9, 11]), mirror([0, 3, 5, 9])],
  ],
  small: [
    [full, mirror([0, 3, 5, 8, 9])],
    [mirror([0, 1, 3, 5, 7, 10]), mirror([0, 3, 5])],
  ],
};
// Every sheet is folded a little along the midline. The fold deepens behind
// the forehead and in the narrow stem. The faces overlap, so no light passes between them.
export const midline = -85;
const lean = (z: number, slope: number, pleat: number) => {
  const r = Math.hypot(z - midline, 20);
  return slope * r + pleat * (1 - Math.exp(-r / 70));
};
const crease = (order: number) => 36 * smooth(6, 24, order) * smooth(count, count - 24, order);
const vee = (order: number) =>
  (0.2 + 0.13 * smooth(38, 20, order)) * (0.08 + 0.92 * smooth(-2, 20, order));
// The rim of a page turns forward out of the stack over this depth.
// It fades towards the poles, where the pages change size quickly.
const skin = 70;
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
const turn = (order: number) =>
  0.24 * skin * smooth(2, 30, order) * smooth(count, count - 14, order);
const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;

export function makeLeaves(table: ArrayBuffer, compact: boolean, cut?: number, fitted = true) {
  const records = new Int16Array(table);
  const [version, rows, stems, fans] = records;
  const inserts = count + stems + fans;
  const end = 4 + 8 * (rows + 1) * (inserts + bookmarks.length);
  // Seven numbers for each point of the crown, the base and the far side.
  const points = 2 * across.length + rows + 1;
  const profileEnd = end + 7 * points * inserts;
  if (version === 4 ? records.length !== profileEnd : version !== 5 || records.length <= profileEnd + 4) {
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
    stations: number[];
    closed: number[];
  }[] = [];
  let total = 0;
  function plan(id: number, kind = 0) {
    const chapter = id - inserts;
    const fan = !kind && id >= count + stems;
    const stack = id < count || kind ? 'main' : fan ? 'fan' : 'stem';
    const order = id - (fan ? count + stems : stack === 'stem' ? count : 0);
    const segments = kind || stack === 'main' ? (compact ? 64 : 128) : compact ? 32 : 64;
    const [stations, bound] = layouts[stack === 'main' ? 'main' : 'small'][+compact];
    const ribs = kind ? (compact ? 48 : 72) : stations.length - 1;
    const closed = bound.map((k) => stations.indexOf(k));
    const start = 4 + id * (rows + 1) * 8;
    const page = kind
      ? bookmarks[chapter]
      : id < count
        ? id
        : Math.round((records[start] / 16 - 163) / 10);
    defs.push({ start, page, kind, stack, order, segments, ribs, base: total, stations, closed });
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

  // One point of an outline: position, the normal of the folded surface
  // there and the fraction of open sky.
  function point(out: Float64Array, a: number, near: boolean) {
    const skip = near ? 1 : 0;
    out[0] = records[a] / 16 - width / 2;
    out[1] = height / 2 - records[a + 1] / 16;
    out[2] = records[a + 2] / 16;
    for (let c = 3; c < 7; c++) out[c] = records[a + c + skip];
  }
  const line = (n: number) => Array.from({ length: n }, () => new Float64Array(7));
  const [near, far] = [line(1)[0], line(1)[0]];
  const crown = line(across.length),
    foot = line(across.length);
  const sky = new Float64Array(4),
    crownX = new Float64Array(across.length),
    footX = new Float64Array(across.length);

  const sheets = defs.map((def, id) => {
    // Fit the closed sections before the orange paper reads either wall.
    if (id === inserts && version === 5 && fitted)
      fitCuts(table, profileEnd * 2, compact, defs, xyz, uv);
    const { start, page, kind, stack, order, segments, ribs, base, stations, closed } = def;
    const fan = stack === 'fan',
      small = stack !== 'main';
    const faces = new Uint32Array(6 * segments * ribs);
    const stride = ribs + 1;
    const folded = kind ? faces : new Uint32Array(segments * (closed.length - 1) * 6);
    const step = kind ? 1 : small ? 2 : compact ? 2 : 4;
    const airborne = kind ? faces : new Uint32Array((segments / step) * ribs * 6);
    let left = Infinity,
      right = -Infinity,
      top = -Infinity,
      bottom = Infinity,
      depth = -Infinity,
      back = Infinity;
    const slope = small ? 0.62 : vee(order + 0.5);
    const pleat = small ? 0 : crease(order + 0.5);
    const extra = end + id * points * 7;
    const spine = new Float64Array(segments + 1);
    // Position along the stack without the fold.
    const upright = (p: Float64Array) => p[0] - lean(p[2], slope, pleat);
    if (!kind) {
      for (let k = 0; k <= last; k++) {
        point(crown[k], extra + 7 * k, false);
        point(foot[k], extra + 7 * (across.length + k), false);
        crownX[k] = upright(crown[k]);
        footX[k] = upright(foot[k]);
      }
      // The flat of the page lies between its two cuts. Average out the
      // flutter of the edges so neighbouring pages stay parallel inside.
      if (!fan) {
        const raw = Array.from({ length: segments + 1 }, (_, j) => {
          const r = (rows * j) / segments;
          point(near, start + 8 * r, true);
          point(far, extra + 7 * (2 * across.length + r), false);
          return (upright(near) + upright(far)) / 2 - (small ? 0 : 0.72 * turn(order + 0.5));
        });
        const falloff = raw.map((_, i) => Math.exp(-0.5 * ((12.5 * i) / segments) ** 2));
        for (let j = 0; j <= segments; j++) {
          let sum = 0,
            weight = 0;
          for (let i = 0; i <= segments; i++) {
            const w = falloff[Math.abs(i - j)];
            sum += w * raw[i];
            weight += w;
          }
          spine[j] = sum / weight;
        }
      }
    }
    // Read the flat of the page by height. Inside the cleft the rows sag.
    const head = height / 2 - records[start + 1] / 16;
    const tall = head - height / 2 + records[start + 8 * rows + 1] / 16;
    const flat = (py: number) => {
      const t = Math.min(1, Math.max(0, (head - py) / tall));
      const row = Math.min(segments - 1e-6, (segments * Math.acos(1 - 2 * t)) / Math.PI);
      const i = Math.floor(row);
      return mix(spine[i], spine[i + 1], row - i);
    };
    for (let j = 0; j <= segments; j++) {
      const v = j / segments;
      const a = start + 8 * rows * v;
      const x = records[a] / 16 - width / 2,
        y = height / 2 - records[a + 1] / 16;
      const z = records[a + 2] / 16,
        length = records[a + 3] / 16;
      const t = kind ? v : 0.5 - 0.5 * Math.cos(Math.PI * v);
      const hinge = small ? Math.min(125, Math.max(0, Math.round((x + 630) / 10))) : page;
      const row = base + j * stride;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.max(top, y);
      bottom = Math.min(bottom, y);
      if (kind) {
        depth = Math.max(depth, z);
        back = Math.min(back, z - length);
        const tip = page === bookmarks[0] ? 17 * Math.exp(-v * 29) : 0;
        for (let k = 0; k <= ribs; k++) {
          const u = k / ribs;
          const n = row + k;
          const arc = Math.sin(u * Math.PI);
          const wave = arc * (4.1 * Math.sin(t * 6.28 + page * 0.3) - x * 0.004);
          xyz[n * 3] = x + arc * 3.6 + u * wave;
          xyz[n * 3 + 1] = y - tip * u * u + (4 - y) * u * u * 0.054 + arc * (t - 0.5) * 4;
          xyz[n * 3 + 2] = z - length * u;
          uv[n * 2] = plane[n * 4 + 2] = u;
          for (let c = 0; c < 4; c++) hull[n * 4 + c] = clamp16(records[a + 4 + c] * 16);
        }
        keys.bind(id - inserts, j, x, y, z, xyz, row);
      } else {
        point(near, a, true);
        point(far, extra + 7 * (2 * across.length + rows * v), false);
        // The crest and the base only pull on the rows close to them. A row
        // that tilts further in would cross the notch of a groove. A deep
        // cleft has to spread its dip, or the rows would close it again.
        const ease = (t: number, pull: number, dips: boolean) =>
          t ** (small ? 1 : dips ? Math.min(7, Math.max(1, (0.8 * tall) / (Math.abs(pull) + 1))) : 7);
        const nearX = upright(near),
          farX = upright(far);
        for (let k = 0; k <= ribs; k++) {
          const at = stations[k];
          const u = across[at];
          const n = row + k;
          const cap = crown[at],
            low = foot[at];
          // Fill the page between its four cuts. Each corner is shared.
          const fill = (c: number) => {
            const rise = cap[c] - mix(crown[0][c], crown[last][c], u);
            const drop = low[c] - mix(foot[0][c], foot[last][c], u);
            return mix(near[c], far[c], u) + rise * ease(1 - t, rise, rise < 0) + drop * ease(t, drop, drop > 0);
          };
          const edge = !k ? near : k === ribs ? far : !j ? cap : j === segments ? low : undefined;
          const py = edge ? edge[1] : fill(1);
          // The stations are evenly placed between the two sides at any height.
          const pz = mix(near[2], far[2], u);
          let px = edge ? edge[0] : fan ? fill(0) : 0;
          // Distance to the nearest cut drives the shadow between sheets.
          let d = 0;
          if (edge) {
            for (let c = 0; c < 4; c++) hull[n * 4 + c] = clamp16(16 * edge[3 + c]);
          } else {
            let sum = 0,
              bend = 0;
            d = Infinity;
            sky.fill(0);
            for (let e = 0; e < 4; e++) {
              const from = e === 0 ? near : e === 1 ? far : e === 2 ? cap : low;
              const dy = py - from[1],
                dz = pz - from[2];
              const gap = Math.sqrt(dy * dy + dz * dz);
              if (gap < d) d = gap;
              const w = 1 / ((gap + 0.05) * (gap + 0.05));
              sum += w;
              bend += w * (e === 0 ? nearX : e === 1 ? farX : e === 2 ? crownX[at] : footX[at]);
              for (let c = 0; c < 4; c++) sky[c] += w * from[3 + c];
            }
            if (!fan)
              px = lean(pz, slope, pleat) + mix(flat(py), bend / sum, Math.exp(-d / skin));
            for (let c = 0; c < 4; c++) hull[n * 4 + c] = clamp16((16 * sky[c]) / sum);
          }
          xyz[n * 3] = px;
          xyz[n * 3 + 1] = py;
          xyz[n * 3 + 2] = pz;
          uv[n * 2] = u;
          plane[n * 4 + 2] = d;
        }
      }
      for (let k = 0; k <= ribs; k++) {
        const n = row + k;
        ids[n] = id;
        uv[n * 2 + 1] = v;
        plane[n * 4] = hinge;
        plane[n * 4 + 1] = t;
        plane[n * 4 + 3] = kind || (fan ? -2 : small ? -1 : 0);
        if (j && k) connect(faces, 6 * ((k - 1) * segments + (j - 1)), n, n - 1, stride);
        if (kind) continue;
        depth = Math.max(depth, xyz[n * 3 + 2]);
        back = Math.min(back, xyz[n * 3 + 2]);
      }
      if (j && !kind) {
        for (let k = 1; k < closed.length; k++)
          connect(folded, 6 * ((k - 1) * segments + j - 1), row + closed[k], row + closed[k - 1], stride);
        if (j % step === 0)
          for (let k = 1; k <= ribs; k++)
            connect(airborne, 6 * ((k - 1) * (segments / step) + j / step - 1), row + k, row + k - 1, stride * step);
      }
    }
    const span = fan ? right - left : top - bottom;
    // Develop the cut edge onto the loose sheet. Some of the profile is
    // bend (it straightens with distance), some is the actual cut. Keep
    // that contour visible in both the breeze and the lifted paper.
    for (let n = base; n < base + stride * (segments + 1); n++) {
      const u = uv[2 * n],
        v = uv[2 * n + 1];
      const place = (depth - xyz[3 * n + 2]) / (depth - back);
      const length = fan ? (xyz[3 * n] - left) / span : (top - xyz[3 * n + 1]) / span;
      const edge = kind ? (turns[id - inserts] > 0 ? 1 - u : u) : u + (small ? 0.145 : 0.36) * (place - u);
      const along = kind ? v : v + (small ? 0.24 : 0.36) * (length - v);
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
      closed,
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
