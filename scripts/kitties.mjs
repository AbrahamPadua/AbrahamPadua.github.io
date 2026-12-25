// Draw the two cats: the Blender models, then a sprite sheet of each.
//   node scripts/kitties.mjs
// Needs Blender 5.3 on the path or in BLENDER. Takes a few minutes.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';

const CELL = 256, COLUMNS = 12, ROWS = 3;
const out = await mkdtemp(join(tmpdir(), 'kitties-'));
await Promise.all(['assets/kitties', 'public/kitties'].map((folder) => mkdir(folder, { recursive: true })));

async function draw(name) {
  const blender = spawn(process.env.BLENDER || 'blender', ['--background', '--factory-startup', '--python-exit-code', '1',
    '--python', 'scripts/kitties.py', '--', name, out], { stdio: ['ignore', 'ignore', 'inherit'] });
  const [code] = await once(blender, 'exit');
  if (code) throw Error(`Blender stopped with ${code} on ${name}`);
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, i) => ({
    input: join(out, `${name}-${String(i + 1).padStart(2, '0')}.png`),
    left: (i % COLUMNS) * CELL, top: Math.floor(i / COLUMNS) * CELL,
  }));
  // A cat that touches the edge of its cell would look cut off.
  for (const { input } of cells) {
    const { data } = await sharp(input).extractChannel('alpha').raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < CELL; i++)
      if (Math.max(data[i], data[(CELL - 1) * CELL + i], data[i * CELL], data[i * CELL + CELL - 1]) > 40) throw Error(`${input} is cropped`);
  }
  const { size } = await sharp({ create: { width: COLUMNS * CELL, height: ROWS * CELL, channels: 4, background: '#0000' } })
    .composite(cells).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(`public/kitties/${name}.webp`);
  console.log(`${name}.webp ${(size / 1024).toFixed(0)} KB`);
}
try {
  await Promise.all(['moustache', 'tuxedo'].map(draw));
} finally {
  await rm(out, { recursive: true, force: true });
}
