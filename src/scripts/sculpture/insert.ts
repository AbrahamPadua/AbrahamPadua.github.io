import { DataTexture, FloatType, RGBAFormat } from 'three';

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Seven stations along a single pull. The first two intervals expose
// the corner. The next four carry the print out past the neighbouring
// cut. Grids are packed horizontally in uInserts, one row per height.
export const stations = 7;
export const resting = 2;

// Audiosweep turns over the left bank, the other two over the right.
// Keep the first column at the fore-edge for the Blender contour.
// Only the reading coordinate reverses, on the two right-hand pulls.
export const turns = [-1, 1, 1];

const poses = Array.from({ length: stations }, (_, i) => {
  const corner = Math.min(1, i / resting);
  const f = Math.max(0, (i - resting) / (stations - resting - 1));
  const wind = Math.sin(f * Math.PI);
  return {
    corner,
    f,
    reach: 0.122 * corner + 0.317 * f,
    from: mix(0.303, 0.302, f),
    to: mix(0.908, 0.791, f),
    hinge: mix(34, 66, f),
    turn: 1.385 - 0.078 * f - 0.155 * wind,
    curl: 0.21 + 0.25 * f,
    twist: -0.055 * corner + 0.244 * f,
    lean: 5.6 * corner + 9.4 * f,
    up: 10 * corner + 10 * f + 1.8 * wind,
    lip: 24 * corner + 29 * f + 12 * wind,
  };
});

