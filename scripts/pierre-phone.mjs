// Cuts Pierre's films down for a phone: only the frames his moves there use,
// more of them where he moves more, at the size a phone
// shows them. Reads public/art/pierre-*.webp and writes public/art/small-pierre-*.webp
// and src/scripts/library/pierre/phone.json.
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { createServer } from 'vite';

// Pixels to a film pixel, and how many pictures to keep.
const FILMS = {
  dash: [0.42, 30], out: [0.4, 36], turn: [0.4, 32], land: [0.4, 30], idle: [0.4, 40], peek: [0.34, 40], watch: [0.34, 27],
};
const art = new URL('../public/art/', import.meta.url), table = new URL('../src/scripts/library/pierre/phone.json', import.meta.url);
const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const load = (name) => vite.ssrLoadModule(`/src/scripts/library/${name}.ts`);
  const { CELLS, picture, pictures } = await load('pierre/films'), { small, facing } = await load('pierre/moves');
  const { createHouse } = await load('pierre/phone'), { Lens, arrange } = await load('layout');
  const lens = new Lens();
  lens.resize(390, 844);
  const house = createHouse(arrange(lens.inner, lens.high, lens.lead, lens.apart));
  const lists = [house.lead(0, 1), house.lead(1, 0), house.lead(2, 1), house.arrive(1, 2), house.arrive(2, 1), house.arrive(1, 0)].map(({ list }) => list);
  for (const name of ['blink', 'ear', 'tail', 'flinch']) lists.push(house.small(name, 1));
  lists.push(small.startle, small.emerge, Array.from({ length: 81 }, (_, i) => facing(i / 40 - 1)));

  const out = { columns: {}, pictures: {} };
  let bytes = 0, memory = 0;
  for (const [film, [scale, budget]] of Object.entries(FILMS)) {
    const used = [...new Set(lists.flat().filter((tick) => tick.film === film).map(({ f }) => picture(film, f)))].sort((a, b) => a - b);
    const { wide, tall, columns } = CELLS[film], { width, height } = await sharp(new URL(`pierre-${film}.webp`, art).pathname).metadata();
    const w = width / columns, h = height / Math.ceil(pictures[film].length / columns), cw = Math.round(wide * scale), ch = Math.round(tall * scale);
    const sheet = await sharp(new URL(`pierre-${film}.webp`, art).pathname).ensureAlpha().raw().toBuffer();
    const cells = await Promise.all(used.map((n) => sharp(sheet, { raw: { width, height, channels: 4 } })
      .extract({ left: (n % columns) * w, top: Math.floor(n / columns) * h, width: w, height: h }).resize(cw, ch, { fit: 'fill' }).raw().toBuffer()));
    // The block that changed the most, so that a blink counts as much as a step.
    const change = (a, b) => {
      let most = 0;
      for (let y = 0; y + 12 <= ch; y += 12) for (let x = 0; x + 12 <= cw; x += 12) {
        let sum = 0;
        for (let j = y; j < y + 12; j++) for (let i = x; i < x + 12; i++) {
          const at = (j * cw + i) * 4;
          sum += Math.abs(a[at + 1] * a[at + 3] - b[at + 1] * b[at + 3]) / 255 + Math.abs(a[at + 3] - b[at + 3]);
        }
        most = Math.max(most, sum / 144);
      }
      return most;
    };
    // The pictures that split all of the change into equal steps.
    const sums = [0];
    for (let i = 1; i < used.length; i++) sums.push(sums[i - 1] + change(cells[i - 1], cells[i]));
    const kept = [...new Set(Array.from({ length: budget }, (_, k) => sums.findIndex((sum) => sum >= (k / (budget - 1)) * sums.at(-1) - 1e-6)))];
    // The shape that wastes the least, within what every phone can hold.
    let across = 1, least = Infinity;
    for (let n = 1; n * cw <= 4096 && n <= kept.length; n++) {
      const rows = Math.ceil(kept.length / n), waste = n * rows + Math.abs(n * cw - rows * ch) / 4096;
      if (rows * ch <= 4096 && waste < least) [across, least] = [n, waste];
    }
    const size = { width: across * cw, height: Math.ceil(kept.length / across) * ch };
    const { size: file } = await sharp({ create: { ...size, channels: 4, background: '#0000' } })
      .composite(kept.map((i, k) => ({ input: cells[i], raw: { width: cw, height: ch, channels: 4 }, left: (k % across) * cw, top: Math.floor(k / across) * ch })))
      .webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(new URL(`small-pierre-${film}.webp`, art).pathname);
    out.columns[film] = across;
    out.pictures[film] = kept.map((i) => pictures[film][used[i]]);
    bytes += file;
    memory += size.width * size.height * 4;
    console.log(`${film}: ${kept.length} of ${pictures[film].length} pictures, ${size.width} by ${size.height}, ${Math.round(file / 1000)} KB`);
  }
  await writeFile(table, `{\n"columns":${JSON.stringify(out.columns)},\n"pictures":{\n${Object.entries(out.pictures).map(([film, list]) => `"${film}":${JSON.stringify(list)}`).join(',\n')}\n}\n}\n`);
  console.log(`Together ${(bytes / 1e6).toFixed(2)} MB to download and ${Math.round(memory / 1e6)} MB in graphics memory`);
} finally {
  await vite.close();
}
