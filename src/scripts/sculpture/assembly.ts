import { DataTexture, DynamicDrawUsage, Euler, FloatType, RGBAFormat, Vector3 } from 'three';
import type { PaperStack } from './geometry';

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// The first six pairs in camera space. Each entry gives the horizontal
// and vertical offset from the bookmark, then the roll in radians.
const firstPairs = [
  [0, 0, 0],
  [145, 114, 0.03],
  [302, -271, -0.54],
  [421, 478, 0.83],
  [579, -372, -0.79],
  [749, 166, 0.33],
  [915, -79, -0.08],
];
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

// Every piece follows its own curved path into the binding. A few broad
// currents set the direction. A smaller eddy turns each cut in that flow.
export function makeAssembly(leaves: PaperStack, bookmark: number) {
  const { model, sheets } = leaves;
  const index = model.index!;
  const visible = model.drawRange.count;
  const rest = index.array;
  index.array = new Uint32Array(rest.length);
  index.setUsage(DynamicDrawUsage);
  // Each row holds four transform columns, the fold centre / span / phase,
  // and the flight progress / freedom / bend / direction of grain.
  const pixels = new Float32Array(sheets.length * 24);
  const texture = new DataTexture(pixels, 6, sheets.length, RGBAFormat, FloatType);
  const angles = new Euler(),
    anchor = new Vector3(),
    rotated = new Vector3();
  const paths = sheets.map(
    ({
      id,
      kind,
      page,
      stack,
      order,
      pivot,
      center,
      span,
      depth,
      folded,
      airborne,
      matrix,
      breadth,
    }) => {
      const key = kind === 1 && page === bookmark;
      const lower = stack !== 'main',
        fan = stack === 'fan';
      const phase = (id + 0.31) * goldenAngle;
      const spin = Math.cos(phase) > 0.04 ? 1 : -1;
      const gust = phase * 0.783;
      const rank = key ? 0 : page < bookmark ? page - bookmark : page - bookmark + 1;
      const orderInBank = Math.abs(rank);
      const leader = key || (!kind && !lower && orderInBank <= 6);
      const reach = Math.max(0, (orderInBank - 6) / (rank < 0 ? 32 : 93));
      // The orange insert leads from above. Its neighbours enter from
      // opposite margins in pairs, then the long banks follow their wake.
      const delay = lower
        ? fan
          ? 0.558 + 0.0117 * order
          : 0.405 + 0.0102 * order
        : 0.315 + 0.626 * reach;
      const end = leader
        ? 0.26 + 0.016 * orderInBank + 0.003 * Math.sin(gust)
        : delay + (lower ? 0.003 : 0.004) * Math.sin(phase) + 0.002 * Math.cos(gust);
      const duration = leader
        ? end - 0.005 * Math.max(0, orderInBank - 1)
        : (lower ? 0.243 : 0.263) + 0.02 * Math.sin(gust + 0.1);
      const bank = lower ? (fan ? 1 : -1) : Math.sign(rank);
      const [sweep, height, turn] = firstPairs[leader ? orderInBank : 0];
      const initialX = 126 + bank * sweep;
      const initialY = -17 + bank * height;
      const lane = (orderInBank + Math.floor(orderInBank / 9)) % 5;
      const angle = lower
        ? 0.32 + 0.18 * Math.sin(order * 0.27)
        : [0.17, 0.48, 1.06, 1.53, 2.23][lane] +
          0.105 * Math.sin(page * 0.52) +
          0.051 * Math.sin(phase);
      const distance = lower ? 1820 : 2350 + 115 * Math.sin(gust);
      const tilt = fan
        ? 0.19 + 0.034 * Math.sin(phase)
        : key
          ? 0.035
          : -0.034 + 0.058 * Math.sin(phase + 0.75);
      const yaw = leader
        ? -bank * (0.055 + 0.12 * Math.sin(rank))
        : fan
          ? 0.032
          : -bank * (0.021 + 0.114 * Math.cos(gust));
      const roll = leader
        ? -0.07 + turn + 0.085 * bank
        : lower
          ? (fan ? -0.48 : -0.53) + 0.074 * Math.cos(gust)
          : -bank * 0.79 * Math.sin(angle) + 0.21 * Math.sin(gust);
      // Offset alternate flights in depth so the curling backs can pass
      // one another. The last approach is parallel to the binding.
      const layer = leader
        ? key
          ? 138
          : -52 - 118 * orderInBank
        : lower
          ? fan
            ? -935
            : -765
          : -1140 - 103 * lane - 251 * (Math.floor(orderInBank / 5) % 2);
      const base = 24 * id;
      pixels[base + 16] = pivot;
      pixels[base + 17] = center;
      pixels[base + 18] = Math.max(24, span);
      pixels[base + 19] = phase;
      return {
        matrix,
        breadth,
        folded,
        airborne,
        tucked: kind > 0 && !key,
        base,
        pivot,
        center,
        depth,
        phase,
        end,
        duration,
        angle,
        spin,
        fan,
        distance,
        tilt,
        yaw,
        roll,
        leader,
        initialX,
        initialY,
        bank,
        lower,
        layer,
      };
    }
  );

  function submit(n: number) {
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    model.setDrawRange(0, n);
  }
  function settle() {
    index.array = rest;
    submit(visible);
    paths.length = 0;
  }

  function advance(progress: number, width = 1690, height = 1180, lead = 0) {
    // Size the launch envelope in camera units, including very tall phones
    // and wide windows. The leading tip starts just beyond the top edge.
    const halfX = width * 0.5;
    const halfY = height * 0.5;
    let n = 0;
    for (const path of paths) {
      const {
        matrix,
        breadth,
        folded,
        airborne,
        base,
        pivot,
        center,
        depth,
        phase,
        end,
        duration,
        angle,
        spin,
        fan,
        distance,
        tilt,
        yaw,
        roll,
        leader,
        initialX,
        initialY,
        bank,
        lower,
        layer,
      } = path;
      const f = Math.min(1, Math.max(0, (end - progress) / duration));
      pixels[base + 20] = f;
      if (f === 1 && !leader) {
        pixels.fill(0, base, base + 16);
        pixels.fill(0, base + 21, base + 24);
        continue;
      }
      // Each fore-edge stays present when it lands. Once a face lies
      // against its neighbour the hidden portion can leave the draw list.
      if (f > 0 || !path.tucked) {
        const surface = f > 0.065 ? airborne : folded;
        index.array.set(surface, n);
        n += surface.length;
      }
      const free = smooth(0, 0.66, f);
      const bend = Math.sin(Math.PI * f) * smooth(0, 0.46, f);
      const sweep = smooth(0.02, 0.99, f);
      const gust = Math.sin(Math.PI * sweep);
      let x: number, y: number;
      if (leader) {
        const depart = f ** 2.24;
        const side = bank * (halfX * 1.12 + 455) + 125;
        // Convert the first tip's screen distance to the long lens at its
        // depth. The leading sheet accelerates as it clears the margin.
        const top = (halfY - lead) * 0.768 + 282.4;
        x = bank
          ? initialX * sweep - initialY * 0.31 * gust + (side - initialX) * depart
          : initialX * sweep + 230 * smooth(0.18, 1, f);
        y = bank
          ? initialY * (sweep - depart) + initialX * 0.35 * gust + 84 * depart
          : top * f * f * (2.33 - 1.33 * f) + 62 * gust;
      } else {
        // Turn the wind parallel to the binding during the last few
        // centimetres. No sheet launches through the bottom of the frame.
        const air = smooth(0.12, 0.49, f);
        const arc = angle + (lower ? 0.28 : 0.25 * Math.cos(phase)) * bend;
        const out = distance * f * f * (1.52 - 0.52 * f);
        const extra = Math.max(0, (angle > 0.82 ? halfY : halfX) * 2.14 + 550 - distance) * f ** 4;
        x = bank * (lower ? 1 : 1.16) * (out + extra) * (1 - air + air * Math.cos(arc));
        y = Math.sin(arc) * (out + extra) * air;
      }
      const z =
        5.2 * layer * smooth(0, leader ? 0.29 : 0.21, f) + 33 * bend * Math.sin(phase + f * 3.1);
      const flutter = spin * 0.087 * bend * Math.sin(phase + 8.2 * f);
      angles.set(
        tilt * free + flutter,
        yaw * free + flutter * 0.55,
        roll * free + (leader ? 0.025 : -0.13) * bend - (fan ? 0.4 * bend : 0),
        'ZXY'
      );
      matrix.makeRotationFromEuler(angles);
      anchor.set(fan ? 244 : pivot, fan ? -256 : center, depth * 0.52);
      rotated.copy(anchor).applyMatrix4(matrix);
      matrix.setPosition(anchor.x - rotated.x + x, anchor.y - rotated.y + y, anchor.z - rotated.z + z);
      matrix.toArray(pixels, base);
      pixels[base + 21] = free;
      pixels[base + 22] = bend;
      pixels[base + 23] = fan ? -breadth : breadth;
    }
    texture.needsUpdate = true;
    submit(n);
  }
  advance(0);
  return { texture, advance, settle };
}
