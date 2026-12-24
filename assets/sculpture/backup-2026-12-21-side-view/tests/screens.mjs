import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
const base = process.env.TEST_URL || 'http://127.0.0.1:4321';
const out = '.impeccable/review/';
const [tag = 'check', url = '/', ...sizes] = process.argv.slice(2);
if (!/^[\w-]+$/.test(tag) || !url.startsWith('/') || url.startsWith('//')) throw Error('Expected local screenshot target');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking']
});
try {
  await Promise.all((sizes.length ? sizes : ['1586x992', '390x844']).map(async (size) => {
    const [width, height] = size.split('x').map(Number);
    const page = await browser.newPage({ viewport: { width, height },
      hasTouch: width < 768, isMobile: width < 768, deviceScaleFactor: 1,
      reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference',
      javaScriptEnabled: !process.env.NOJS });
    page.on('pageerror', e => console.error('pageerror',e.message));
    page.on('console', m => { if(['error','warning'].includes(m.type())) console.log(m.type(),m.text().slice(0,350)); });
    page.on('response', r => {if(r.status() >= 400) console.error(r.status(), r.url());});
    const response = await page.goto(base + url, {waitUntil: 'load'});
    await page.evaluate(() => document.fonts.ready);
    if (process.env.THREE) {
      await page.waitForSelector('[data-renderer="three"]', { timeout: 20000 });
      await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
    }
    if (process.env.SCROLL_TO) await page.locator(process.env.SCROLL_TO).first().evaluate(el => el.scrollIntoView({block:'start'}));
    if (process.env.SCROLL_FRACTION) await page.evaluate(f => window.scrollTo(0, innerHeight * f), Number(process.env.SCROLL_FRACTION));
    if (process.env.CLICK) await page.locator(process.env.CLICK).first().click();
    await page.waitForTimeout(Number(process.env.SETTLE || 550));
    const path = out + tag + '-' + size + '.png';
    console.log(path, response.status(), await page.title(), await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth-innerWidth,
      height: document.documentElement.scrollHeight,
      scene: document.querySelector('.opening')?.getAttribute('data-renderer'),
    })));
    await page.screenshot({ path, fullPage: !!process.env.FULL });
    await page.close();
  }));
} finally { await browser.close(); }
