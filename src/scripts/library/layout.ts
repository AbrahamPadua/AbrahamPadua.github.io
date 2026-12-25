// Where everything stands, without drawing any of it. One unit is about
// 10 cm. The shelf fronts lie on z = 0 and the case hangs down from y = 0.
import { reading, shelves as log, type Book, type Section } from '../../content/books';
import { covers } from '../../content/covers';

export const PITCH = 2.95, BOARD = 0.24, DEPTH = 1.75, FOV = 20;
// The box that Pierre hides in is this wide and high.
export const BOX = 2.1;
export type Rect = [left: number, top: number, width: number, height: number];
export interface Volume {
  book: Book;
  w: number; // Thickness, height and depth of the closed book.
  h: number;
  d: number;
}
export interface Placed extends Volume {
  x: number;
  y: number;
  lean?: number;
  flat?: boolean;
  face?: boolean;
  row: number;
  rect: Rect;
}
export interface Shelf { label: string; first: boolean; items: Placed[]; end: number }
// The shelves stand along the wall, a few to a case.
export interface Bay { from: number; to: number; x: number; y: number }
export interface Bedside extends Volume { n: number; x: number; z: number; rect: Rect }
export interface Plan {
  inner: number;
  shelves: Shelf[];
  bays: Bay[];
  rowY: number[];
  bedside: Bedside[];
  nook: { x: number; y: number }; // The middle of the foot of Pierre’s box.
}
export interface Pose { ppu: number; x: number; y: number }

