// Build non-WebGL views by photographing the actual sculpture, at rest.
// Run against a local Astro server after changing a material or a page profile.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const base = process.env.TEST_URL || 'http://127.0.0.1:4321';
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
await mkdir('.impeccable/review', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1586, height: 1100 } });
  page.on('pageerror', console.error);
  page.on('console', event => { if (['warning','error'].includes(event.type())) console.warn(event.text()); });
  await page.goto(base + '/');
  await page.waitForSelector('[data-renderer="three"]');
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-assembly'));
  await page.addStyleTag({ content: `
    :root { --header: 100px; }
    .sculpture { width:1586px; height:992px; top:0; left:0; transform:none; }
    .subjects,.introduction { visibility:hidden; }
  ` });
  const sculpture = page.locator('.sculpture canvas');
  const renders = new Map();
  for (const id of ['audiosweep','music','attention']) {
    if (id !== 'audiosweep') {
      await page.locator('[data-id='+id+'] .subject-name').evaluate(el => el.click());
      await page.waitForTimeout(390);
      await sculpture.screenshot({ path: '.impeccable/review/turn-' + id + '.png' });
    }
    await page.waitForTimeout(1300);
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
} finally { await browser.close(); }
