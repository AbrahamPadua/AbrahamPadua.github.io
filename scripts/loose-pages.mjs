// Offline only. The loose sheets on the page are pages of the brain itself:
// this writes their outlines to src/styles/outlines.css and bakes their paper
// to public/art/stock.webp. Run it again after any change to the sections.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { tridentPage, utakPage } from '../src/scripts/sculpture/falling-leaf.ts';
import { unpackRelief } from '../src/scripts/sculpture/relief.ts';
import { cutLeaves } from '../src/scripts/sculpture/sections.ts';

const file = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
const pages = { '.leaf, .leaf-shade': utakPage, '.trident': tridentPage, '.note-sheet': 42 };

/** Each page as it looks once it is out of the binding. */
export async function outlines() {
  const { sheets, cutUV } = cutLeaves(await unpackRelief(await readFile(file('assets/sculpture/relief.bin'))), false);
  const rules = Object.entries(pages).map(([name, id]) => {
    const { base, ribs, segments } = sheets[id];
    const at = (row, rib) => {
      const n = 2 * (base + row * (ribs + 1) + rib);
      return [cutUV[n], cutUV[n + 1]].map((c) => +((c / 65535) * 100).toFixed(1) + '%').join(' ');
    };
    const edge = [];
    for (let rib = 0; rib < ribs; rib++) edge.push(at(0, rib));
    for (let row = 0; row < segments; row++) edge.push(at(row, ribs));
    for (let rib = ribs; rib > 0; rib--) edge.push(at(segments, rib));
    for (let row = segments; row > 0; row--) edge.push(at(row, 0));
    return `${name} { --outline: polygon(${edge.filter((p, i) => p !== edge[i - 1]).join(',')}); }\n`;
  });
  return '/* Written by scripts/loose-pages.mjs. */\n' + rules.join('');
}

// Fine fibre over a broad cloud, as on the sheets of the brain, and warmer
// where it is darker. Both layers repeat, so the tile has no seam.
async function stock() {
  const size = 1024;
  const { data, info } = await sharp(file('public/art/fibre.webp')).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const texel = (x, y) => data[(y % h) * w + (x % w)] / 255 - 0.5;
  const fibre = (x, y, repeat) => {
    const u = (x / size) * w * repeat, v = (y / size) * h * repeat;
    const a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
    return (texel(a, b) * (1 - f) + texel(a + 1, b) * f) * (1 - g) + (texel(a, b + 1) * (1 - f) + texel(a + 1, b + 1) * f) * g;
  };
  const pixels = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const light = Math.min(0.985, 0.905 * (1 + 0.2 * fibre(x, y, 4) + 0.17 * fibre(y, x, 1)));
      const warm = 0.008 + 0.25 * light ** 0.6 * (1 - light) ** 0.8;
      pixels.set([light, light - 0.52 * warm, light - warm].map((c) => Math.round(255 * c)), (y * size + x) * 3);
    }
  await sharp(pixels, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 55 }).toFile(file('public/art/stock.webp'));
  // The loader needs just one small sheet at first paint. Keep the same
  // fibre density as the 720 CSS pixel tile on a 432px wide page.
  await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
    .extract({ left: 0, top: 0, width: 614, height: 389 })
    .webp({ quality: 55 }).toFile(file('src/styles/note-stock.webp'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(file('src/styles/outlines.css'), await outlines());
  await stock();
}
