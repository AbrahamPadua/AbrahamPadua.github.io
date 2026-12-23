// Inspect the actual alpha channel, including the turned edges under the
// pointer. Surface shading and a very dark groove must never count as a hole.
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';
import assert from 'node:assert/strict';

const server = await serve();
const browser = await launch('--enable-unsafe-swiftshader');
try {
  const width = 1440, height = 900;
  const page = await browser.newPage({viewport: {width, height}});
  await page.addInitScript(() => {
    // The limits below are for the full mesh with smoothing, which the site skips on few cores.
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawElements;
    gl.drawElements = function (...args) {
      const result = draw.apply(this, args);
      if (!window.goal) return result;
      const program = this.getParameter(this.CURRENT_PROGRAM);
      const light = this.getUniformLocation(program, 'uLight');
      if (!light) return result;
      const [x, y] = this.getUniform(program, light);
      if (Math.hypot(x - window.goal.x, y - window.goal.y) > .003) return result;
      const w = this.drawingBufferWidth, h = this.drawingBufferHeight;
      const pixels = new Uint8Array(4 * w * h);
      this.readPixels(0, 0, w, h, this.RGBA, this.UNSIGNED_BYTE, pixels);

      // Flood-fill only the clear background connected to the frame.
      const queue = new Uint32Array(w * h);
      let k = 0, end = 0;
      function visit(i) {
        if (pixels[4*i+3] !== 0) return;
        pixels[4*i+3] = 1;
        queue[end++] = i;
      }
      for (let i=0; i<w; i++) { visit(i); visit(w*(h-1)+i); }
      for (let i=0; i<h; i++) { visit(i*w); visit((i+1)*w-1); }
      while (k < end) {
        const i = queue[k++];
        visit(i-1); visit(i+1); visit(i-w); visit(i+w);
        visit(i-w-1); visit(i-w+1); visit(i+w-1); visit(i+w+1);
      }
      let holes = 0;
      for (let i=3; i<pixels.length; i+=4) if (pixels[i]===0) holes++;
      // A gap open to the frame is not a hole, but at the front of the brain
      // it turns the first pages into a comb. Count what shows between them.
      const clear = (x, y) => pixels[4*(y*w+x)+3] < 2;
      const rows = [];
      for (let y=0; y<h; y++) {
        let x = 0;
        while (x<w && clear(x, y)) x++;
        if (x<w) rows.push([x, y]);
      }
      let comb = 0;
      for (const [x, y] of rows.slice(.4*rows.length|0, .8*rows.length|0))
        for (let i=x; i<x+.08*w; i++) if (clear(i, y)) comb++;
      window.sample = { w, h, holes, comb, outside: end, paper: w*h-end-holes };
      window.goal = null;
      return result;
    };
  });
  await page.goto(server.base + '/?subject=audiosweep');
  await page.locator('[data-renderer=three] canvas').waitFor({ timeout: 30000 });
  const samples = [], combs = [];
  for (const x of [2, width-2]) {
    for (const y of [height/2, 2, height-6]) {
      await page.evaluate(([x,y]) => {
        window.sample = null;
        window.goal = { x: 2*x/innerWidth-1, y: 2*y/innerHeight-1 };
      },[x,y]);
      await page.mouse.move(x,y);
      await page.waitForFunction(() => !!window.sample, null, { timeout: 10000 });
      const result = await page.evaluate(() => window.sample);
      const { w, h, holes, comb, paper, outside } = result;
      assert.ok(paper > w*h*.33 && outside > w*h*.1, 'Expected alpha outside the paper');
      samples.push(holes);
      combs.push(comb);
      console.log('Camera at', x, y, 'on', w, h, 'interior clear pixels', holes, 'between front pages', comb);
    }
  }
  // Allow subpixel corner coverage along thin cuts. On the old stack
  // the fully leftward pose revealed thousands of pixels of backdrop.
  assert.ok(Math.max(...samples) < 8, 'Through-holes in the binding');
  assert.ok(Math.max(...combs) < 40, 'The front pages stand apart');
} finally {
  await browser.close();
  server.close();
}
