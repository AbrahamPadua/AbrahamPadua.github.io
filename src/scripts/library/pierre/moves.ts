// What Pierre does, as lists of ticks, 60 to a second. The frames come from
// his films. Where he is in between follows from where he jumps and lands.
import { clamp, mix } from '../layout';
import { CELLS, picture, pictures, type Film, type Tick } from './films';
import paths from './paths.json';
import sheets from './sheets.json';

/** The view may go on without him from tick `core`. */
export interface Move { list: Tick[]; core: number }
/** His box, the window and the carton. */
export type Place = 0 | 1 | 2;

export const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** From a to b, leaving at speed m and arriving at speed n. */
const curve = (a: number, b: number, m: number, n: number, u: number) =>
  (2 * u ** 3 - 3 * u * u + 1) * a + (u ** 3 - 2 * u * u + u) * m + (3 * u * u - 2 * u ** 3) * b + (u ** 3 - u * u) * n;
export const ticks = (n: number, tick: (u: number, i: number) => Tick) => Array.from({ length: n }, (_, i) => tick(i / n, i));

/* The room he was filmed for. He sits still in these places, at the left edge
   of his film. In the carton he looks out on either side. */
export const WINDOW = 10.6, SILL = -6.7;
const NOOK = 4.55676, RIGHT = 25.3, LEFT = 25.94, FLOOR = -7.3, Z = 0.47;
const UP = 0.3, EARS = -0.36, GONE = -1.7; // How high he sits in the carton.
export const ROOM = { nook: -5.66, places: [[12.15, SILL], [27.53, FLOOR]] } as const;

const sill = (film: Film, n: number, from: number, to = from) => ticks(n, (u) => ({ film, f: mix(from, to, u), x: WINDOW, y: SILL, z: Z }));
const carton = (film: Film, n: number, [f, g = f]: number[], [from, to = from]: number[], pace = ease) =>
  ticks(n, (u) => ({ film, f: mix(f, g, u), x: film === 'idle' ? LEFT : RIGHT, y: FLOOR + mix(from, to, pace(u)), z: 0, floor: FLOOR }));
const box = (film: Film, f: number, drop = 0): Tick => ({ film, f, drop, x: 0, y: 0, z: 0 });
export const unseen = (n: number) => ticks(n, () => ({ film: null, f: 0, x: 0, y: 0, z: 0 }));
const peek = (from: number, to: number, step = 1) => (paths.peek as [number, number][]).slice(from, to).filter((_, i) => i % step === 0).map(([f, drop]) => box('peek', f, drop));

export const REST: Record<Place, Tick> = { 0: box('watch', sheets.front), 1: sill('idle', 1, 1)[0], 2: carton('out', 1, [236], [UP])[0] };
/** Looking out of his box, from -1 on the left to 1 on the right. */
export function facing(gaze: number): Tick {
  const off = (k: number) => Math.abs(sheets.turned[k] - gaze);
  return box('watch', sheets.turned.reduce((best, _, k) => (off(k) < off(best) ? k : best), 0));
}

/* Small moves. Each ends as it began. */
const under = (film: Film, f: number, low: number) => { // Down, and out again on the other side, ears first.
  const [to, frame]: [Film, number] = film === 'out' ? ['idle', 1] : ['out', 236];
  return [...carton(film, 15, [f], [UP, GONE], (t) => t * t), ...unseen(36), ...carton(to, 36, [frame], [GONE, low]), ...carton(to, 32, [frame], [low]), ...carton(to, 40, [frame], [low, UP])];
};
const emerge = peek(30, 270);
const uncock = [...sill('idle', 26, 157, 166), ...sill('idle', 40, 165)]; // His ear goes back out.
export const small = {
  blink: [...sill('idle', 50, 1, 13), ...sill('idle', 88, 13, 48), ...sill('idle', 80, 48), ...sill('idle', 80, 141, 157), ...uncock],
  ear: [...sill('idle', 45, 124, 142), ...sill('idle', 80, 141, 157), ...uncock],
  tail: [...sill('idle', 88, 13, 48), ...sill('idle', 60, 48), ...sill('idle', 26, 66, 72), ...sill('idle', 56, 101, 119), ...sill('idle', 70, 118)],
  flinch: [...sill('idle', 110, 169, 213), ...sill('idle', 80, 212, 233), ...sill('idle', 20, 233, 240)],
  peer: [...carton('turn', 146, [1, 59], [UP]), ...carton('turn', 110, [58], [UP]), ...carton('turn', 96, [59, 21], [UP]), ...carton('turn', 50, [21, 1], [UP])],
  hide: [...under('out', 236, -0.16), ...carton('idle', 50, [1, 13], [UP]), ...carton('idle', 88, [13, 48], [UP]), ...carton('idle', 80, [48], [UP]), ...under('idle', 48, EARS)],
  startle: [...peek(518, 541), ...peek(541, 600, 2), ...peek(600, 634), ...unseen(80), ...emerge],
  emerge,
};