// Sample the same material grid in Blender, the resting volume, the
// pick pass and the article. Only the three inserts need extra poses.
export function makeInserts(
  ribs: number,
  segments: number,
  records: Int16Array,
  marks: number[],
  leafRibs: number
) {
  const rows = segments + 1;
  const samples = records[1] + 1;
  const columns = ribs + 2;
  const stride = columns * stations;
  const data = new Float32Array(marks.length * rows * stride * 4);
  const texture = new DataTexture(data, stride, marks.length * rows, RGBAFormat, FloatType);
  texture.needsUpdate = true;

  // Read a finished white leaf at one row and height. The leaves on both
  // sides of an insert are already in the grid when the insert is bound.
  function wall(grid: Float32Array, page: number, j: number, z: number) {
    let n = 3 * (page * rows + j) * (leafRibs + 1);
    for (let k = 0; k < leafRibs; k++, n += 3) {
      if (z < grid[n + 5]) continue;
      const drop = grid[n + 2] - grid[n + 5];
      return mix(grid[n + 3], grid[n], drop > 0 ? Math.min(1, (z - grid[n + 5]) / drop) : 1);
    }
    return grid[n];
  }

  // The middle of the real gap between those two leaves.
  function slot(grid: Float32Array, chapter: number, row: number, z: number) {
    const j = Math.min(segments - 1, Math.floor(row));
    const at = (i: number) =>
      (wall(grid, marks[chapter] - 1, i, z) + wall(grid, marks[chapter], i, z)) / 2;
    return mix(at(j), at(j + 1), row - j);
  }

  function bind(
    chapter: number,
    j: number,
    x: number,
    y: number,
    z: number,
    grid: Float32Array,
    row: number
  ) {
    const side = turns[chapter];
    const t = j / segments;
    const first = chapter === 0;
    const cat = chapter === 2;

    // Measure the highest tips near this height on both sides of the
    // crease. A groove can overhang the contact by several paper cuts.
    let gutter = 0;
    const start = 4 + (marks[chapter] - 2) * samples * 8;
    for (let a = start; a < start + 4 * samples * 8; a += 8) {
      const dy = 496 - records[a + 1] / 16 - y;
      gutter = Math.max(gutter, records[a + 2] / 16 - 0.022 * dy * dy);
    }
    // The right bank climbs towards the crown. Measure every tip under
    // the turned face, following the free side as it hangs lower.
    let bank = 0;
    if (side > 0) {
      for (let n = 2; n < 25; n++) {
        const page = 4 + (marks[chapter] + n) * samples * 8;
        for (let a = page; a < page + samples * 8; a += 8) {
          const tip = 496 - records[a + 1] / 16;
          const miss = Math.max(0, tip - y - 20, y - 1.9 * n - tip);
          bank = Math.max(bank, records[a + 2] / 16 - 0.022 * miss * miss);
        }
      }
    }

    const axis = first ? -322 - t * 126 : cat ? 255 - 19 * t : -60 + 15 * t;
    const width = (first ? 184 : cat ? 222 : 208) / 0.4;
    const edge = 1 - smooth(0.33, 0.66, t);
    const hull = Math.max(291 + 77 * Math.sin(Math.PI * t), bank);
    const level = Math.max(z, gutter + 6);

    // leaves.vert tucks the buried ends up to 96 units into the stack.
    // Read the gap at the row where the sheet is actually drawn.
    const tuck = 1 - 2 * t;
    // The white cuts use cosine-spaced samples. Locate the insert at
    // its actual height instead of indexing them with its linear UV.
    const wallStart = 3 * ((marks[chapter] - 1) * rows) * (leafRibs + 1);
    const cap = grid[wallStart + 1], foot = grid[wallStart + 3 * segments * (leafRibs + 1) + 1];
    const atHeight = (h: number) => segments * Math.acos(Math.max(-1, Math.min(1,
      1 - 2 * (cap - h) / (cap - foot)))) / Math.PI;
    const shut = atHeight(y - 96 * tuck);
    const ajar = atHeight(y - 96 * (tuck > 0 ? tuck ** 5 : tuck));
    let reserve = Math.min(106, (z + 19) * 0.54);
    if (side > 0) {
      // Keep the closed edge well behind the leaf that conceals it.
      const front = (r: number) =>
        grid[3 * ((marks[chapter] - 1) * rows + Math.round(r)) * (leafRibs + 1) + 2];
      reserve = Math.min(z * 1.25 + 25, Math.max(reserve, z - Math.min(front(shut), front(ajar)) + 60));
    }
    const back = 22 + 49 * Math.exp(-(((t - 0.095) / 0.16) ** 2));
    const settled = new Float32Array(ribs + 1);
    for (let k = 0; k <= ribs; k++) {
      const node = 3 * (row + k);
      grid[node + 2] -= reserve * (1 - k / ribs);
      if (side < 0) {
        grid[node] -= Math.sin((k / ribs) * Math.PI) * back;
        settled[k] = grid[node];
      } else {
        grid[node] = slot(grid, chapter, shut, grid[node + 2]);
        settled[k] = mix(slot(grid, chapter, ajar, grid[node + 2]), grid[node], smooth(0.4, 0.92, k / ribs));
      }
    }

    for (const [station, pose] of poses.entries()) {
      const { corner, f } = pose;
      const index = 4 * ((chapter * rows + j) * stride + station * columns);
      const head = 1 - smooth(pose.from, pose.to, t);
      const length = width * (pose.reach + (first ? 0.033 * f : 0)) * head - reserve * (1 - head);
      const centre = mix(x, axis, mix(0.46, 0.955, f) * edge);
      const pressure = (1 - smooth(0.446, 0.584, t)) * Math.min(1, corner * 2);
      const dx = Math.cos(pose.twist);
      const dy = Math.sin(pose.twist);
      // The white leaves already slope to the right as they come forward.
      // A right turn continues that slope, a left turn has to reverse it.
      const enter = side < 0 ? 0.17 : 0.3;
      const tilt = pose.lean * (side < 0 ? 1 : corner) * (1 - smooth(0.23, 0.85, t));
      let run = 0,
        rise = 0,
        distance = 0;
      let left = Infinity,
        right = -Infinity;
      // Integrate the turn along the material from the slot outwards.
      // Each rib only adds its own arc. The same inked points roll
      // out from behind the paper at every station, including halfway.
      for (let k = ribs; k >= 0; k--) {
        const u = k / ribs;
        const i = index + 4 * k;
        const node = 3 * (row + k);
        const beyond = length - u * width;
        const out = Math.max(0, beyond);
        const depth = Math.max(0, -beyond);
        if (out > distance) {
          const ds = (out - distance) / 2;
          for (let q = 0; q < 2; q++) {
            const s = distance + (q + 0.5) * ds;
            const tip = 1 - smooth(0, 0.22, (length - s) / width);
            const angle = mix(enter, pose.turn - pose.curl * tip, smooth(0, pose.hinge, s));
            run += Math.sin(angle) * ds;
            rise += Math.cos(angle) * ds;
          }
          distance = out;
        }
        const clear = smooth(0, pose.hinge, out);
        const lean = tilt * (1 - smooth(0, side < 0 ? 90 : 220, depth));
        const seat = (1 - smooth(0.025, 0.3, depth / width)) * pressure;
        const release = smooth(0, pose.hinge * (1.34 + 0.43 * f), out);
        const point = Math.exp(-((t / 0.049) ** 2) - (u / 0.056) ** 2);
        const top = (1 - smooth(0, 0.08, t)) * (1 - f);
        const py =
          y + pose.up * clear - run * dy + top * (18 - 124 * u) * Math.exp(-u * 12) - 11 * point;
        const base =
          level - smooth(0.344, 0.56, t) * (first ? 54 : 30) - (first ? 3 + f * 7 : -24) * (1 - 0.5 * smooth(0.38, 0.66, t));
        const pz =
          base +
          rise -
          depth * (1 + 0.75 * smooth(0.25, 0.426, t)) +
          clear * (hull + pose.lip - base) +
          11 * point;
        const root =
          side < 0
            ? x -
              39 * Math.tanh(depth / 156) -
              29 * (1 - smooth(0.25, 0.398, t)) * Math.tanh(depth / 42)
            : mix(slot(grid, chapter, atHeight(py), pz), x, release);
        const px =
          root +
          side * (lean * (1 + 0.84 * (1 - release) * edge) + run * dx) +
          (centre - x) * release -
          side * (4 - f * 8) * point;
        data[i] = mix(station ? settled[k] : grid[node], px, seat);
        data[i + 1] = mix(grid[node + 1], py, seat);
        data[i + 2] = mix(grid[node + 2], pz, seat);
        data[i + 3] = seat;
        if (beyond >= 0 || !k) {
          left = Math.min(left, data[i]);
          right = Math.max(right, data[i]);
        }
      }
      // The final texel gives the projected width and height of the
      // turned face for local pressure, penumbra and contact detection.
      const border = index + 4 * (ribs + 1);
      const free = index;
      data[border] = side < 0 ? data[free] : left;
      data[border + 1] = right;
      data[border + 2] = data[free + 2];
      data[border + 3] = data[free + 1];
    }
  }
  return { texture, bind };
}
