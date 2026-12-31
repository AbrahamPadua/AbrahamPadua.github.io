// Pierre's moves as lists of ticks: he never jumps to another spot in plain
// sight, the view glides from case to case, and he ends where he then sits.
// No page is needed.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const load = (name) => vite.ssrLoadModule(`/src/scripts/library/pierre/${name}.ts`);
  const { REST, arrive, beside, facing, lead, small } = await load('moves'), { CELLS, picture, pictures } = await load('films');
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
  // On a phone, and on a tablet held upright. The small set has every film he
  // needs there, he never jumps in sight, and he ends where he then sits.
  const { createHouse, waist } = await load('phone'), { few } = await load('films');
  const { Lens, arrange } = await vite.ssrLoadModule('/src/scripts/library/layout.ts');
  for (const [w, h] of [[390, 844], [820, 1180]]) {
    const lens = new Lens();
    lens.resize(w, h);
    const plan = arrange(lens.inner, lens.high, lens.lead, lens.apart), house = createHouse(plan), last = plan.bays.length - 1;
    const at = ({ film, f, x, y }) => [x + (few[film][picture(film, f, few)][1] + CELLS[film].wide / 2) * CELLS[film].unit * house.s, y + waist(film) * house.s];
    const follow = (name, { list, core }, to, slide) => {
      let before;
      assert.ok(core > 0 && core <= list.length, name);
      for (const [i, tick] of list.entries()) {
        const where = `${name} at ${w} px, tick ${i}`;
        for (const value of [tick.f, tick.x, tick.y, tick.z, tick.roll ?? 0]) assert.ok(Number.isFinite(value), where);
        if (tick.film) assert.ok(few[tick.film] && tick.f >= 0, where);
        if (tick.slide !== undefined) {
          assert.ok(Math.abs(tick.slide - slide) < 0.1, `The view jumps in ${where}`);
          slide = tick.slide;
        }
        if (tick.film && before?.film && !head(tick) && !head(before)) {
          const [x, y] = at(tick), [x0, y0] = at(before);
          assert.ok(Math.hypot(x - x0, y - y0) < 0.5, `He jumps in ${where}`);
        }
        before = tick;
      }
      assert.ok(Math.abs(slide - to) < 0.02, `${name} leaves the view at ${slide}`);
      if (to) assert.ok(Math.hypot(at(before)[0] - at(house.rest(to))[0], at(before)[1] - at(house.rest(to))[1]) < 0.3, `${name} ends beside his place`);
      else assert.ok(head(before), `${name} ends in his box`);
    };
    for (let from = 0; from <= last; from++) for (let to = 0; to <= last; to++) {
      if (from === to) continue;
      const lead = house.lead(from, to);
      assert.equal(!!lead, to === from - 1 || (!from && to === 1));
      if (lead) follow(`${from} to ${to}`, lead, to, from);
      follow(`${from} to ${to}, behind the view`, house.arrive(from, to), to, to);
    }
    for (const name of ['blink', 'ear', 'tail', 'flinch']) follow(name, { list: house.small(name, 1), core: 1 }, 1, 1);
  }
  console.log("Pierre's moves passed: no jumps in sight, and he ends in his place");
} finally {
  await vite.close();
}