/* From place to place. */
const slid = (list: Tick[], slide: (i: number) => number) => list.map((tick, i) => ({ ...tick, slide: slide(i) }));
const move = (list: Tick[], core: number): Move => ({ core, list: list.map((tick, i) => (i < core ? tick : { ...tick, slide: undefined })) });
const alone = (list: Tick[], core: number) => move(slid(list, () => 0).map((tick) => ({ ...tick, slide: undefined })), core);

export const dash = (from: number, shift = 0.651) => (paths.dash as number[][]).slice(from).map(([f, x, up, slide]): Tick =>
  ({ film: 'dash', f, x: x - shift * clamp((x - 2.4) / 6.767, 0, 1), y: SILL + up, z: 0.475 - Math.min(1, up / 0.5) * 0.2, slide }));
export const inside = [...unseen(50), ...emerge];
export const leap = (paths.leap as number[][]).map(([f, x, up, z, slide]): Tick => ({ film: 'out', f, x, y: SILL + up, z: z + 0.05, slide }));
export const turned = paths.turn.map((f): Tick => ({ film: 'turn', f, x: WINDOW, y: SILL, z: Z }));
export const crouch = ticks(13, (u) => ({ ...box('peek', mix(153, 191, u), 0.5 * ease(u)), slide: 0 }));

// Off the sill, over the books in one arc, and down into the carton.
const wind = [...sill('off', 73, 22, 92), ...sill('off', 30, 92, 134), ...sill('off', 6, 134, 196), ...sill('off', 17, 196, 206), ...sill('off', 43, 206, 240)];
const push = ticks(4, (u) => ({ film: 'out', f: mix(72, 74, u), x: WINDOW + 0.72, y: SILL, z: Z }));
const HIGH = -4.9, FLY = 52;
const over = (z: number) => ticks(FLY, (u) => ({
  film: 'out', f: u < 0.75 ? mix(74, 92, u / 0.75) : mix(92, 97, (u - 0.75) / 0.25),
  x: mix(WINDOW + 0.72, RIGHT, u), y: mix(SILL, HIGH, u) + 5 * u * (1 - u), z: mix(z, 0, ease((u - 0.5) * 2)) + 0.5 * Math.sin(Math.PI * u),
}));
const plunge: Tick[] = [];
for (let y = HIGH, speed = (HIGH - SILL - 5) / FLY; y > FLOOR + GONE; ) {
  speed -= 0.012;
  y = Math.max(FLOOR + GONE, y + speed);
  plunge.push({ film: 'out', f: Math.min(112, 97.7 + plunge.length * 0.7), x: RIGHT, y, z: 0, floor: FLOOR });
}
plunge[6].bump = 1;
const outlook = [...unseen(56), ...carton('out', 40, [236], [GONE, EARS]), ...carton('out', 34, [236], [EARS]), ...carton('out', 46, [236], [EARS, UP])];

