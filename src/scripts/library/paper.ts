// Everything printed on paper: grain, spines, jackets and wrappers.
import type { Book } from '../../content/books';
import { covers } from '../../content/covers';
import { ATLAS, patches, type Cell } from './atlas';
import { hash, type Volume } from './layout';

export interface Sheet {
  canvas: HTMLCanvasElement;
  spines: Map<Volume, Cell>;
  stock: Map<string, Cell>;
  leaves: Cell;
}
export interface Prints { canvas: HTMLCanvasElement; fronts: Map<string, Cell> }

const serif = '"Newsreader Variable"', sans = '"Geist Variable"';
export const lettering = [`480 40px ${serif}`, `italic 470 40px ${serif}`, `620 40px ${sans}`];

// A fixed seed. The same shelf then has the same grain on both pages.
export function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function sheet(width: number, height: number, read = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d', { willReadFrequently: read })!] as const;
}
export function grain(w: number, h: number, tone = 128, amount = 26, fibers = 1) {
  const [canvas, g] = sheet(w, h), random = dice(w * 7 + tone);
  const noise = g.createImageData(w, h);
  for (let i = 0; i < noise.data.length; i += 4) {
    const v = tone + (random() - 0.5) * amount;
    noise.data.set([v, v, v, 255], i);
  }
  g.putImageData(noise, 0, 0);
  g.lineWidth = 0.8;
  for (let i = 0; i < ((w * h) / 900) * fibers; i++) {
    const x = random() * w, y = random() * h, a = random() * 6.3, l = 3 + random() * 9;
    g.strokeStyle = random() < 0.5 ? '#ffffff20' : '#00000020';
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(a) * l, y + Math.sin(a) * l,
      x + Math.cos(a + 0.6) * l * 1.6, y + Math.sin(a + 0.6) * l * 1.6
    );
    g.stroke();
  }
  return canvas;
}

// Plain wrappers for books without a jacket on file.
const wrappers = [['#ebe5d6', '#1a1815'], ['#b3ac9f', '#171512'], ['#b59d7c', '#1a120a'], ['#2b2825', '#efe9db']];
export function colors(book: Book) {
  const cover = covers[book.slug];
  return cover ? [cover.spine, cover.ink]
    : wrappers[[0, 0, 1, 2, 0, 3, 1, 2][Math.floor(hash(book.title + 'w') * 8)]];
}
const firstAuthor = (book: Book) => book.author.split(/, | and /)[0].trim();

/* Both sheets are printed a book at a time, so the first printing can give
   way to scrolling. */
export function* printSpines(items: Volume[], unit: number): Generator<void, Sheet> {
  // Pack every spine at its real proportions, then blank stock for the boards.
  const spines = new Map<Volume, Cell>(), cell = Math.ceil(2.5 * unit);
  let x = 4, y = 4;
  for (const it of items) {
    const w = Math.round(it.w * unit), h = Math.round(it.h * unit);
    if (x + w + 4 > ATLAS) {
      x = 4;
      y += cell + 6;
    }
    spines.set(it, [x, y, w, h]);
    x += w + 6;
  }
  // One blank swatch per color, for the back and the edges of the boards.
  const tall = y + cell, swatches = patches(items.map(({ book }) => colors(book)[0]), tall + 8);
  const height = Math.max(...[...swatches.values()].map(([, top, , h]) => top + h)) + 10, random = dice(5);
  const [canvas, g] = sheet(ATLAS, height);
  g.fillStyle = '#000';
  g.fillRect(0, 0, ATLAS, height);
  const leaves: Cell = [8, tall + 14, 200, 70];
  g.fillStyle = '#e6dcc6';
  g.fillRect(2, tall + 8, 212, 82);
  for (let i = 0; i < 212; i += 2) {
    g.fillStyle = `rgba(70,52,30,${0.05 + random() * 0.3})`;
    g.fillRect(2 + i, tall + 8, 1, 82);
  }
  const stock = new Map<string, Cell>();
  for (const [color, [left, top, w, h]] of swatches) {
    g.fillStyle = color;
    g.fillRect(left, top, w, h);
    stock.set(color, [left + 6, top + 6, w - 12, h - 12]);
  }
  for (const [it, place] of spines) {
    spine(g, it, place, unit);
    yield;
  }
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.5;
  const noise = grain(512, 512);
  yield;
  for (let i = 0; i < ATLAS; i += 512)
    for (let j = 0; j < height; j += 512) g.drawImage(noise, i, j);
  return { canvas, spines, stock, leaves };
}

// The sheet of jackets is already at the width they are printed.
export function* printJackets(items: Volume[], art: CanvasImageSource | null, width: number): Generator<void, Prints> {
  const fronts = new Map<string, Cell>(), height = Math.round(width * 1.56);
  const per = Math.floor(ATLAS / (width + 6));
  const books = [...new Map(items.map(({ book }) => [book.slug, book])).values()];
  const [canvas, g] = sheet(ATLAS, Math.ceil(books.length / per) * (height + 6) + 6);
  let paper: HTMLCanvasElement | undefined;
  for (const [n, book] of books.entries()) {
    const x = 4 + (n % per) * (width + 6), y = 4 + Math.floor(n / per) * (height + 6);
    const cover = covers[book.slug];
    fronts.set(book.slug, [x, y, width, height]);
    if (cover && art) {
      const [left, top, w, h] = cover.sheet.map((side) => Math.round((side * width) / cover.sheet[2]));
      g.drawImage(art, left, top, w, h, x, y, width, height);
    }
    else wrapper(g, book, x, y, width, height, (paper ??= grain(512, 800)));
    yield;
  }
  return { canvas, fronts };
}