// Repeatable variety. The same book always gets the same height and lettering.
export function hash(text: string) {
  let h = 2166136261;
  for (const letter of text) h = Math.imul(h ^ letter.codePointAt(0)!, 16777619);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Heights vary a little. A square audiobook or a wide textbook keeps its
// proportions and stands lower.
export function measure(book: Book): Volume {
  const cover = covers[book.slug];
  const shape = cover ? cover.width / cover.height : 0.655;
  const h = Math.min(1.98 + hash(book.title + 'h') * 0.46, 1.62 / shape);
  return { book, w: 0.15 + book.pages * 0.00062, h, d: h * shape };
}

/* Years run down the case, books along the shelf. */
type Loose = Omit<Placed, 'row' | 'rect'>;
type Row = { label: string; first: boolean; items: Loose[]; end: number; box?: number };
// Pierre’s box stands among the books of one shelf, counting from the first here.
function shelve({ label, sets }: Section, inner: number, current: boolean, held: number) {
  let row: Row = { label, first: true, items: [], end: 0 };
  let x = 0.16;
  const rows = [row];
  const next = () => {
    row.end = x;
    row = { label, first: false, items: [], end: 0 };
    rows.push(row);
    x = 0.16;
  };
  const sized = sets.flat().map(measure);
  const box = BOX + 0.06;
  const settle = (from: number) => {
    if (rows.length - 1 !== held || row.box || x < from) return;
    row.box = x + box / 2;
    x += box;
  };
  // Spare room at the end of a shelf goes to a few jackets, facing out. This
  // year keeps its gap for the books to come.
  const wide = (list: Volume[]) => list.reduce((n, b) => n + b.w + 0.02, 0.3);
  const out: Volume[] = [];
  if (!current && inner > 6)
    while (
      out.length < 3 && sized.length > 1 &&
      wide(sized) + [...out, sized.at(-1)!].reduce((n, b) => n + b.d + 0.22, held ? 0 : box) < inner - 0.1
    )
      out.unshift(sized.splice(out.length ? Math.floor(sized.length / 2) : -1, 1)[0]);
  const pile = inner > 6 && sized.length > 7 && Number(label) % 8 === 4
    ? sized.splice(-3).sort((a, b) => b.h - a.h) : [];
  // The first volume of a series looks ahead, so the set stays together.
  const starts = new Map(sets.filter((set) => set.length > 1)
    .map((set) => [set[0], wide(set.map(measure)) - 0.3]));
  // A shelf ends early rather than leave one or two books alone on the next.
  const room = inner - 0.28, books = sized.reduce((n, b) => n + b.w + 0.012, 0);
  const full = books + (held >= 0 && held < Math.ceil(books / room) ? box : 0), count = Math.ceil(full / room);
  const limit = count > 1 && full - (count - 1) * room < room * 0.35 && !starts.size ? 0.16 + full / count + 0.35 : inner - 0.12;
  sized.forEach((b, i) => {
    const run = starts.get(b.book) ?? 0;
    settle(0.16 + Math.min(books, room - box) / 2);
    if (x + b.w > limit || (x > 1 && run < inner - 0.3 && x + run > inner - 0.12)) next();
    const last = i === sized.length - 1 && !pile.length && !out.length;
    const lean = last && x + 1 < inner ? 0.13 : 0;
    row.items.push({ ...b, x: x + b.w / 2 + (lean ? b.h * Math.sin(lean) * 0.5 + 0.05 : 0), y: 0, lean });
    x += b.w + 0.012;
  });
  if (rows.length - 1 === held && !row.box) x = Math.max(x, (inner - box) / 2);
  settle(0);
  // The pile needs room beside the jackets that face out.
  if (pile.length && x + 2.8 + out.reduce((n, b) => n + b.d, 0) < inner) {
    let y = 0;
    x += 0.2;
    for (const b of pile) {
      row.items.push({ ...b, flat: true, x: x + b.h + hash(b.book.title) * 0.12, y });
      y += b.w + 0.006;
    }
    x += 2.5;
  } else for (const b of pile) {
    // No room to lie down. They stand with the others.
    if (x + b.w > inner - 0.12) next();
    row.items.push({ ...b, x: x + b.w / 2, y: 0 });
    x += b.w + 0.012;
  }
  const spare = (inner - 0.1 - x - out.reduce((n, b) => n + b.d, 0)) / (out.length + 1);
  for (const b of out) {
    x += Math.min(spare, 0.5);
    row.items.push({ ...b, face: true, x, y: 0 });
    x += b.d;
  }
  row.end = x;
  return rows;
}

// What he is reading stands under the lamp, jackets out.
function nightstand(): Bedside[] {
  const books = reading.map((book) => {
    const { w, h, d } = measure(book), shape = d / h, tall = Math.min(1.84, 1.26 / shape);
    return { book, w: w * 0.9, h: tall, d: shape * tall };
  });
  const room = 3.62, sum = books.reduce((n, b) => n + b.d, 0);
  const step = books.length > 1 ? Math.min(0.1, (room - sum) / (books.length - 1)) : 0;
  const order = books.length === 3 ? [1, 0, 2] : books.map((_, i) => i);
  let x = -1.34 + Math.max(0, room - sum) / 2;
  return order.map((n, k) => {
    const b = books[n], left = x;
    x += b.d + step;
    return { ...b, n, x: left, z: n === 0 ? 0.3 : 0.08 - k * 0.05, rect: [left, b.h, b.d, b.h] };
  });
}

// How many shelves to a case, how many of the first case stay clear of the
// nightstand, and how far one case stands from the next.
export function arrange(inner: number, high: number, lead: number, apart: number): Plan {
  const rows: Row[] = [], boards = (i: number) => -(i + 1) * PITCH + BOARD;
  log.forEach((section, i) => rows.push(...shelve(section, inner, i === 0, (lead > 1 ? 1 : -1) - rows.length)));
  const rowY = rows.map((_, i) => boards(i));
  const shelves = rows.map((row, i): Shelf => ({
    ...row,
    items: row.items.map((it) => {
      const y = rowY[i], slope = it.lean ? it.h * Math.sin(it.lean) : 0;
      const rect: Rect = it.flat ? [it.x - it.h, y + it.y + it.w, it.h, it.w]
        : it.face ? [it.x, y + it.h, it.d, it.h]
        : [it.x - it.w / 2 - slope, y + it.h, it.w + slope, it.h];
      return { ...it, row: i, rect };
    }),
  }));
  const bays: Bay[] = [];
  for (let from = 0, k = 0; from < rows.length; k++) {
    const to = Math.min(rows.length, from + (k ? high : lead));
    bays.push({ from, to, x: k * apart, y: from * PITCH });
    from = to;
  }
  // On a phone the box stands on the empty shelf behind the lamp.
  const nook = { x: (lead > 1 && rows[1]?.box) || inner - BOX / 2 - 0.1, y: boards(1) };
  return { inner, shelves, bays, rowY, bedside: nightstand(), nook };
}
// The square frame of the cat, which fills three quarters of its width.
export const catSize = (inner: number) => (inner > 8 ? 4.6 : inner > 6 ? 3.8 : 3.2);

/* The lens. A pose gives the pixels in one unit on the shelf plane, and the
   point of that plane in the middle of the view. */
export class Lens {
  w = 1;
  h = 1;
  tall = false;
  inner = 8.85;
  high = 3; // Shelves in one case.
  lead = 3; // Shelves with books in the first one.
  apart = 15.7; // From one case to the next on the wall.
  ppu = 100;
  x = 0;
  y = 0;
  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.tall = w < 760 || w / h < 0.9;
    this.inner = w < 560 ? 4.35 : this.tall ? 6.6 : 8.85;
    // Three shelves, or two if a third would make the books much smaller.
    this.high = 3;
    if (this.fit(3) < this.fit(2) * (this.tall ? 0.7 : 0.76)) this.high = 2;
    this.lead = this.tall ? 1 : this.high;
    this.apart = this.tall ? this.inner + 1.15 : 15.7;
  }
  // Pixels in one unit when a case with this many shelves fills the view.
  private fit(high: number) {
    const { w, h, inner } = this;
    if (!this.tall) return Math.min(w / 15.9, h / (high * 2.8 + 1.6));
    return Math.min(w / (inner + 0.4), (h * 0.85 - 78) / (high * PITCH + 0.2));
  }
  get distance() {
    return this.h / this.ppu / 2 / Math.tan((FOV * Math.PI) / 360);
  }
  // The homepage, at one case or on the way between two. The first one has
  // the bed and the nightstand to its left, or in front of it on a phone.
  home(at = 0): Pose {
    const { w, h, inner, high } = this, x = at * this.apart, first = clamp(at, 0, 1);
    if (this.tall) {
      const here = Math.min(w / (inner + 0.4), h / 9.6), next = this.fit(high);
      const ppu = here * (next / here) ** first;
      return { ppu, x: x + inner / 2, y: 0.16 + (h * 0.15 - h / 2) / ppu };
    }
    const ppu = this.fit(high), spare = w / ppu - 15.9;
    return { ppu, x: x - 6.95 + (w / ppu) / 2 - first * spare / 2, y: 0.62 - h / ppu / 2 };
  }
  toWorld(x: number, y: number) {
    return [(x - this.w / 2) / this.ppu + this.x, (this.h / 2 - y) / this.ppu + this.y] as const;
  }
  toScreen(x: number, y: number, z = 0) {
    const k = this.distance / (this.distance - z);
    return [(x - this.x) * this.ppu * k + this.w / 2, this.h / 2 - (y - this.y) * this.ppu * k] as const;
  }
}
