// Build non-WebGL views by photographing the actual sculpture, at rest.
// Run on the built site after changing a material or a page profile.
import { launch } from '../tests/chrome.mjs';
import { serve } from '../tests/serve.mjs';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const server = process.env.TEST_URL ? null : await serve();
const base = server?.base ?? process.env.TEST_URL;
const browser = await launch('--enable-unsafe-swiftshader');
await mkdir('.impeccable/review', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1586, height: 1100 } });
  page.on('pageerror', console.error);
  page.on('console', event => { if (['warning','error'].includes(event.type())) console.warn(event.text()); });
  const crop = `
    :root { --header: 100px; }
    .sculpture { width:1586px; height:992px; top:0; left:0; transform:none; }
    .display-name,.subjects,.introduction { visibility:hidden; }
  `;
  const sculpture = page.locator('.sculpture canvas');
  const renders = new Map();
  for (const id of ['audiosweep','music','attention']) {
    await page.goto(base + '/?subject='+id);
    await page.addStyleTag({ content: crop });
    await page.locator('[data-renderer=three][data-subject='+id+'] canvas').waitFor();
    await page.waitForFunction(()=>document.querySelector('canvas').width===1586);
    renders.set(id, await sculpture.screenshot({ path: '.impeccable/review/still-' + id + '.png' }));
  }
  for (const [id, source] of renders) {
    const result = await sharp(source).webp({ quality: 92, effort: 6, smartSubsample: true })
      .toFile('public/art/' + id + '.webp');
    if (result.width !== 1586 || result.height !== 992) throw Error('Wrong camera framing');
    if (id === 'audiosweep') await sharp(source).resize(1000).webp({ quality: 90, effort: 6 })
      .toFile('public/art/audiosweep-small.webp');
    console.log(id, result.width, result.height, Math.round(result.size/1024), 'KB');
  }
} finally { await browser.close(); server?.close(); }
