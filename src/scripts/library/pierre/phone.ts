// Pierre on a phone. He has his box and the top of every bookcase. The room is
// narrow, so he only leads the view out of his box and to the left. Otherwise
// it goes first and he comes in after it.
import { BOX, catSize, mix, type Plan } from '../layout';
import { CELLS, few, picture, type Film, type Tick } from './films';
import { SILL, WINDOW, crouch, dash, ease, inside, landing, leap, small, ticks, turned, type Move } from './moves';

type Point = [x: number, y: number];
const TOP = 0.16; // The top of a case.
const Z = -0.08;
const STEEP: Point = [0.6, 0.8]; // The way through the hole, up to the right.
const FLIGHT = 46, HOP = 40, RISE = 0.2;

/** His size on a phone, next to a desktop. */
export const scaleOf = (inner: number) => catSize(inner) / 4.6;
/** From his feet to the middle of his body, in the air. */
export const waist = (film: Film) => 300 * CELLS[film].unit;

export function createHouse({ inner, bays, nook }: Plan) {
  const s = scaleOf(inner), hole: Point = [nook.x, nook.y + BOX / 2];
  // From the left edge of a film to the middle of the picture that is up.
  const half = (film: Film, f: number) => (few[film]![picture(film, f, few)][1] + CELLS[film].wide / 2) * CELLS[film].unit * s;
  /** Where he sits on case k, at the left edge of his film. */
  const spot = (k: number) => bays[k].x + inner - 1.2 - 2.13 * s;
  /** From the window on a desktop to the top of case k. */
  const onto = (k: number, list: Tick[]) => list.map((tick): Tick =>
    ({ ...tick, x: spot(k) + (tick.x - WINDOW) * s, y: TOP + (tick.y - SILL) * s, z: Z, slide: undefined }));
  const body = (k: number, film: Film, f: number): Point => {
    const x = film === 'dash' ? spot(k) + (dash(108)[0].x - WINDOW) * s : spot(k);
    return [x + half(film, f), TOP + waist(film) * s];
  };

  /** Through the air. at gives the middle of his body. */
  const fly = (n: number, film: Film, frame: (u: number) => number, at: (u: number) => Point, roll: (u: number) => number, den: (u: number) => boolean = () => false) =>
    ticks(n, (u) => {
      const f = frame(u), [x, y] = at(u);
      return { film, f, x: x - half(film, f), y: y - waist(film) * s, z: Z + 0.75 * ease(Math.min(u, 1 - u) * 4), roll: roll(u), den: den(u) };
    });
  const bezier = (a: Point, b: Point, c: Point, d: Point) => (u: number) => [0, 1].map((i) =>
    (1 - u) ** 3 * a[i] + 3 * (1 - u) ** 2 * u * b[i] + 3 * (1 - u) * u * u * c[i] + u ** 3 * d[i]) as Point;
  const along = ([x, y]: Point, far: number): Point => [x + STEEP[0] * far, y + STEEP[1] * far];
  const slope = (at: (u: number) => Point, u: number, way: number) => {
    const [x0, y0] = at(Math.max(0, u - 0.01)), [x1, y1] = at(Math.min(1, u + 0.01));
    return way * Math.atan2(y1 - y0, way * (x1 - x0));
  };

  const right = (u: number) => (u < 0.7 ? mix(74, 92, u / 0.7) : mix(92, 100, (u - 0.7) / 0.3));
  const left = (u: number) => (u < 0.8 ? mix(84, 97, u / 0.8) : mix(97, 103, (u - 0.8) / 0.2));
  const arc = (from: Point, to: Point, high: number) => (u: number): Point => [mix(from[0], to[0], u), mix(from[1], to[1], u) + 4 * high * u * (1 - u)];
  // He gets up from the landing and turns round to face the room.
  const settled = (k: number) => onto(k, [...leap.slice(52), ...turned]);
  /** Out of the hole and up onto the first case. */
  function climb() {
    const end = body(1, 'out', 100), at = bezier(along(hole, -1), along(hole, 2.6), [mix(hole[0], end[0], 0.62), end[1] + 0.35], end);
    return fly(FLIGHT, 'out', right, at, (u) => slope(at, u, 1) * ease((1 - u) * 3), (u) => at(u)[0] < hole[0] + 1.5 * s);
  }
  /** Down from the first case, headfirst into the hole. */
  function dive() {
    const start = body(1, 'dash', 84), at = bezier(start, [mix(start[0], hole[0], 0.45), start[1] + 0.9], along(hole, 2.8), along(hole, -2.3));
    return fly(FLIGHT, 'dash', (u) => mix(84, 95, u), at, (u) => slope(at, u, -1) * ease(u * 3), (u) => at(u)[0] < hole[0] + 1.6 * s);
  }
  const over = (k: number, from: Point) => {
    const at = arc(from, body(k, 'land', 1), RISE);
    return fly(HOP, 'dash', left, at, () => 0);
  };
  const run = (k: number) => onto(k, dash(30).slice(0, 78));
  const slid = (list: Tick[], core: number, start: number, from: number, to: number): Move =>
    ({ core, list: list.map((tick, i) => (i < core ? { ...tick, slide: mix(from, to, ease((i - start) / (core - 1 - start))) } : tick)) });

  return {
    s,
    rest: (k: number): Tick => onto(k, [small.blink[0]])[0],
    small: (name: 'blink' | 'ear' | 'tail' | 'flinch', k: number) => onto(k, small[name]),
    /** He leads and the view goes along with him. */
    lead(from: number, to: number): Move | undefined {
      if (!from && to === 1) return slid([...crouch, ...climb(), ...settled(1)], crouch.length + FLIGHT + 6, 6, 0, 1);
      if (to !== from - 1) return;
      const start = run(from);
      if (!to) return slid([...start, ...dive(), ...inside], start.length + FLIGHT + 2, start.length - 14, 1, 0);
      return slid([...start, ...over(to, body(from, 'dash', 84)), ...onto(to, landing)], start.length + HOP + 8, start.length - 14, from, to);
    },
    /** The view went first. He comes in at its edge. */
    arrive(from: number, to: number): Move {
      if (!to) return { core: FLIGHT, list: [...dive(), ...inside] };
      const [x, y] = body(to, from < to ? 'out' : 'land', from < to ? 100 : 1);
      if (from > to) return { core: HOP, list: [...over(to, [x + inner + 1.2, y]), ...onto(to, landing)] };
      const at = arc([x - inner - 1.2, y - (from ? 0 : 1.6)], [x, y], RISE);
      return { core: HOP, list: [...fly(HOP, 'out', right, at, (u) => (from ? 0 : 0.3 * (1 - ease(u)))), ...settled(to)] };
    },
  };
}
export type House = ReturnType<typeof createHouse>;
