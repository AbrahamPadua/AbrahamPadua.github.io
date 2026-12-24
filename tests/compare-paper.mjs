// Photograph the live WebGL canvas beside the previous picture. Keep both
// at the same scale. The lower row shows an unscaled section of each.
// Pass a prior 1586 × 992 Chrome PNG to add a third column for review.
import { mkdir, readFile } from 'node:fs/promises';
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';

const server = await serve();
const browser = await launch('--enable-unsafe-swiftshader');
const prior = process.argv[2];
const path = '.impeccable/review/' + (prior ? 'grooves' : 'finish') + '.png';
try {
  const page = await browser.newPage({ viewport: { width: 1586, height: 1100 }, deviceScaleFactor: 1 });
  await page.goto(server.base + '/?subject=audiosweep');
  await page.addStyleTag({ content: `
    :root { --header: 100px; }
    .sculpture { width:1586px; height:992px; top:0; left:0; transform:none; }
    .display-name,.subjects,.introduction { visibility:hidden; }
  ` });
  const canvas = page.locator('[data-renderer=three] .sculpture canvas');
  await canvas.waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.querySelector('.sculpture canvas').width === 1586);
  const rendering = await canvas.screenshot();
  const reference = await readFile(new URL('../assets/plates/brain.webp', import.meta.url));
  const panels = [['Original picture', '1586 × 992', 'data:image/webp;base64,' + reference.toString('base64')]];
  if (prior) {
    panels.push(['Previous model', 'WebGL', 'data:image/png;base64,' + (await readFile(prior)).toString('base64')]);
    await page.setViewportSize({width: 1956, height: 1100});
  }
  panels.push(['Revised sculpture', 'Chrome  /  WebGL', 'data:image/png;base64,' + rendering.toString('base64')]);
  await page.evaluate(async (panels) => {
    const sheet = document.createElement('aside');
    sheet.id = 'proof';
    sheet.innerHTML = `
      <style>
      #proof { position: fixed; inset: 0; height: max-content; z-index: 9999; color: var(--paper);
        background: #000; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 32px; padding: 40px; }
      #proof figure { min-width: 0; }
      #proof figcaption { display: flex; justify-content: space-between; align-items: baseline;
        font: 410 31px/38px var(--sans); letter-spacing: -.03em; padding-bottom: 16px; border-bottom: 1px solid #494742; }
      #proof small { font: 400 15px/1 var(--mono); letter-spacing: normal; color: #c7c1b9; }
      #proof img { width: 100%; display: block; margin: 16px 0 28px; }
      #proof .detail { height: 388px; object-fit: none; object-position: -482px -268px; margin-bottom: 0; }
      #proof .fan { height: 336px; object-position: -770px -550px; }
      #proof .lower { margin-top: 28px; }
      #proof p { font: italic 380 25px/30px var(--serif); }
      </style>`;
    for (const [title, label, src] of panels) {
      const figure = document.createElement('figure');
      figure.innerHTML = `<figcaption>${title}<small>${label}</small></figcaption>
        <img alt=""><p>Diagonal ridge at actual size</p><img class="detail" alt="">`;
      if (panels.length === 3) {
        figure.insertAdjacentHTML('beforeend',
          '<p class="lower">Lower fan at actual size</p><img class="detail fan" alt="">');
      }
      for (const image of figure.querySelectorAll('img')) image.src = src;
      sheet.append(figure);
    }
    document.body.append(sheet);
    await Promise.all([...sheet.querySelectorAll('img')].map(image => image.decode()));
    await document.fonts.ready;
    if ([...sheet.querySelectorAll('img')].some(img => img.naturalWidth !== 1586 || img.naturalHeight !== 992)) {
      throw Error('Use the same 1586 × 992 plate camera for every panel');
    }
  }, panels);
  await mkdir('.impeccable/review', { recursive: true });
  await page.locator('#proof').screenshot({ path });
  console.log(path);
} finally {
  await browser.close();
  server.close();
}
