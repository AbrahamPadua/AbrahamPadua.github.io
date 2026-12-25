// Trace the light on the resting sculpture, draw the paper fibres and pack
// both for the browser. Run after any change to assets/sculpture/relief.bin. Needs
// Python with NumPy, and Blender 5.3 on the path or in BLENDER. Takes about
// ten minutes without a graphics card.
//
//   node scripts/light-paper.mjs
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const run = (file, ...args) => execFileSync(file, args, { stdio: 'inherit' });
run(process.execPath, '--experimental-strip-types', 'scripts/studio.mjs');
run(process.env.BLENDER || 'blender', '--background', '--factory-startup', '--python-exit-code', '1',
  '--python', 'scripts/light_paper.py', '--', process.env.SAMPLES || '96');
const raw = { width: 181 * 6, height: 129 * 3 * 2, channels: 1 };
const { size } = await sharp(await readFile('.impeccable/build/light.raw'), { raw })
  .webp({ quality: 90, effort: 6 })
  .toFile('public/art/light.webp');
run('python', 'scripts/fibre.py');
await sharp(await readFile('.impeccable/build/fibre.raw'), { raw: { width: 256, height: 256, channels: 1 } })
  .webp({ quality: 72, effort: 6 })
  .toFile('public/art/fibre.webp');
console.log('Light for 181 sheets in', Math.round(size / 1024), 'KB');
