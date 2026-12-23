import { DataTexture, FloatType, RGBAFormat } from 'three';
import { fitSlot, type Bank } from './slot.ts';

const mix = (a: number, b: number, u: number) => a + (b - a) * u;
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Seven stations along a single pull. The page first climbs in its slot
// until it is over the folds around it, then turns out a plain strip. The
// next four carry the print out past the neighbouring cut. Grids are packed horizontally in uInserts, one row per height.
export const stations = 7;
export const resting = 2;

// Audiosweep turns over the left bank, the other two over the right.
// Keep the first column at the fore-edge for the Blender contour.
// Only the reading coordinate reverses, on the two right-hand pulls.
export const turns = [-1, 1, 1];

function relax(list: number[], passes: number) {
  for (let pass = 0; pass < passes; pass++) {
    const before = list.slice();
    for (let j = 1; j < list.length - 1; j++) list[j] = (before[j - 1] + 2 * before[j] + before[j + 1]) / 4;
  }
  return list;
}

// The paper that takes the sheet from its own cut up past the crests
// around it. It stays in the slot, so it is only ever seen edge on.
const climb = 16;
// Clearance over the highest crest under a turned face.
const air = 9;
// The orange edge stands this far in front of its two neighbours, and the
// buried side ends here, short of the narrow fold at the midline.
const proud = 3;
const rear = -10;

const poses = Array.from({ length: stations }, (_, i) => {
  const corner = Math.max(0, Math.min(1, i - 1));
  const f = Math.max(0, (i - resting) / (stations - resting - 1));
  const wind = Math.sin(f * Math.PI);
  return {
    corner,
    f,
    // The first strip is plain orange. The ink begins further in.
    reach: 0.09 * corner + 0.345 * f,
    from: mix(0.303, 0.302, f),
    to: mix(0.908, 0.791, f),
    hinge: mix(34, 66, f),
    turn: 1.385 - 0.078 * f - 0.155 * wind,
    curl: 0.21 + 0.25 * f,
    twist: -0.055 * corner + 0.244 * f,
    up: 10 * corner + 10 * f + 1.8 * wind,
  };
});

