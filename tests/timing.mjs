// Observe a first visit with Chrome's native clock. Run after npm run build.
// Keep this outside the pass/fail suite. Sleep, other tabs, graphics drivers
// and the display refresh rate can all change the measured intervals.
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';

const { base, close } = await serve();
const browser = await launch('--enable-unsafe-swiftshader');
try {
  for (const [width, height] of [[1440, 900], [390, 844], [1440, 900]]) {
    const phone = width < 640;
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
      deviceScaleFactor: phone ? 2 : 1,
    });
    await page.addInitScript(() => {
      const frames = window.assemblyFrames = { draws: [], ticks: 0, waiting: 0 };
      const gl = WebGL2RenderingContext.prototype;
      const submit = gl.drawElements;
      gl.drawElements = function (...args) {
        if (document.documentElement.dataset.assembly === 'flying') frames.draws.push(performance.now());
        return submit.apply(this, args);
      };
      const ready = gl.clientWaitSync;
      gl.clientWaitSync = function (...args) {
        const result = ready.apply(this, args);
        if (result === this.TIMEOUT_EXPIRED) frames.waiting++;
        return result;
      };
      function sample(t) {
        const stage = document.documentElement?.dataset.assembly;
        if (stage === 'flying') {
          frames.start ??= t;
          frames.ticks++;
        } else if (frames.start) {
          frames.end = t;
          return;
        }
        requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    await page.goto(base + '/');
    await page.waitForFunction(() => document.querySelector('.opening:is([data-renderer="three"],[data-renderer="still"])') &&
      !document.documentElement.hasAttribute('data-assembly'));
    await page.waitForTimeout(250);
    const { draws, ticks, waiting, start, end, renderer, paint } = await page.evaluate(() => ({
      ...window.assemblyFrames,
      renderer: document.querySelector('.opening').dataset.renderer,
      paint: performance.getEntriesByName('first-paint')[0]?.startTime,
    }));
    const gaps = draws.slice(1).map((t, i) => t - draws[i]).sort((a, b) => a - b);
    const ms = v => Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
    console.log(width, height, renderer, {
      firstPaintMs: ms(paint), flightStartMs: ms(start), durationMs: ms(end - start),
      draws: draws.length, ticks, gpuWaits: waiting,
      medianMs: ms(gaps[Math.floor(gaps.length / 2)]),
      p90Ms: ms(gaps[Math.floor(gaps.length * .9)]), maxGapMs: ms(gaps.at(-1)),
    });
    await page.close();
  }
} finally {
  await browser.close();
  close();
}
