// Photograph the live WebGL canvas. Keep these frames out of the public site.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const out = '.impeccable/review/';
const tag = process.argv[2] || 'motion';
const base = process.env.TEST_URL || 'http://127.0.0.1:4321';
const width = Number(process.argv[3] || 1366);
const height = Number(process.argv[4] || 850);
const mobile = width < 761;
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
await mkdir(out, {recursive:true});
try {
  const page = await browser.newPage({ viewport: {width, height}, deviceScaleFactor:1,
    hasTouch:mobile, isMobile:mobile, reducedMotion:'no-preference' });
  page.on('pageerror',console.error);
  page.on('console',m=>{ if (['error','warning'].includes(m.type())) console.log(m.type(),m.text().slice(0,400)); });
  await page.goto(base + (process.argv[5] || '/'));
  const canvas = page.locator('[data-renderer=three] canvas');
  await canvas.waitFor({timeout:20000});
  let start = Date.now();
  const capture = async (id, time) => {
    const remaining = start + time - Date.now();
    if (remaining > 0) await page.waitForTimeout(remaining);
    const t = Date.now() - start;
    await page.screenshot({path:out+tag+'-'+id+'.png'});
    console.log(id,t,Date.now()-start);
  };
  if (!process.env.QUICK) {
    await capture('begin',100);
    await capture('crest',990);
    await capture('middle',1480);
    await capture('tail',1960);
    await capture('rest',4050);
  } else await page.waitForTimeout(3900);
  start = Date.now();
  const move = (x,y) => mobile ? page.touchscreen.tap(x * width,y * height) : page.mouse.move(x * width,y * height);
  await move(.565,.393);
  await capture('open',290);
  await capture('mid-turn',580);
  await capture('pause',1120);
  if (!mobile) {
    await move(.748,.44);
    await capture('right',1720);
    await move(.343,.44);
    await capture('left',2370);
    await move(.04,.58);
  }
  await capture('released',mobile ? 1780 : 3220);
  await page.evaluate(()=>scrollTo(0,innerHeight*.305));
  await capture('scroll',mobile ? 2210 : 3810);
} finally { await browser.close(); }
