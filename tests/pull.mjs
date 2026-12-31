// The press must take a real, complete page out of the batch. Keep the
// browser clock under test control, including on a software-only renderer.
import assert from 'node:assert/strict';
import { launch } from './chrome.mjs';
import { serve } from './serve.mjs';
import sharp from 'sharp';

const server = await serve();
const browser = await launch('--enable-unsafe-swiftshader');
const errors = [];
async function testPage(phone = false) {
  const p = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone,
    hasTouch: true,
  });
  const now = Date.now();
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 310));
  });
  await p.clock.install({ time: new Date(now) });
  await p.clock.pauseAt(new Date(now + 1200));
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    const loc = new WeakMap();
    window.report = { draws: 0, complete: [], batch: 0, picks: 0 };
    proto.drawElements = function (...args) {
      const program = this.getParameter(this.CURRENT_PROGRAM);
      const report = window.report;
      if (!loc.has(program))
        loc.set(
          program,
          ['uProbe', 'uPull', 'uGrip', 'uBend', 'uSize', 'uHand', 'uRun', 'uCurl', 'uDrawn'].map((name) =>
            this.getUniformLocation(program, name)
          )
        );
      const vars = loc.get(program);
      if (!vars[0]) return draw.apply(this, args);
      const get = (i) => this.getUniform(program, vars[i]);
      if (get(0)) report.picks++;
      else {
        const [dx, dy, f, id] = get(1);
        report.draws++;
        if (id < 0) {
          report.batch = args[1];
          if (get(5)[3] > 0.05 && report.sweep === undefined) report.sweep = Math.hypot(...get(6));
        } else if (args[1] < report.batch * 0.4) {
          report.complete.push({
            faces: args[1] / 3,
            rest: report.remaining,
            id,
            dx,
            dy,
            f,
            bend: [...get(3)],
            size: [...get(4)],
            grip: [...get(2)],
            roll: get(7)[2],
            drawn: get(8),
          });
        } else report.remaining = args[1];
      }
      return draw.apply(this, args);
    };
  });
  await p.goto(server.base + '/?subject=audiosweep');
  await p.evaluate(() => document.fonts.ready);
  for (let k = 0; k < 320 && !(await p.locator('[data-renderer=three]').count()); k++) {
    await p.clock.runFor(22);
    await p.waitForTimeout(65);
  }
  assert.equal(await p.locator('.opening').getAttribute('data-renderer'), 'three');
  assert.deepEqual(
    await p.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .filter((r) => /(paper\.webp|edges\.bin|folds\.bin)/.test(r.name))
        .map((r) => r.name)
    ),
    []
  );
  return p;
}
const last = (p) => p.evaluate(() => window.report.complete.at(-1));
const status = (p) => p.locator('.opening').getAttribute('data-pulling');
const image = (p) => p.screenshot({ timeout: 26000 });
const draws = (p) => p.evaluate(() => window.report.draws);
async function step(p, ms = 88) {
  // Advancing after a readback lets the last GL fence retire.
  await p.clock.fastForward(ms);
  return image(p);
}
async function settle(p, requireRest = true) {
  for (let i = 0; i < 22; i++) {
    const start = await draws(p);
    await step(p, 110);
    if ((await draws(p)) === start && (!requireRest || !(await status(p)))) {
      await step(p, 260);
      if ((await draws(p)) === start) return;
    }
  }
  throw Error('Simulation failed to sleep. ' + JSON.stringify(await last(p)));
}
// The columns that changed along one row, measured from the hand's start.
async function changed(before, after, x, y) {
  const strip = (png) =>
    sharp(png).extract({ left: 0, top: Math.round(y) - 20, width: 1440, height: 40 }).greyscale().raw().toBuffer();
  const [a, b] = [await strip(before), await strip(after)];
  const cols = Array.from({ length: 1440 }, (_, i) => i).filter((i) => {
    let n = 0;
    for (let j = 0; j < 40; j++) n += Math.abs(a[j * 1440 + i] - b[j * 1440 + i]) > 24;
    return n > 20 && Math.abs(i - x) < 420;
  });
  return [cols[0] - x, cols.at(-1) - x];
}
function touchEvents(client) {
  return (name, x, y) =>
    client.send('Input.dispatchTouchEvent', {
      type: 'touch' + name,
      touchPoints: x === undefined ? [] : [{ x, y }],
    });
}
async function travel(p, { u, v, from, dx, dy, id, touch = false, cancel = false }) {
  const area = await p.locator('.sculpture').boundingBox();
  const x = area.x + (u * area.width) / 1586,
    y = area.y + (v * area.height) / 992;
  const tap = touch && touchEvents(await p.context().newCDPSession(p));
  if (tap) {
    await tap('Start', x, y);
    await step(p, 90);
    assert.equal(await p.evaluate(() => window.report.sweep), 0, 'A stationary tap swept sideways');
  } else {
    if (from) {
      // Open at the binding, then grip the surface that moved into reach.
      await p.mouse.move(area.x + (from * area.width) / 1586, y);
      await settle(p);
    }
    await p.mouse.move(x, y);
    await settle(p);
    await p.mouse.down();
  }
  const bound = await image(p);
  const move = (f) =>
    tap ? tap('Move', x + dx * f, y + dy * f) : p.mouse.move(x + dx * f, y + dy * f);
  await move(0.13);
  const early = await step(p, 48);
  const sheet = await status(p);
  assert.ok(sheet, 'No page under ' + [x, y]);
  await move(0.53);
  await step(p, 84);
  const rising = await last(p);
  await move(1);
  await step(p);
  const mid = await last(p);
  await settle(p, false);
  const held = await last(p);
  assert.equal(await status(p), sheet);
  assert.equal(held.id, Number(sheet));
  assert.ok(id(held.id), 'Wrong sheet ' + held.id + ' at ' + [u, v]);
  assert.ok(held.f > 0.92 && rising.f < held.f);
  assert.ok(
    rising.roll > 0 && rising.roll < held.roll && held.roll >= 0.28 && held.roll < 0.5,
    'Lift must turn counterclockwise around the grip'
  );
  assert.ok(held.faces >= 12 * 32 * 2 && held.size[0] > 0.5 * held.size[1]);
  assert.ok(held.rest < (await p.evaluate(() => window.report.batch)), 'Sheet still inside batch');
  assert.ok(
    Math.abs(held.dx - (dx * 1586) / area.width) < 4 && Math.abs(held.dy + (dy * 992) / area.height) < 4
  );
  assert.deepEqual(held.grip, rising.grip, 'Pin slipped');
  assert.notDeepEqual(mid.bend, held.bend, 'Paper was rigid');
  const current = await image(p);
  const idle = await draws(p);
  await p.clock.runFor(260);
  assert.equal(await draws(p), idle, 'Holding still must let the renderer sleep');
  if (cancel) await p.keyboard.press('Escape');
  if (tap) await tap('End');
  else await p.mouse.up();
  const back = await step(p, 85);
  const returning = await last(p);
  assert.ok(Math.abs(returning.dx) < Math.abs(held.dx), 'Release was not damped');
  assert.ok(returning.roll < held.roll && returning.roll >= 0, 'Release must unwind the turn');
  await settle(p);
  assert.equal(await status(p), null);
  assert.equal(await p.locator('.opening').getAttribute('data-grip'), null);
  assert.equal(new URL(p.url()).pathname, '/', 'Releasing on a link navigated');
  console.log('Pulled', held.id, 'at', u, v, 'faces', held.faces, 'extension', held.f.toFixed(2));
  return { id: held.id, current, x, y, bound, early, back };
}
const inGroup = (lo, hi) => (n) => n >= lo && n < hi;
try {
  const p = await testPage();
  const first = await travel(p, { u: 807, v: 420, dx: 372, dy: -98, id: inGroup(45, 82) });
  // Paper does not stretch, so the rows above and below the hand have to
  // come with it at once. Let go, the page returns through its own slot.
  for (const row of [-70, 90]) {
    const { x, y, bound, early, back } = first;
    const [, tip] = await changed(bound, early, x, y + row);
    assert.ok(tip > 40, `Row ${row} trailed the hand: ${tip} of 48`);
    const [tail] = await changed(bound, back, x, y + row);
    assert.ok(tail > -30, `Row ${row} left on the wrong side of its slot: ${tail}`);
  }
  // At y=420 the rolled ridge exposes sheet 64 between x=810 and x=818.
  // Grip its middle. The next visible edge beyond this one is sheet 65.
  const next = await travel(p, { u: 814, v: 420, dx: 323, dy: -64, id: inGroup(45, 82), cancel: true });
  assert.equal(Math.abs(first.id-next.id), 1, 'The next visible cut should pick the adjacent sheet');
  // A deep pull rotates the broad face towards us and shows the opposite corner.
  const patch = await sharp(first.current)
    .extract({ left: 840, top: 332, width: 151, height: 114 })
    .greyscale()
    .raw()
    .toBuffer();
  assert.ok(patch.filter((x) => x > 161).length / patch.length > 0.88, 'Held paper never opened');
  await travel(p, { u: 292, v: 491, dx: -215, dy: -70, id: inGroup(0, 27) });
  // The two sheets with a drawing show it, and no other sheet does.
  assert.equal((await last(p)).drawn, 0);
  for (const [u, sheet] of [[307.5, 22], [409, 31]]) {
    // Come from outside, so no bookmark has parted the sheets.
    await p.mouse.move(64, 515);
    await settle(p);
    await travel(p, { u, v: 420, dx: 230, dy: -30, id: (n) => n === sheet });
    assert.equal((await last(p)).drawn, 1, `Sheet ${sheet} came out blank`);
  }
  await travel(p, { u: 1187, v: 700, dx: 141, dy: 105, id: inGroup(153, 181) });
  await travel(p, { u: 915, v: 816, dx: -232, dy: -69, id: inGroup(126, 153) });
  await travel(p, { from: 418, u: 340, v: 299, dx: -265, dy: 40, id: (n) => n === 181 });
  await travel(p, { from: 731, u: 841, v: 223, dx: 210, dy: 30, id: (n) => n === 182 });
  await travel(p, { from: 1055, u: 1164, v: 257, dx: -200, dy: 194, id: (n) => n === 183 });
  await p.mouse.move(64, 515);
  await settle(p);
  const button = p.locator('.pull-paper');
  await button.focus();
  await p.keyboard.press('Space');
  await settle(p, false);
  const fromKeys = await status(p);
  assert.ok(fromKeys, 'Space should lift a page');
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('ArrowRight');
  await settle(p, false);
  assert.ok(await status(p));
  assert.notEqual(await status(p), fromKeys);
  await p.keyboard.press('Escape');
  await settle(p);
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await p.evaluate(() => window.scrollY), 0);
  assert.ok((await p.evaluate(() => window.report.picks)) >= 10);
  assert.ok((await p.evaluate(() => window.report.sweep)) > 0, 'Moving pointer lost its riffle');
  console.log('Keyboard and release passed');
  await p.close();
  const phone = await testPage(true);
  await travel(phone, { u: 545, v: 324, dx: 155, dy: 22, id: inGroup(27, 57), touch: true });
  assert.equal(await phone.evaluate(() => window.scrollY), 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.close();
}
