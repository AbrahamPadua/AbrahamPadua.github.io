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
  base?: Point; // Of the tail, in profile.
  tip?: Point;
}
// Eight frames of a leap, Pierre’s face in his box, then how he sits elsewhere.
export const frames = landmarks as unknown as Frame[];
export const FACE = { left: 8, front: 10, right: 12, shut: 13, sleepy: 14, scared: 15 }, CROUCH = 16;
export interface Perch {
  x: number;
  y: number; // Under its feet.
  z: number;
  way?: 1 | -1; // The way it faces there.
  turns?: boolean; // Room to look behind it.
  nook?: boolean; // His box, with a round hole to look out of.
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
  tuck: number; // 1 draws the tail in.
  squash: number;
  roll: number;
  blink: number; // 1 with the eye shut.
  dark: number; // 1 at the back of his box, where only the eyes show.
}
export const sitting = (at: Perch): CatPose => ({
  x: at.x, y: at.y, z: at.z, way: at.way ?? 1, frame: CROUCH, tail: 0, curl: 0, nod: 0, ear: 0,
  sway: 0, tuck: 0, squash: 0, roll: 0, blink: 0, dark: 0,
});
export const smooth = (a: number, b: number, t: number) => {
  const k = clamp((t - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** The pose part of the way through a leap. It gathers, goes and lands. */
export function leap(t: number, from: Perch, to: Perch, high = 0): Partial<CatPose> {
  const far = Math.abs(to.x - from.x), u = clamp((t - 0.2) / 0.62, 0, 1);
  const frame = t < 0.1 ? 0 : t < 0.18 ? 1 : t < 0.27 ? 2 : t < 0.43 ? 3 : t < 0.64 ? 4 : t < 0.8 ? 5 : t < 0.9 ? 6 : 7;
  const rise = Math.max(0.12 * far + 0.35 * Math.max(0, to.y - from.y), 0.25) + high, arc = 4 * u * (1 - u);
  return {
    x: mix(from.x, to.x, u), y: mix(from.y, to.y, u) + rise * arc,
    // Out past the front of the shelves and in again.
    z: mix(from.z, to.z, u) + (far > 3 ? 1.9 : 0.95) * Math.min(1, arc * 1.6),
    frame, way: far > 0.05 ? (to.x > from.x ? 1 : -1) : from.way ?? 1,
    tail: 0.3 * Math.sin(t * 9) * arc, curl: 0.3 * Math.cos(t * 9) * arc, nod: 0,
    roll: clamp((to.y - from.y) / (far + 1), -0.4, 0.4) * 0.5 * arc,
    squash: t > 0.8 ? Math.sin(((t - 0.8) / 0.2) * Math.PI) * 0.06 : t < 0.18 ? smooth(0, 0.16, t) * 0.05 : 0,
    sway: 0, ear: 0, tuck: 0,
  };
}

// The box on the bench is this high.
export const RIM = 1.72;