// The title lettered on plain paper, until the real jacket is on file.
function wrapper(g: CanvasRenderingContext2D, book: Book, x: number, y: number, w: number, h: number, paper: HTMLCanvasElement) {
  const [cover, ink] = colors(book), room = w * 0.8;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = cover;
  g.fillRect(x, y, w, h);
  g.fillStyle = ink;
  g.textBaseline = 'alphabetic';
  let px = w * 0.2, lines = [''];
  for (; px > w * 0.07; px--) {
    g.font = `430 ${px}px ${serif}`;
    lines = [''];
    for (const word of book.spine.split(' ')) {
      const longer = (lines.at(-1) + ' ' + word).trim();
      if (g.measureText(longer).width > room && lines.at(-1)) lines.push(word);
      else lines[lines.length - 1] = longer;
    }
    if (lines.length <= 5 && lines.every((line) => g.measureText(line).width <= room)) break;
  }
  lines.forEach((line, i) => g.fillText(line, x + w * 0.1, y + h * 0.1 + px * 0.8 + i * px * 0.98));
  fit(g, firstAuthor(book), (s) => `450 ${s}px ${sans}`, w * 0.062, room);
  g.fillText(firstAuthor(book), x + w * 0.1, y + h * 0.93);
  g.globalCompositeOperation = 'overlay';
  g.globalAlpha = 0.5;
  g.drawImage(paper, x, y, w, h);
  g.restore();
}

function fit(g: CanvasRenderingContext2D, text: string, face: (px: number) => string, start: number, room: number) {
  // Width grows nearly in proportion to size. The second pass takes up the
  // difference left by optical sizing.
  let px = start;
  for (let pass = 0; pass < 2; pass++) {
    g.font = face(px);
    px = Math.max(10, px * Math.min(1, room / g.measureText(text).width));
  }
  g.font = face(px);
  return px;
}
function spine(g: CanvasRenderingContext2D, it: Volume, [x, y, w, h]: Cell, unit: number) {
  const { book } = it, [cover, ink] = colors(book), style = Math.floor(hash(book.author) * 4);
  g.save();
  g.beginPath();
  g.rect(x - 2, y - 2, w + 4, h + 4);
  g.clip();
  g.fillStyle = cover;
  g.fillRect(x - 2, y - 2, w + 4, h + 4);
  // Read from head to tail.
  g.translate(x + w / 2, y);
  g.rotate(Math.PI / 2);
  g.fillStyle = g.strokeStyle = ink;
  g.textBaseline = 'alphabetic';
  const face = [
    (s: number) => `480 ${s}px ${serif}`, (s: number) => `620 ${s}px ${sans}`,
    (s: number) => `italic 470 ${s}px ${serif}`, (s: number) => `500 ${s}px ${sans}`,
  ][style];
  const pad = unit * 0.13, inside = h - pad * 2;
  const surname = firstAuthor(book).split(' ').at(-1)!, small = Math.min(unit * 0.088, w * 0.3);
  g.font = `450 ${small}px ${sans}`;
  const by = g.measureText(surname).width, room = inside - by - unit * 0.16;
  // A long title takes two lines when the spine is wide enough to hold them.
  const words = book.spine.split(' ');
  const one = fit(g, book.spine, face, Math.min(w * 0.6, unit * 0.235), room);
  let px = one, lines = [book.spine];
  if (words.length > 2 && w > unit * 0.27) {
    let best = { size: 0, pair: lines, long: 0 };
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const size = Math.min(...pair.map((t) => fit(g, t, face, Math.min(w * 0.39, unit * 0.2), room)));
      g.font = face(size);
      const long = Math.max(...pair.map((t) => g.measureText(t).width));
      if (size > best.size + 0.5 || (size > best.size - 0.5 && long < best.long)) best = { size, pair, long };
    }
    if (best.size > one * 0.98) {
      px = best.size;
      lines = best.pair;
    }
  }
  g.font = face(px);
  const cap = px * (style % 2 ? 0.7 : 0.64), lead = px * 1.06;
  lines.forEach((line, i) => g.fillText(line, pad, cap / 2 + (i - (lines.length - 1) / 2) * lead));
  g.font = `450 ${small}px ${sans}`;
  g.globalAlpha = 0.86;
  g.fillText(surname, h - pad - by, small * 0.35);
  g.globalAlpha = 0.6;
  g.lineWidth = Math.max(1, unit * 0.006);
  if (style === 0 || style === 3)
    for (const at of [pad * 0.55, h - pad * 0.55]) {
      g.beginPath();
      g.moveTo(at, -w * 0.5);
      g.lineTo(at, w * 0.5);
      g.stroke();
    }
  g.restore();
}
