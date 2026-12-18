import { BufferGeometry, Float32BufferAttribute } from 'three';

// World units correspond to the original plate in an orthographic projection.
// Each section is one curved sheet, from the cut fore-edge to the far side.
// The indices of the three bookmarks are editorial, not cortical coordinates.
export const width = 1586;
export const height = 992;
export const bookmarks = [27, 57, 86];
export const count = 126;
const columns = 318;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const profile = [48, 46, 55, 26, 18, -5, -16, -13, -26, -37, -47, -43, -39, -30, -33, -28, -16, -9, -5, -3, -2];

function bend(x: number, t: number) {
  const f = t * 20;
  const left = Math.min(19, Math.floor(f));
  const u = f - left;
  const a = profile[Math.max(0, left - 1)], b = profile[left];
  const c = profile[left + 1], d = profile[Math.min(20, left + 2)];
  const lobe = b + .5 * u * (c-a + u * (2*a-5*b+4*c-d + u*(3*(b-c)+d-a)));
  const outer = clamp((x - 170) / 140, 0, 1) * clamp((1410 - x) / 150, 0, 1);
  const waves = 8 * Math.sin(x / 48 + 12 * t) + 4 * Math.sin(t * 20 - x / 63);
  const front = Math.exp(-Math.pow((433 - x) / 124, 2));
  const rear = Math.exp(-Math.pow((1023 - x) / 159, 2));
  return outer * (front * lobe + (1 - front) * waves + rear * (32 - t * 44));
}

// Bind the measured edge to the book before it moves. The real leaf can
// then travel with a chapter while flexing independently of its neighbors.
export function makeBinding(table: ArrayBuffer) {
  const bounds = new Uint16Array(table, 0, columns * 2);
  const relief = new Uint8Array(table, 4 * columns);
  if (relief.length !== 124 * columns) throw Error('Invalid paper profiles');
  function point(x: number, row: number, y0?: number) {
    const cx = clamp(x / 5, 36, 280);
    const c = Math.floor(cx);
    const top = lerp(bounds[c * 2], bounds[(c + 1) * 2], cx - c);
    const bottom = lerp(bounds[c * 2 + 1], bounds[(c + 1) * 2 + 1], cx - c);
    const t = y0 === undefined ? row : clamp((y0-top)/Math.max(1,bottom-top),0,1);
    const y = y0 ?? lerp(top, bottom, t);
    const cy = clamp(y / 8, 0, 122.99);
    const line = Math.floor(cy);
    const sample = (row: number) => lerp(relief[row * columns + c], relief[row * columns + c + 1], cx - c);
    const crease = lerp(sample(line), sample(line + 1), cy - line) / 255;
    const section = Math.sqrt(clamp(1 - Math.pow((x - 788) / 635, 2), 0, 1));
    const round = Math.pow(Math.sin(t * Math.PI), .54);
    const z = (85 + 228 * section + 105 * (crease - .55)) * round + crease * 13;
    return { x, y, z, t };
  }
  return {
    edge(i: number, t: number) {
      const base = 163 + i * 10;
      return point(base + bend(base,t),t);
    },
    trace(x: number, y: number) {
      const { t,z } = point(x,0,y);
      let base = x;
      for (let k=0;k<5;k++) base=x-bend(base,t);
      return { t, z, index: clamp((base-163)/10,0,count-.001) };
    },
  };
}

// All views share 3D sheets with disjoint indices, including their backs.
// The resting camera submits only the surfaces it can actually see.
export function makeLeaves(table: ArrayBuffer, compact: boolean, cut?: number) {
  const { edge } = makeBinding(table);
  const segments = compact ? 56 : 96;
  const position: number[] = [], uv: number[] = [], page: number[] = [], triangles: number[] = [];
  const part: number[] = [], front: number[] = [], hidden: number[] = [];
  const pieces: { page: number; kind: number; pivot: number }[] = [];
  const rims = Array.from({ length: count + 1 }, (_, i) =>
    Array.from({ length: segments + 1 }, (_, j) => edge(i, j / segments)));
  function sheet(i: number, kind = 0) {
    const divider = kind > 0;
    const base = position.length / 3;
    const id = pieces.length;
    pieces.push({ page: i, kind, pivot: rims[i][segments/2].x - width/2 });
    // Reserve long blank faces for the sections that separate on scroll.
    const exposed = cut === undefined ? (i+1)%18===0 : i===cut || i+1===cut;
    const cuts = exposed ? [-1,-.5,0,.115,.23,.42,.68,1] : [-1,-.5,0,1];
    const ribs = !divider ? cuts.length-1 : kind > 1 ? 10 :
      i===cut ? (compact ? 64 : 96) : (compact ? 20 : 44);
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const rim = rims[i][j];
      for (let k = 0; k <= ribs; k++) {
        // Duplicate the boundary so the fore-edge and the unprinted side
        // remain distinct even at partially covered MSAA samples.
        const d = divider ? k / ribs : cuts[k];
        const p = (k === 0 || divider) ? rim : rims[i + 1][j];
        const s = divider ? 0 : Math.max(0, d);
        const arc = Math.sin(Math.PI * s);
        // Most of each sheet is hidden in the closed book. Give its long
        // faces a convex crown and taper them towards the back of the brain.
        const sway = s * (4.1 * Math.sin(t * 6.28 + i * .3) + (780 - p.x) * .004);
        const x = p.x + arc * 3.6 + sway;
        const y = p.y + (492 - p.y) * s * s * .054 + arc * (.5 - t) * 4;
        const z = p.z * (1 - 1.95 * s) - 38 * s;
        position.push(x - width / 2, height / 2 - y, z);
        uv.push(p.x / width, 1 - p.y / height);
        page.push(i, t, d, kind);
        part.push(id);
        if (k && j) {
          const here = base + j * (ribs + 1) + k;
          const prev = here - ribs - 1;
          // Keep hidden reverse faces in the model for individual motion,
          // but submit just those exposed by the open cut or scroll.
          const indices = i===cut && kind===1 ? front :
            !divider && !exposed && k>1 ? hidden : triangles;
          indices.push(prev - 1, here - 1, here, here, prev, prev - 1);
        }
      }
    }
  }
  for (let i = 0; i < count; i++) sheet(i);
  for (const i of bookmarks) {
    sheet(i, 1);
    // Loose flyleaves between the printed marker and the remaining stack.
    if (i !== bookmarks[0]) for (let k = 2; k <= 5; k++) sheet(i, k);
  }
  const model = new BufferGeometry();
  model.setAttribute('position', new Float32BufferAttribute(position, 3));
  model.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  model.setAttribute('page', new Float32BufferAttribute(page, 4));
  model.setAttribute('piece', new Float32BufferAttribute(part, 1));
  // Front-to-back depth rejection matters as the paper fills the frame.
  model.setIndex(front.concat(triangles,hidden));
  model.setDrawRange(0, front.length + triangles.length);
  model.computeBoundingSphere();
  return { model, pieces, frontCount: front.length };
}
