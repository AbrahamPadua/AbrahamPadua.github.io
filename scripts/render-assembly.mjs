// Photograph the real first pose in both orientations for the pre-WebGL paint.
// Run after npm run build whenever the free paper or initial camera changes.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { serve } from '../tests/serve.mjs';

const { base, close } = await serve();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
});
try {
  for (const portrait of [false, true]) {
    const viewport = portrait ? { width: 600, height: 1800 } : { width: 4096, height: 1024 };
    const page = await browser.newPage({ viewport, deviceScaleFactor: portrait ? 1.5 : 1 });
    const start = Date.now();
    await page.clock.install({ time: new Date(start) });
    await page.clock.pauseAt(new Date(start + 1500));
    await page.goto(base + '/');
    const ready = page.locator('[data-assembly=flying] [data-renderer=three] canvas');
    for (let tries = 0; tries < 240 && !(await ready.count()); tries++) {
      await page.clock.runFor(8);
      await page.waitForTimeout(30);
    }
    if (!(await ready.count())) throw Error('The first 3D pose was unavailable');
    const frame = await page.screenshot();
    const info = await sharp(frame)
      .resize(portrait ? 720 : 3072)
      .webp({ quality: 84, smartSubsample: true, effort: 6 })
      .toFile('public/art/assembly' + (portrait ? '-portrait' : '') + '.webp');
    console.log('First exposure', info.width, info.height, Math.round(info.size / 1024), 'KB');
    await page.close();
  }
} finally {
  await browser.close();
  close();
}
