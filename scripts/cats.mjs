// Render Pierre and Tommy in Blender and pack their frames for the site.
//   node scripts/cats.mjs [pierre|tommy] [--pack] [--draft]
// Set BLENDER to its executable. --pack uses the frames already in .cache/cats.
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const flags = process.argv.slice(2), who = ['pierre', 'tommy'].filter((name) => flags.includes(name) || !flags.some((f) => !f.startsWith('-')));
const blender = process.env.BLENDER || 'blender', count = (name, n) => Array.from({ length: n }, (_, i) => name + i);
// The site mirrors Pierre when he faces left, and his two sides are not alike.
// So every frame in profile has a second one with the coat of his left side.
const sides = [...count('leap-', 8), 'crouch', 'watch', ...count('turn-', 2)];
const sheets = {
  pierre: { CELL: 400, columns: 4, top: 0, height: 400, names: [...sides, ...sides.map((name) => name + '-left'), ...count('bust-', 8)] },
  // Tommy is larger on the page, so his cells are too.
  tommy: { CELL: 600, columns: 3, top: 150, height: 390, names: count('lie-', 11) },
};
const run = (name, out) => new Promise((resolve, reject) => {
  const quality = flags.includes('--draft') ? ['--samples', '16', '--detail', '0.35'] : ['--samples', '40', '--detail', '0.8', '--scale', '1.5'];
  const job = spawn(blender, ['-b', '--factory-startup', '-P', 'scripts/cats.py', '--', name, out, ...quality], { stdio: ['ignore', 'inherit', 'inherit'] });
  job.on('error', reject).on('exit', (code) => (code ? reject(Error('Blender stopped with ' + code)) : resolve()));
});

for (const name of who) {
  const out = `.cache/cats/${name}/`, { CELL, columns, top, height, names } = sheets[name];
  await mkdir(out, { recursive: true });
  if (!flags.includes('--pack')) await run(name, out);
  const found = Object.assign({}, ...await Promise.all((await readdir(out)).filter((file) => file.endsWith('.json')).map(async (file) => JSON.parse(await readFile(out + file)))));
  const cells = await Promise.all(names.map(async (frame, i) => {
    const cell = await sharp(out + frame + '.png').resize(CELL, CELL, { kernel: 'lanczos3' })
      .extract({ left: 0, top, width: CELL, height })
      // Deeper blacks and a cleaner white than the soft light gives.
      .ensureAlpha().linear([1.25, 1.25, 1.25, 1], [-24, -24, -24, 0]).raw().toBuffer();
    // Fur that touches the side of its cell would be cut off, or show up in the next one.
    // The chest in the box goes on below the picture.
    for (let y = 0; y < height; y++)
      for (const x of [0, CELL - 1])
        if (cell[(y * CELL + x) * 4 + 3] > 40 && !(frame.startsWith('bust') && y > height * 0.6)) throw Error(`${name} ${frame} touches the side of its cell`);
    for (let x = 0; x < CELL; x++) if (cell[x * 4 + 3] > 40) throw Error(`${name} ${frame} touches the top of its cell`);
    return { input: cell, raw: { width: CELL, height, channels: 4 }, left: (i % columns) * CELL, top: Math.floor(i / columns) * height };
  }));
  const { size } = await sharp({ create: { width: columns * CELL, height: Math.ceil(names.length / columns) * height, channels: 4, background: '#0000' } })
    .composite(cells).webp({ quality: 70, alphaQuality: 50, effort: 6, smartSubsample: true }).toFile(`public/art/${name}.webp`);
  console.log(name, names.length, 'frames,', Math.round(size / 1024), 'KB');
  if (name === 'pierre') await writeFile('src/scripts/library/frames.json', '[\n' + names.filter((frame) => !frame.endsWith('-left')).map((frame) => '  ' + JSON.stringify(found[frame])).join(',\n') + '\n]\n');
}
