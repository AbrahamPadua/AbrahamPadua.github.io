// Pierre as he was filmed: eight sheets of pictures. A tick says which picture
// is up and where it stands. The page loads this at once, so it must not import
// three.
import phone from './phone.json';
import sheets from './sheets.json';

export type Film = 'dash' | 'out' | 'turn' | 'off' | 'land' | 'idle' | 'peek' | 'watch';
export interface Tick {
  film: Film | null; // Null while nobody can see him.
  f: number; // The frame of the film.
  x: number; // The left edge of the film. His head in the box needs no place.
  y: number;
  z: number;
  floor?: number; // Nothing of him shows below this height, as in the carton.
  drop?: number; // How far he is down behind the front of his box.
  slide?: number; // Where the view is, while he leads it.
  bump?: number; // He lands on the carton, or pushes off from it.
  roll?: number; // How far his body is turned up or down in the air, in radians.
  den?: boolean; // On a phone: whether he is on his way through the hole.
}
/** For each picture its frame and how far it was moved over in its cell. */
export type Reel = Partial<Record<Film, [frame: number, over: number][]>>;
export const pictures = sheets as unknown as Required<Reel>;
/** A phone gets fewer and smaller pictures, and does without one film.
    scripts/pierre-phone.mjs picks them. */
export const few = phone.pictures as unknown as Reel;
export const fewColumns = phone.columns as Partial<Record<Film, number>>;
/** The picture that is up at frame f. */
export function picture(film: Film, f: number, reel: Reel = pictures) {
  const list = reel[film]!;
  let n = 0;
  while (n + 1 < list.length && list[n + 1][0] <= f + 1e-6) n++;
  return n;
}
/** One film pixel in the room, in his size on a desktop. */
export const UNIT = { dash: 0.09 / 1.121 * 4.6 / 80, out: 0.004, head: 0.002125 };
/** The size of a film picture, its columns, and how far his feet are above its edge. */
const BODY = { wide: 1000, tall: 600, columns: 7, foot: 23, unit: UNIT.out };
const HEAD = { wide: 480, tall: 652, columns: 16, foot: 0, unit: UNIT.head };
export const CELLS: Record<Film, typeof BODY> = {
  dash: { ...BODY, wide: 920, tall: 560, foot: 55, unit: UNIT.dash },
  out: BODY, turn: BODY, off: BODY,
  land: { ...BODY, wide: 1080 },
  idle: { ...BODY, wide: 760, columns: 10 },
  peek: HEAD, watch: HEAD,
};
