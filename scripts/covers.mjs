// Prepare the jackets after changing src/content/books.ts.
//
//   npm run covers              find a jacket for any new book, then pack them all
//   npm run covers -- --offline pack only what is already in public/covers
//
// Each jacket is one file, public/covers/<slug>.jpg or <isbn>.jpg. A file
// that is already there is kept. To change an edition, replace the file and
// run this again. A book without one gets a plain paper wrapper.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { books } from '../src/content/books.ts';

const folder = new URL('../public/covers/', import.meta.url);
const output = new URL('../src/content/covers.json', import.meta.url);
const offline = process.argv.includes('--offline');
const headers = { 'User-Agent': 'abraham-padua-library/2.0 (abpadua@ucsd.edu)' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const words = text => new Set(text.normalize('NFKD').replace(/[\u0300-\u036f’'*…]/g, '').toLowerCase().match(/[a-z0-9]+/g));
const share = (a, b) => [...words(a)].filter(word => words(b).has(word)).length / Math.max(1, words(a).size);
const get = async url => {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    return response.ok ? response : null;
  } catch { return null; }
};
async function blank(data) {
  // A "cover coming soon" card is nearly all white and has no color. No real jacket here is both.
  const dots = await sharp(data).removeAlpha().toColorspace('srgb').resize(60, 90, { fit: 'fill' }).raw().toBuffer();
  let white = 0, color = 0;
  for (let i = 0; i < dots.length; i += 3) {
    const dot = dots.subarray(i, i + 3), low = Math.min(...dot), range = Math.max(...dot) - low;
    if (low > 215 && range < 12) white++;
    color = Math.max(color, range);
  }
  return white > 60 * 90 * .88 && color < 40;
}
async function picture(url) {
  // Refuse thumbnails, "no image" cards and anything not shaped like a book.
  const response = await get(url);
  if (!response) return null;
  const data = Buffer.from(await response.arrayBuffer());
  const info = await sharp(data).metadata().catch(() => null);
  const shape = info ? info.width / info.height : 0;
  const book = info?.width >= 180 && ((shape > .55 && shape < .86) || (shape > .95 && shape < 1.1));
  return book && !await blank(data) ? data : null;
}
async function find(book) {
  const library = 'https://covers.openlibrary.org/b/';
  if (book.isbn) {
    // Make sure the number belongs to this book before taking its jacket.
    const edition = await (await get('https://openlibrary.org/isbn/' + book.isbn + '.json'))?.json();
    if (edition?.title && share(book.title, edition.title + ' ' + (edition.subtitle ?? '')) < .5) {
      console.log('check    ' + book.isbn + ' is ' + edition.title + ', not ' + book.title);
      return null;
    }
    const jacket = await picture('https://images.penguinrandomhouse.com/cover/' + book.isbn)
      ?? await picture(library + 'isbn/' + book.isbn + '-L.jpg?default=false');
    if (jacket) return jacket;
  }
  const author = book.author.split(/, | and /)[0];
  const query = new URLSearchParams({ title: book.title.replace(/[…*]/g, ''), author, limit: '8', lang: 'en', fields: 'key,title,cover_i' });
  const works = (await (await get('https://openlibrary.org/search.json?' + query))?.json())?.docs ?? [];
  for (const work of works.filter(work => share(book.title, work.title) > .6).slice(0, 2)) {
    // The catalogue’s own favorite can be in any language, so it comes last.
    const list = (await (await get('https://openlibrary.org' + work.key + '/editions.json?limit=150'))?.json())?.entries ?? [];
    const english = list.filter(edition => edition.covers?.[0] > 0 && edition.languages?.some(language => language.key.endsWith('/eng')));
    for (const id of [...english.slice(0, 6).map(edition => edition.covers[0]), work.cover_i].filter(Boolean)) {
      const jacket = await picture(library + 'id/' + id + '-L.jpg?default=false');
      if (jacket) return jacket;
      await wait(250);
    }
  }
  return null;
}
async function colors(jacket, width, height) {
  // The commonest color along the bound edge, not the average. A real
  // color beats black or white when it is nearly as common.
  const strip = await sharp(jacket).removeAlpha().toColorspace('srgb')
    .extract({ left: Math.floor(width * .015), top: 0, width: Math.max(1, Math.round(width * .06)), height })
    .resize(12, 60, { fit: 'fill' }).raw().toBuffer();
  const bins = new Map();
  for (let i = 0; i < strip.length; i += 3) {
    const [r, g, b] = strip.subarray(i, i + 3);
    const key = (r >> 5) << 6 | (g >> 5) << 3 | b >> 5;
    const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
    bin.n++;
    [r, g, b].forEach((value, k) => { bin.sum[k] += value; });
    bins.set(key, bin);
  }
  const mean = bin => bin.sum.map(value => value / bin.n);
  const weight = bin => bin.n * (1 + 1.6 * (Math.max(...mean(bin)) - Math.min(...mean(bin))) / 255);
  const [r, g, b] = mean([...bins.values()].sort((a, b) => weight(b) - weight(a))[0]);
  const hex = '#' + [r, g, b].map(value => Math.round(value).toString(16).padStart(2, '0')).join('');
  return { spine: hex, ink: r * .3 + g * .59 + b * .11 > 120 ? '#161412' : '#f4efe4' };
}

// The size the shelf prints them at, and seven tenths of it for a phone.
const jacketSize = [300, 468], cell = [310, 480], perRow = 12, phone = .7;
const files = new Set(await readdir(folder)), covers = {}, layers = [], small = [], missing = [];
for (const book of books) {
  let name = [book.slug + '.jpg', book.slug + '.png', book.isbn + '.jpg'].find(file => files.has(file));
  if (!name && !offline) {
    const jacket = await find(book);
    if (jacket) {
      name = book.slug + '.jpg';
      await writeFile(new URL(name, folder), await sharp(jacket).jpeg({ quality: 90 }).toBuffer());
      console.log('found    ' + book.title);
    }
  }
  if (!name) { missing.push(book); continue; }
  const jacket = await readFile(new URL(name, folder));
  const { width, height } = await sharp(jacket).metadata();
  const [w, h] = jacketSize, n = layers.length;
  const x = n % perRow * cell[0], y = Math.floor(n / perRow) * cell[1];
  const print = async k => ({
    input: await sharp(jacket).resize(Math.round(w * k), Math.round(h * k), { fit: 'fill' }).png().toBuffer(),
    left: Math.round(x * k), top: Math.round(y * k),
  });
  layers.push(await print(1));
  small.push(await print(phone));
  covers[book.slug] = { src: '/covers/' + name, width, height, sheet: [x, y, w, h], ...await colors(jacket, width, height) };
}
const pack = async (name, prints, k) => {
  const [width, height] = [perRow * cell[0], Math.ceil(prints.length / perRow) * cell[1]].map(size => Math.round(size * k));
  const sheet = await sharp({ create: { width, height, channels: 3, background: '#000' } })
    .composite(prints).webp({ quality: 74, effort: 6, smartSubsample: true }).toBuffer();
  await writeFile(new URL(name, folder), sheet);
  return Math.round(sheet.length / 1024);
};
const sizes = [await pack('sheet.webp', layers, 1), await pack('sheet-small.webp', small, phone)];
await writeFile(output, '{\n' + Object.entries(covers).map(([slug, cover]) => '  ' + JSON.stringify(slug) + ': ' + JSON.stringify(cover)).join(',\n') + '\n}\n');
console.log(layers.length + ' of ' + books.length + ' jackets, ' + sizes.join(' and ') + ' KB sheets');
if (missing.length) console.log('No jacket yet, so a paper wrapper:\n' + missing.map(book => '  public/covers/' + book.slug + '.jpg').join('\n'));
