// Capture the first bookmark from the live shader at its maximum startup
// travel. The moving crop is only needed while the WebGL context starts.
import { launch } from '../tests/chrome.mjs';
import sharp from 'sharp';
import { serve } from '../tests/serve.mjs';

const server = process.env.TEST_URL ? null : await serve();
const browser = await launch('--enable-unsafe-swiftshader');
try {
  const page = await browser.newPage({viewport:{ width:1690, height:1180 }});
  const now = Date.now();
  await page.clock.install({ time:new Date(now) });
  await page.clock.pauseAt(new Date(now+1000));
  await page.goto((server?.base ?? process.env.TEST_URL)+'/');
  await page.addStyleTag({content:'.arrival-tip {animation:none !important;transform:none !important} .masthead,.display-name,.introduction,.subjects {visibility:hidden}'});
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
  // The tip can hang in front of the name, so cut it out of the black. Red
  // stays above 200 across the ink and drops to zero over its soft edge.
  const { data, info: size } = await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true});
  const cut = Buffer.alloc(size.width*size.height*4);
  for (let from=0, to=0; from<data.length; from+=3, to+=4) {
    const cover = Math.min(1,data[from]/200);
    for (let c=0; c<3 && cover; c++) cut[to+c] = Math.min(255,Math.round(data[from+c]/cover));
    cut[to+3] = Math.round(255*cover);
  }
  await sharp(cut,{raw:{width:size.width,height:size.height,channels:4}}).webp({quality:95}).toFile('src/styles/arrival-tip.webp');
} finally {
  await browser.close();
  server?.close();
}
