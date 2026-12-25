// Pierre’s feet hold while he pushes off and where he lands, his paws clear the
// boards, and he finishes a turn while the light keeps moving. No page is needed: the clock is ours.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

// The page's own code asks for this as it loads.
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const vite = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const load = (name) => vite.ssrLoadModule('/src/scripts/library/' + name + '.ts');
  const { LAND, PUSH, WATCH, frames, leap, middle, sitting } = await load('pose'), { createAntics } = await load('antics');
  const size = 4.6;

  for (const way of [1, -1]) for (const far of [2.4, 6, 15.7]) {
    const from = { x: 1, y: 0, z: 0 }, to = { x: 1 + far * way, y: 1.5, z: 0 }, name = `${far} to the ${way > 0 ? 'right' : 'left'}`;
    const toe = ({ x, frame }, foot) => x + (frames[frame][foot] / 400 - 0.5) * size * way;
    const body = (pose) => pose.x + middle(pose.frame, way, size)[0];
    let last;
    for (let t = 0; t <= 1; t += 0.005) {
      const pose = leap(t, from, to, size);
      assert.equal(pose.way, way, name);
      if (t < PUSH) assert.ok(Math.abs(toe(pose, 'hind') - toe({ x: from.x, frame: WATCH }, 'hind')) < 1e-6 && !pose.up, `The hind feet slip over ${name}`);
      else if (t >= LAND) assert.ok(Math.abs(toe(pose, 'fore') - toe({ x: to.x, frame: WATCH }, 'fore')) < 1e-6 && !pose.up, `The forefeet slip over ${name}`);
      // In the air his body goes one way, a little at a time.
      else if (last?.up) assert.ok((body(pose) - body(last)) * way > 0 && Math.abs(body(pose) - body(last)) < far * 0.02, `He jumps in the air over ${name}`);
      last = pose;
    }
  }

  // Between two boards his paws clear the one he leaves and the one he lands on.
  // In poses 2 and 7 they are at the foot of the picture.
  for (const [low, high] of [[0, 1.75], [1.75, 0]]) for (let t = PUSH; t < LAND; t += 0.005) {
    const { frame, y } = leap(t, { x: 0, y: low, z: 0 }, { x: 2.25, y: high, z: 0 }, size);
    assert.ok([2, 5, 7].includes(frame), 'A short hop has no room for the long poses');
    if (frame !== 5) assert.ok(y > (frame === 2 ? low : high) - 0.03, `His paws go through a board from ${low} to ${high}`);
  }

  let clock = 1e6;
  performance.now = () => clock;
  const tweens = new Map(), pet = sitting({ x: 0, y: 0, z: 0 }), aim = { beamX: 3, beamY: 1 };
  const cancel = (key) => { tweens.get(key)?.done(false); tweens.delete(key); };
  const sill = { x: 0, y: 0, z: 0, turns: true };
  const antics = createAntics({
    aim, cancel, kick() {}, lens: { tall: false },
    tween: (key, to, ms, get, set, curve, delay = 0) => { cancel(key); return new Promise((done) => tweens.set(key, { at: clock + delay, ms, set, done })); },
    stage: {
      pet, state: { lamp: 1, slide: 1 }, perches: [[{ ...sill, nook: true }], [sill]], pieces: [{ kind: 'window', group: { position: { x: 0 } } }],
      plan: { inner: 9, bays: [{ x: 0 }, { x: 15.7 }] },
      cat: { eyeAt: ({ x, y, frame, way }) => [x + (frames[frame].eyes[0][0] / 400 - 0.5) * size * way, y + 1.4] },
    },
  }, () => {});
  antics.settle(1);
  const seen = [];
  // The light sways behind him and never rests.
  for (let i = 0; i < 90; i++) {
    clock += 16;
    aim.beamX = -4 + Math.sin(i / 4) * 0.2;
    antics.lit(0.01);
    for (const [key, { at, ms, set, done }] of [...tweens]) {
      if (clock < at) continue;
      const t = Math.min(1, (clock - at) / ms);
      set(t);
      if (t === 1) { tweens.delete(key); done(true); }
    }
    for (let k = 0; k < 9; k++) await null;
    antics.live(clock);
    if (seen.at(-1) !== pet.way + ' ' + pet.frame) seen.push(pet.way + ' ' + pet.frame);
  }
  assert.deepEqual(seen, ['1 9', '1 10', '1 11', '-1 10', '-1 9'], 'He turns round once, by way of every step');
  console.log('Pierre keeps his feet and finishes his turn');
} finally { await vite.close(); }