// Up out of the carton, and back over the books to the sill.
const duck = [...carton('out', 20, [236], [UP, GONE]), ...unseen(10)];
const spring = (n: number) => ticks(n, (u) => ({ film: 'dash', f: mix(62, 84, u), x: 25, y: mix(-9.2, -5.9, u * (2 - u) * 0.6 + u * 0.4), z: 0, floor: FLOOR }));
const back = (z: number) => ticks(54, (u) => {
  const x = curve(25, 11.34, -15.3, -1.08, u);
  return {
    film: 'dash', f: u < 0.8 ? mix(84, 97, u / 0.8) : mix(97, 103, (u - 0.8) / 0.2),
    x, y: curve(-5.9, SILL - 0.0107, 5.6, -1.9, u), z: mix(0, z, ease(u * 1.6)) + 0.5 * Math.sin(Math.PI * u), floor: x > 24 ? FLOOR : undefined,
  };
});
export const landing = ([[8, 1, 7], [22, 7, 22], [28, 22, 40], [74, 40, 96], [60, 96, 130], [80, 130, 240], [20, 240, 240]] as const).flatMap(([n, from, to]) => sill('land', n, from, to));

/* Over two shelves at once. The view overtakes him, so he leaves on one flight
   and comes in on another. They change places where nobody sees it. */
const middle = ({ film, f, x }: Tick) => { const { wide, unit } = CELLS[film!]; return x + (pictures[film!][picture(film!, f)][1] + wide / 2) * unit; };
const away = (tick: Tick, slide: number) => Math.abs(middle(tick) - (1.05 + 15.7 * slide)) > 10.4;
function change(first: Tick[], second: Tick[], wait: number, start: number, from: number, to: number) {
  const cubic = (t: number) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; };
  let changed = false;
  return ticks(wait + second.length, (_, i) => {
    const slide = mix(from, to, cubic((i - start) / 63)), one: Tick | undefined = first[i], two: Tick | undefined = second[i - wait];
    changed ||= !!two && away(two, slide) && (!one || away(one, slide));
    return { ...(changed ? two : one ?? unseen(1)[0]), slide };
  });
}
const right = [...crouch, ...change(leap.slice(0, 52), over(0), 30, 3, 0, 2)];
const left = [...slid([...duck.slice(0, 20), ...unseen(3)], () => 2), ...change([...spring(14), ...back(0)], dash(107, 0), 62, 4, 2, 0)];
const bumped = (list: Tick[], i: number) => list.map((tick, k) => (k === i ? { ...tick, bump: -0.66 } : tick));

const sprung = wind.length + push.length, off = duck.length + 20;
/** He leads and the view goes along with him. */
export const lead: Record<Place, Partial<Record<Place, Move>>> = {
  0: {
    1: move([...crouch, ...leap, ...turned], crouch.length + leap.findIndex(({ slide }) => slide! >= 1) + 1),
    2: move([...right, ...plunge, ...outlook], right.length + plunge.length),
  },
  1: {
    0: move([...dash(0), ...inside], paths.dash.length),
    2: move(slid([...wind, ...push, ...over(Z), ...plunge, ...outlook], (i) => 1 + ease((i - sprung + 4) / 66)), sprung + FLY + plunge.length),
  },
  2: {
    0: move([...bumped(left, 29), ...inside], left.length),
    1: move(bumped(slid([...duck, ...spring(20), ...back(Z), ...landing], (i) => 2 - ease((i - off + 14) / 66)), duck.length + 4), off + 54),
  },
};
/** The view went first. He comes in at its edge. */
export const arrive = (from: Place, to: Place) =>
  to === 0 ? alone([...dash(107, 0), ...inside], paths.dash.length - 107)
  : to === 2 ? alone([...over(0), ...plunge, ...outlook], FLY + plunge.length)
  : from === 0 ? alone([...leap, ...turned], 70)
  : alone([...back(Z), ...landing], 54);

/** The box stands wherever its shelf has room, so what he does near it moves along. */
export const beside = (tick: Tick, nook: number): Tick =>
  (tick.film === 'dash' || tick.film === 'out') && tick.x < WINDOW - 1.4 ? { ...tick, x: tick.x + (nook - NOOK) * clamp((WINDOW - 1.4 - tick.x) / 7, 0, 1) } : tick;
