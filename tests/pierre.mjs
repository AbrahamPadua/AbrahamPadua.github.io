// Pierre's moves as lists of ticks: he never jumps to another spot in plain
// sight, the view glides from case to case, and he ends where he then sits.
// No page is needed.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const load = (name) => vite.ssrLoadModule(`/src/scripts/library/pierre/${name}.ts`);
  const { REST, arrive, beside, facing, lead, small } = await load('moves'), { CELLS, picture, pictures } = await load('sprites');
  const middle = ({ film, f, x }) => x + (pictures[film][picture(film, f)][1] + CELLS[film].wide / 2) * CELLS[film].unit;
  const head = ({ film }) => film === 'peek' || film === 'watch';
  // Half of what a window shows, and half of him.
  const seen = (tick, slide) => tick.film && (head(tick) ? slide < 0.9 : Math.abs(middle(tick) - (1.05 + 15.7 * slide)) < 10.4) && !(tick.y < -8.8);

  function check(name, list, from, to) {
    let slide = from, last;
    for (const [i, tick] of list.entries()) {
      const at = `${name}, tick ${i}`, was = slide;
      for (const value of [tick.f, tick.x, tick.y, tick.z]) assert.ok(Number.isFinite(value), at);
      if (tick.film) assert.ok(tick.f >= 0 && picture(tick.film, tick.f) < pictures[tick.film].length, at);
      slide = tick.slide ?? slide;
      assert.ok(Math.abs(slide - was) < 0.1, `The view jumps in ${at}`);
      if (last && seen(last, was) && seen(tick, slide) && !head(tick) && !head(last)) {
        assert.ok(Math.abs(middle(tick) - middle(last)) < 0.62 && Math.abs(tick.y - last.y) < 0.4, `He jumps in ${at}`);
      }
      last = tick;
    }
    assert.ok(Math.abs(slide - to) < 0.02, `${name} leaves the view at ${slide}`);
    const rest = REST[to];
    if (!head(rest)) assert.ok(Math.abs(last.x - rest.x) < 0.7 && Math.abs(last.y - rest.y) < 0.02, `${name} ends beside his place`);
  }
  for (const from of [0, 1, 2]) for (const to of [0, 1, 2]) {
    if (from === to) continue;
    const { list, core } = lead[from][to], late = arrive(from, to);
    assert.ok(core > 0 && core <= list.length && late.core <= late.list.length);
    check(`${from} to ${to}`, list, from, to);
    check(`${from} to ${to}, behind the view`, late.list, to, to);
  }
  const place = { startle: 0, emerge: 0, peer: 2, hide: 2 };
  for (const [name, list] of Object.entries(small)) check(name, list, place[name] ?? 1, place[name] ?? 1);

  // His head turns the whole way, one picture after the other.
  const looks = Array.from({ length: 81 }, (_, i) => facing(i / 40 - 1).f);
  const turns = looks.slice(1).map((f, i) => f - looks[i]);
  assert.ok(new Set(looks).size > 20 && (turns.every((by) => by >= 0) || turns.every((by) => by <= 0)));
  // Near a box that stands elsewhere his moves go along, and at the window they do not.
  assert.ok(Math.abs(beside(lead[0][1].list[13], 5.55676).x - lead[0][1].list[13].x) > 0.9);
  assert.equal(beside(REST[1], 5.55676), REST[1]);
  console.log("Pierre's moves passed: no jumps in sight, and he ends in his place");
} finally {
  await vite.close();
}
