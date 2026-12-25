// Photograph the nightstand for visits without motion, WebGL or scripting.
// Run on the built site after changing the books by the lamp, their jackets
// or the scene.
import { launch } from '../tests/chrome.mjs';
import { serve } from '../tests/serve.mjs';
import sharp from 'sharp';
const server = await serve();
const browser = await launch('--enable-unsafe-swiftshader');
try {
  for (const [name, width, height, scale, out] of [['night', 1600, 1200, 1, 1600], ['night-small', 390, 844, 2, 780]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: scale > 1, isMobile: scale > 1 });
    page.on('pageerror', console.error);
    // Without the last photograph the room opens in the dark and wakes its lamp.
    await page.route('**/art/night*', (route) => route.abort());
    await page.goto(server.base + '/#library');
    await page.addStyleTag({ content: '.library > h2, .night-foot { visibility: hidden; }' });
    await page.locator('.library[data-stage=ready]').waitFor({ timeout: 60000 });
    // Let the lamp wake and the torch finish its look along the shelf.
    await page.waitForTimeout(9000);
    const result = await sharp(await page.locator('.night-view').screenshot()).resize(out)
      .webp({ quality: 88, effort: 6, smartSubsample: true }).toFile('public/art/' + name + '.webp');
    console.log(name, result.width, result.height, Math.round(result.size / 1024), 'KB');
    await page.close();
  }
} finally { await browser.close(); server.close(); }
