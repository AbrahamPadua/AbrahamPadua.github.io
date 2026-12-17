// Local compression only. Originals and generation notes stay outside public/.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const dir = new URL('public/art/', root);
await mkdir(dir, { recursive: true });
const render = async (id, width, quality, suffix = '') => {
  const image = sharp(fileURLToPath(new URL('assets/plates/' + id + '.png', root)));
  const info = await image.resize({ width, withoutEnlargement: true }).webp({ quality, effort: 6, smartSubsample: true })
    .toFile(fileURLToPath(new URL(id + suffix + '.webp', dir)));
  console.log(id + suffix, info.width, info.height, Math.ceil(info.size / 1024) + ' KB');
};
await Promise.all([
  render('brain', 1586, 93), render('brain', 1000, 90, '-small'),
  render('paper', 1586, 94), render('leap', 1600, 86), render('gutter', 1024, 91),
  render('headphones', 1254, 88), render('maze', 1536, 87),
  render('headphones', 720, 83, '-small'), render('maze', 800, 84, '-small'),
]);
