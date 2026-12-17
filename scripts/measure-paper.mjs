// Match the hand-made profiles to the silhouette and creases of the art plate.
// Only the mesh uses this small table of bounds and local relief. The colour
// texture and WebGL shaders are independent of this offline step.
import sharp from 'sharp';
import { writeFile } from 'node:fs/promises';
const { data: samples, info } = await sharp('assets/plates/paper.png')
  .removeAlpha().greyscale().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
if (width !== 1586 || height !== 992) throw Error('Recalibrate the page profiles for this plate.');

const dx = 5, dy = 8;
const columns = Math.ceil(width / dx);
const rows = Math.ceil(height / dy);
const bounds = new Uint16Array(columns * 2);
const field = new Uint8Array(columns * rows);
const at = (x, y) => samples[y * width + x] ?? 0;

for (let i = 0; i < columns; i++) {
  const cx = i * dx;
  let top = height, bottom = 0;
  // Conservative bounds include the scalloped edge at the crown and stem.
  for (let x = Math.max(0, cx - 8); x <= Math.min(width - 1, cx + 8); x++) {
    let y = 0;
    while (at(x, y) < 16 && y < height) y++;
    top = Math.min(top, y);
    y = height - 1;
    while (at(x, y) < 16 && y > 0) y--;
    bottom = Math.max(bottom, y);
  }
  bounds[i * 2] = Math.max(0, top - 8);
  bounds[i * 2 + 1] = Math.min(height - 1, bottom + 8);
  for (let j = 0; j < rows; j++) {
    const cy = j * dy;
    let weight = 0, sum = 0;
    for (let y = -20; y <= 20; y += 3) for (let x = -20; x <= 20; x += 3) {
      const w = Math.exp(-(x * x + y * y) / 166);
      sum += at(cx + x, cy + y) * w;
      weight += w;
    }
    field[j * columns + i] = Math.round(sum / weight);
  }
}
const geometry = Buffer.concat([Buffer.from(bounds.buffer), Buffer.from(field.buffer)]);
await writeFile('public/art/relief.bin', geometry);
console.log(columns + ' profiles, ' + rows + ' relief samples each, ' + geometry.length + ' bytes');
