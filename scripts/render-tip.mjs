// Capture the first bookmark from the live shader at its maximum startup
// travel. The moving crop is only needed while the WebGL context starts.
import { chromium } from 'playwright';
import sharp from 'sharp';
import { serve } from '../tests/serve.mjs';

const server = process.env.TEST_URL ? null : await serve();
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader','--disable-background-networking'],
});
try {
  const page = await browser.newPage({viewport:{ width:1690, height:1180 }});
  const now = Date.now();
  await page.clock.install({ time:new Date(now) });
  await page.clock.pauseAt(new Date(now+1000));
  await page.goto((server?.base ?? process.env.TEST_URL)+'/');
  await page.addStyleTag({content:'.arrival-tip {animation:none !important}'});
  const box = await page.locator('.arrival-tip').boundingBox();
  for (let i=0; i<185 && !await page.locator('[data-assembly=flying]').count(); i++) {
    await page.clock.runFor(8);
    await page.waitForTimeout(35);
  }
  if (!await page.locator('[data-assembly=flying]').count()) throw Error('WebGL never started');
  const png = await page.screenshot({clip:box});
  const { info } = await sharp(png).trim({background:'black',threshold:5}).toBuffer({resolveWithObject:true});
  console.log('Crop', box, 'ink extent', info.width, info.height, info.trimOffsetLeft, info.trimOffsetTop);
  if (info.width >= box.width || Math.abs(box.height-info.height)>4) throw Error('Recheck the tip crop');
  await sharp(png).webp({quality:95}).toFile('src/styles/arrival-tip.webp');
} finally {
  await browser.close();
  server?.close();
}
