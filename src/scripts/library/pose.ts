// The poses of the cat, and a leap between two places. Numbers only, so the
// page can plan them before anything is drawn.
import { clamp, mix } from './layout';
import landmarks from './frames.json';

export type Point = [x: number, y: number];
// Landmarks in the 400 px square of each frame. scripts/cats.mjs writes them.
export interface Frame {
  ground: number;
  eyes: Point[];
  ear: [root: Point, tip: Point];
  // In profile also his tail, the toes nearest to us and the middle of his body.
  base?: Point;
  tip?: Point;
  hind?: number;
  fore?: number;
  mid?: Point;
}
// Eight frames of a leap, low and ready to go, up and watching, two of turning
// round, then his face in the box.
export const frames = landmarks as unknown as Frame[];
export const CROUCH = 8, WATCH = 9, TURN = 10, SIDES = 12;
export const FACE = { left: 12, front: 14, right: 16, shut: 17, sleepy: 18, scared: 19 };
export interface Perch {
  x: number;
  y: number; // Under its feet.
  z: number;
  way?: 1 | -1; // The way it faces there.
  turns?: boolean; // Room to look behind it.
  nook?: boolean; // His box, with a round hole to look out of.
  mid?: Point; // Where his body is, with no floor under it.
}
export interface CatPose {
  x: number; y: number; z: number;
  way: 1 | -1;
  frame: number;
  tail: number; // Angles in radians. Up is positive.
  curl: number;
  nod: number;
  ear: number;
  sway: number; // The wiggle before a leap, or how far the face leans.
  tuck: number; // 1 holds the tail up, out of the way.
  squash: number;
  roll: number;
  blink: number; // 1 with the eye shut.
  dark: number; // 1 at the back of his box, where only the eyes show.
  up: boolean; // Nothing under his feet.
}
export const sitting = (at: Perch): CatPose => ({
  x: at.x, y: at.y, z: at.z, way: at.way ?? 1, frame: WATCH, tail: 0, curl: 0, nod: 0, ear: 0,
  sway: 0, tuck: 0, squash: 0, roll: 0, blink: 0, dark: 0, up: false,
});
export const smooth = (a: number, b: number, t: number) => {
  const k = clamp((t - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** Where his picture goes for a foot to stay on the spot it has while he watches. */
export const planted = (frame: number, foot: 'hind' | 'fore', x: number, way: number, size: number) =>
  x + ((frames[WATCH][foot]! - frames[frame][foot]!) / 400) * size * way;
/** From his feet to the middle of his body. */
export const middle = (frame: number, way: number, size: number): Point => {
  const { mid: [x, y], ground } = frames[frame] as Frame & { mid: Point };
  return [(x / 400 - 0.5) * size * way, ((ground - y) / 400) * size];
};
// He leaves the ground and reaches it at these parts of a leap.
export const PUSH = 0.22, LAND = 0.76;

/** The pose part of the way through a leap. His hind feet hold until he is
    off, his body flies in one curve, and his forefeet stay where they land. */
export function leap(t: number, from: Perch, to: Perch, size: number, high = 0): Partial<CatPose> {
  const dx = to.x - from.x, far = Math.abs(dx), way = far > 0.05 ? (dx > 0 ? 1 : -1) : from.way ?? 1;
  // Over a short gap he does not reach for the landing, or his paws would go through it.
  const short = far < size * 0.55, on = short ? 7 : 6;
  const still = { way, tail: 0, curl: 0, nod: 0, roll: 0, sway: 0, ear: 0, tuck: 0 } as const;
  if (t < PUSH) {
    const frame = t < 0.09 ? 0 : t < 0.155 ? 1 : 2;
    return { ...still, frame, x: planted(frame, 'hind', from.x, way, size), y: from.y, z: from.z, up: false, squash: smooth(0, 0.09, t) * (1 - smooth(0.09, PUSH, t)) * 0.07 };
  }
  if (t >= LAND && !to.mid) {
    const frame = t < 0.87 ? on : 7;
    return { ...still, frame, x: planted(frame, 'fore', to.x, way, size), y: to.y, z: to.z, up: false, squash: Math.sin(((t - LAND) / (1 - LAND)) * Math.PI) * 0.07 };
  }
  const u = clamp((t - PUSH) / (LAND - PUSH), 0, 1), arc = 4 * u * (1 - u);
  const place = (frame: number, foot: 'hind' | 'fore', at: Perch): Point => {
    const [x, y] = middle(frame, way, size);
    return at.mid ?? [planted(frame, foot, at.x, way, size) + x, at.y + y];
  };
  const [ax, ay] = place(2, 'hind', from), [bx, by] = place(on, 'fore', to);
  const frame = short ? (u < 0.15 ? 2 : u < 0.8 ? 5 : 7) : u < 0.1 ? 2 : u < 0.38 ? 3 : u < 0.72 ? 4 : 5;
  const [x, y] = middle(frame, way, size), rise = (short ? 0.7 : Math.max(0.12 * far + 0.35 * Math.max(0, by - ay), 0.25)) + high;
  return {
    ...still, frame, up: true, x: mix(ax, bx, u) - x, y: mix(ay, by, u) + rise * arc - y,
    // Out past the front of the shelves and in again.
    z: mix(from.z, to.z, u) + (far > 3 ? 1.9 : 0.95) * Math.min(1, arc * 1.6),
    tail: 0.3 * Math.sin(t * 9) * arc, curl: 0.3 * Math.cos(t * 9) * arc,
    roll: clamp((by - ay) / (far + 1), -0.4, 0.4) * 0.5 * arc, squash: 0,
  };
}

// The box on the bench is this high.
export const RIM = 1.72;
