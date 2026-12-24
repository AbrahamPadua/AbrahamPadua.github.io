// Draw the exact same stack with and without the local bending force.
// The page now moves in the main shader. A separate overlay would hide
// whether one of its real triangles passes through the orange print.
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';
import assert from 'node:assert/strict';

const server = process.env.TEST_URL ? null : await serve();
const browser = await launch('--enable-unsafe-swiftshader');
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.clock.install();
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    const local = new WeakMap();
    const left = 140,
      w = 331,
      h = 643;
    const before = new Uint8Array(w * h * 4),
      after = new Uint8Array(w * h * 4);
    window.ink = { draws: 0, peak: 0, leaked: 0, inside: 0, changed: 0, samples: 0 };
    proto.drawElements = function (...args) {
      const program = this.getParameter(this.CURRENT_PROGRAM);
      if (!local.has(program)) local.set(program, this.getUniformLocation(program, 'uHand'));
      const where = local.get(program);
      if (!where || this.drawingBufferWidth < w + left || this.drawingBufferHeight < h)
        return draw.apply(this, args);
      const value = this.getUniform(program, where);
      if (value[3] < 0.003) return draw.apply(this, args);
      const read = (out) => this.readPixels(left, 0, w, h, this.RGBA, this.UNSIGNED_BYTE, out);
      this.uniform4f(where, value[0], value[1], value[2], 0);
      draw.apply(this, args);
      read(before);
      this.clear(this.COLOR_BUFFER_BIT | this.DEPTH_BUFFER_BIT);
      this.uniform4fv(where, value);
      const result = draw.apply(this, args);
      read(after);
      const report = window.ink;
      const ink = (i) =>
        before[i] >= 90 && before[i] >= 1.85 * before[i + 1] && before[i + 2] <= 54;
      report.draws++;
      for (let i = 0; i < before.length; i += 4) {
        const diff = after[i + 2] - before[i + 2];
        if (Math.abs(diff) > 12) report.changed++;
        if (!ink(i)) continue;
        report.samples++;
        report.peak = Math.max(report.peak, diff);
        if (diff > 25) {
          report.leaked++;
          if (ink(i - 4) && ink(i + 4)) report.inside++;
          report.firstLeak ??= {
            frame: report.draws,
            x: left + ((i / 4) % w),
            y: Math.floor(i / (4 * w)),
            hand: [...value],
            before: [...before.slice(i, i + 3)],
            after: [...after.slice(i, i + 3)],
          };
        }
      }
      return result;
    };
  });
  await page.goto((server?.base || process.env.TEST_URL) + '/');
  await page.locator('[data-renderer=three] canvas').waitFor({ timeout: 25000 });
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-assembly'));
  // Reading back two buffers per draw can outlast a turn on SwiftShader.
  // Sample multiple points through each press and release.
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 500));
  const paint = async (ms) => {
    await page.clock.runFor(ms);
    await page.screenshot({ clip: { x: 451, y: 290, width: 1, height: 1 } });
  };
  // Use the actual edges of the expanded bookmark hit target. Inside
  // the target the pointer is intentionally over ink, never white paper.
  const box = await page.locator('.sculpture').boundingBox();
  for (const [fraction, sign] of [
    [0.294, -1],
    [0.343, 1],
    [0.406, -1],
    [0.236, 1],
    [0.325, -1],
    [0.433, 1],
    [0.132, 1],
    [0.166, -1],
  ]) {
    const y = Math.round(box.y + fraction * box.height);
    await page.mouse.move(453, 420);
    // The curved shoulder overlaps a second white fold as the
    // Audiosweep preview closes. Flush several frames partway through
    // the release, even if the GPU would coalesce the whole movement.
    for (const ms of [110, 32, 32, 32, 584]) await paint(ms);
    await paint(65);
    const x = await page.evaluate(
      ([y, sign]) => {
        const boundary = [];
        for (let x = 300; x < 700; x += 2) {
          if (document.elementFromPoint(x, y)?.dataset.plate === 'audiosweep') boundary.push(x);
        }
        return (sign === 1 ? boundary.at(-1) : boundary[0]) + sign * 7;
      },
      [y, sign]
    );
    assert.ok(Number.isFinite(x));
    await page.mouse.move(x, y);
    await paint(50);
    await paint(44);
    await paint(84);
    await paint(355);
    await paint(177);
  }
  const result = await page.evaluate(() => window.ink);
  console.log('Audiosweep ink protection', result);
  assert.ok(
    result.draws > 10 && result.samples > 100000 && result.changed > 10000,
    'Expected active paper around the bookmark'
  );
  assert.equal(result.inside, 0, 'White paper spilled onto the Audiosweep bookmark');
  // A blended pixel on the outline can follow the sheet beside it. Without
  // the clearance in leaves.vert there are several.
  assert.ok(result.leaked <= 2, 'White paper reached the outline of the Audiosweep bookmark');
} finally {
  await browser.close();
  server?.close();
}
