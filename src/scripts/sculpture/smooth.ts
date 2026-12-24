// Eases from 0 at `a` to 1 at `b`. No imports here: the worker that cuts the
// paper uses it, and must not load Three.js.
export function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
