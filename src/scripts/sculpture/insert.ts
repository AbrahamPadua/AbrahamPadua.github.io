import { DataTexture, FloatType, RGBAFormat } from 'three';

const mix = (a: number, b: number, f: number) => a + (b - a) * f;
function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// One pair of shape keys per insert. Sample the same material grid in
// Blender, the resting volume, the pick pass and the article transition.
// Only the three illustrated sheets need these extra positions.
export function makeInserts(ribs: number, segments: number) {
  const rows = segments + 1;
  const cols = ribs + 2;
  const data = new Float32Array(6 * rows * cols * 4);
  const texture = new DataTexture(data, cols, 6 * rows, RGBAFormat, FloatType);
  texture.needsUpdate = true;

  function set(
    chapter: number, k: number, j: number,
    x: number, y: number, z: number, grid: Float32Array, n: number
  ) {
    const u = k / ribs;
    const t = j / segments;
    const first = chapter === 0;
    const cat = chapter === 2;
    const axis = first ? -324 - t * 96 : cat ? 271 - 38 * t : -36 - 20 * t;
    const panel = first ? 184 : cat ? 222 : 208;
    const crown = Math.exp(-5.3 * t);
    const edge = 1 - smooth(0.24, 0.57, t);
    const node = 3 * n;
    // The measured edge defines the seam. A closed insert sits behind
    // the white cut, with the spine remaining in the same position.
    const reserve = Math.min(106, (z + 19) * 0.54);
    if (first) grid[node] -= Math.sin(u * Math.PI) * (22 + 49 * Math.exp(-(((t - 0.095) / 0.16) ** 2)));
    grid[node + 2] -= reserve * (1 - u);
    for (let stage = 0; stage < 2; stage++) {
      const raised = stage === 1;
      const head = 1 - smooth(raised ? 0.243 : 0.33, 0.695, t);
      const reach = head * (raised ? 0.36 : 0.059 + 0.062 * Math.exp(-((t / 0.162) ** 2)));
      const radius = (raised ? 0.111 : 0.039) * head + 0.005;
      // Integrate the angle along the sheet. The crown tilts forward,
      // the far side turns back into the slot on a quarter-circle.
      const yaw = mix(0.92, raised ? 0.185 : 0.29, head);
      const outer = Math.min(u, reach);
      const delta = Math.max(0, u - reach);
      const turn = 1.90 - yaw;
      const theta = yaw + Math.min(turn, delta / radius);
      const tail = Math.max(0, delta - radius * turn);
      const returnWidth = Math.min(tail, raised ? 0.21 : 0.115) * head;
      const run = returnWidth * Math.cos(yaw + turn) + outer * Math.cos(yaw) + radius * (Math.sin(theta) - Math.sin(yaw));
      const drop = outer * Math.sin(yaw) + radius * (Math.cos(yaw) - Math.cos(theta))
        + tail - returnWidth * (1 - Math.sin(yaw + turn));
      const along = run / 0.4;
      const end = 1 - smooth(0.155, 0.92 - reach, delta);
      const pressure = 1 - smooth(0.452, 0.642, t);
      const seat = end * pressure;
      const centre = mix(x, axis, (raised ? 0.953 : 0.836) * edge);
      const offset = raised ? -0.441 * panel : -22 - 11 * Math.exp(-((t / 0.152) ** 2));
      const bow = Math.sin(Math.PI * along);
      const px = centre + (offset + (raised?7:2) * Math.sin(t * 10 + 0.67)) * head + panel * along - (raised ? 16 : 2) * Math.sin(head * Math.PI) - (first ? 15 : 5) * smooth(0.22,0.64,u);
      const up = (raised ? 34 : 11) - (chapter===1 ? 32 : 0)*Math.exp(-t*5.8);
      const tip = (raised ? 9 : -41) * (along - (raised ? 0.5 : 0.22)) * crown;
      const py = y + up * head + tip + (raised ? 14 : 3) * (along - 0.4) - 15 * bow * crown;
      const lip = raised ? 173 : 64;
      const lift = 291 + 77 * Math.sin(Math.PI * t) + lip;
      const pz = lift + (raised ? 26 : 12) * bow - panel * drop / 0.4;
      const i = 4 * ((chapter * 2 + stage) * rows * cols + j * cols + k);
      data[i] = mix(grid[node], px, seat);
      data[i + 1] = mix(grid[node + 1], py, seat);
      data[i + 2] = mix(grid[node + 2], pz, seat);
      data[i + 3] = seat;

      // The extra column stores the actual footprint of the curled
      // face at this height. The surrounding cuts pick up its penumbra.
      const border = i + (ribs + 1 - k) * 4;
      if (k === 0) {
        data[border] = data[border + 1] = data[i];
        data[border + 2] = data[i + 2];
        data[border + 3] = data[i + 1];
      } else if (u < 0.58 && data[i + 2] > data[border + 2] - 105) {
        data[border + 1] = Math.max(data[border + 1], data[i]);
      }
    }
  }
  return { texture, set };
}