// Sample the same material grid in Blender, the resting volume, the
// pick pass and the article. Only the three inserts need extra poses.
export function makeInserts(ribs: number, segments: number, marks: number[], leafRibs: number) {
  const rows = segments + 1;
  const columns = ribs + 2;
  const stride = columns * stations;
  const data = new Float32Array(marks.length * rows * stride * 4);
  const texture = new DataTexture(data, stride, marks.length * rows, RGBAFormat, FloatType);
  texture.needsUpdate = true;

  // An insert is one more section of the brain. It takes the gap between
  // two finished white sheets and shares their outline from the crown to
  // the base. `heights` runs down the sheet when it is open.
  function seat(chapter: number, base: number, grid: Float32Array, banks: Bank[], heights: number[]) {
    const mark = marks[chapter];
    const side = turns[chapter];
    const first = chapter === 0;
    const width = (first ? 184 : chapter === 2 ? 222 : 208) / 0.4;
    const slot = fitSlot(grid, banks, mark, side);

    // Read the fore-edge of a white neighbour at one height.
    const rim = (page: number, j: number, c: number) => grid[3 * (page * rows + j) * (leafRibs + 1) + c];
    const pair = [mark - 1, mark];
    const head = Math.min(...pair.map((p) => rim(p, 0, 1)));
    const foot = Math.max(...pair.map((p) => rim(p, segments, 1))) + 16;
    function front(y: number) {
      let z = 0,
        row = 0;
      for (const page of pair) {
        let j = 0;
        while (j < segments - 1 && rim(page, j + 1, 1) > y) j++;
        const drop = rim(page, j, 1) - rim(page, j + 1, 1);
        const f = drop > 0 ? Math.min(1, Math.max(0, (rim(page, j, 1) - y) / drop)) : 0;
        z += mix(rim(page, j, 2), rim(page, j + 1, 2), f) / pair.length;
        row += (j + f) / pair.length;
      }
      return { z: z + proud, t: 0.5 - 0.5 * Math.cos((Math.PI * row) / segments) };
    }
    // Closed, both ends are flush with the outline of the brain.
    const flat = heights.map((y, j) => {
      const t = j / segments;
      return y + (head - heights[0]) * (1 - smooth(0, 0.25, t)) + (foot - heights[segments]) * smooth(0.75, 1, t);
    });
    const bounds = flat.map(front);
    // Round off the notches in the white cuts. The narrow end stays inside the base.
    const cuts = relax(
      bounds.map(({ z }) => z),
      6 * (segments / 128) ** 2
    ).map((z, j) => Math.max(rear + 8, z - 34 * smooth(0.84, 0.95, j / segments)));

    // Out of the slot the paper relaxes. It leaves the folds behind for the
    // straight line that runs closest to them, over the highest crests.
    const crest = relax(
      heights.map((y) => slot.roof(y, true) + air),
      50
    );
    const path = relax(
      heights.map((y) => slot.xAt(y, slot.roof(y, true) + air)),
      200 * (segments / 128) ** 2
    );
    const upper = path.slice(0, Math.round(0.66 * segments));
    const middle = (upper.length - 1) / 2;
    const mean = upper.reduce((a, b) => a + b) / upper.length;
    const slope =
      upper.reduce((a, x, j) => a + (j - middle) * (x - mean), 0) /
      upper.reduce((a, _, j) => a + (j - middle) ** 2, 0);

    for (let j = 0; j < rows; j++) {
      const t = j / segments;
      const open = heights[j];
      const axis = mean + slope * (j - middle);
      const edge = 1 - smooth(0.33, 0.66, t);
      const flush = flat[j];
      const cut = cuts[j];
      for (const [station, pose] of poses.entries()) {
        const { corner, f } = pose;
        const index = 4 * ((chapter * rows + j) * stride + station * columns);
        const taper = 1 - smooth(pose.from, pose.to, t);
        const length =
          width * (pose.reach + (first ? 0.033 * f : 0)) * taper +
          climb * Math.min(1, station) * smooth(0, 0.2, taper);
        // A pull to the right brings the pages behind it up as well.
        const lift = side > 0 ? 28 * (station / (stations - 1)) : 0;
        const roof = Math.max(cut, slot.roof(mix(flush, open, corner * taper), true) + air + lift);
        const dx = Math.cos(pose.twist);
        const dy = Math.sin(pose.twist);
        const enter = 0.25 * side;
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
          const out = length - u * width;
          const inside = Math.max(0, (u * width - length) / (width - length));
          const free = Math.max(0, out - climb);
          if (free > distance) {
            const ds = (free - distance) / 2;
            for (let q = 0; q < 2; q++) {
              const s = distance + (q + 0.5) * ds;
              const tip = 1 - smooth(0, 0.22, (length - climb - s) / width);
              const angle = mix(enter, pose.turn - pose.curl * tip, smooth(0, pose.hinge, s));
              run += Math.sin(angle) * ds;
              rise += Math.cos(angle) * ds;
            }
            distance = free;
          }
          // Climb between the two banks first. Turn only above the crests.
          const clear = smooth(0, climb, out);
          const height = mix(flush, open, corner * taper * clear);
          const z = mix(cut, roof, clear) - (cut - rear) * inside;
          const release = smooth(0, mix(16, 44, f), free);
          const bound = slot.xAt(height, z);
          let centre = mix(path[j], axis, mix(0.46, 0.955, f) * edge);
          // A plain strip must not lean back over the bank it left.
          if (side * (bound - centre) > 0) centre = mix(bound, centre, f);
          data[i] = mix(bound, centre, release) + side * run * dx;
          data[i + 1] = height + pose.up * smooth(0, pose.hinge, free) - run * dy;
          data[i + 2] = mix(z, Math.max(z, crest[j]), release) + rise;
          // How firmly the neighbours carry this point when they part.
          data[i + 3] = 1 - smooth(0.012, 0.51, ((cut - rear) * inside) / (2 * (bounds[j].z + 85)));
          if (out >= 0 || !k) {
            left = Math.min(left, data[i]);
            right = Math.max(right, data[i]);
          }
        }
        // The final texel gives the projected width and depth of the turned
        // face for its shadow, and the rib that lies at the mouth of the slot.
        const border = index + 4 * (ribs + 1);
        data[border] = left;
        data[border + 1] = right;
        data[border + 2] = data[index + 2];
        data[border + 3] = ribs * Math.max(0, (length - climb) / width);
        if (!station)
          for (let k = 0; k <= ribs; k++)
            for (let c = 0; c < 3; c++) grid[3 * (base + j * (ribs + 1) + k) + c] = data[index + 4 * k + c];
      }
    }
    // Where the neighbours measure each row, so all three part together.
    return bounds.map(({ t }) => t);
  }
  return { texture, seat };
}
