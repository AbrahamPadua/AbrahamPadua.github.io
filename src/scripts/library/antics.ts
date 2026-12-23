// What the cat does on the homepage. It keeps an eye on the torch, winds up
// while a swipe is undecided, and leaps to the next case along with the view.
// Between times it finds something to do, then sits still.
import { linear, type Drive } from './drive';
import { catSize, clamp, mix, type Rect } from './layout';
import { RIM, leap, sitting, type Perch } from './pose';
import type { Piece } from './props';

const wait = (from: number, to: number) => from + Math.random() * (to - from);
const wave = (t: number) => Math.sin(Math.min(1, t) * Math.PI);

export function createAntics(drive: Drive, moved: (rect: Rect) => void) {
  const { aim } = drive, stage = () => drive.stage!, pet = () => stage().pet;
  const play = (key: string, ms: number, step: (t: number) => void, delay = 0) =>
    drive.tween(key, 1, ms, () => 0, step, linear, delay);
  let at = 0, goal = 0, spot = 0, here: Perch = { x: 0, y: 0, z: 0 };
  let leaping = false, acting = false, wound = false, inside = false, depth = 0;
  let next = 0, touched = 0, before = 0;
  // The yarn, as a pendulum, and the moth.
  const yarn = { angle: 0, speed: 0 }, moth = { x: 0, y: 0, up: 0, until: 0, on: false };

  const piece = () => (at ? stage().pieces[at - 1] : undefined);
  const size = () => catSize(stage().plan.inner);
  const free = () => !leaping && !acting && !wound;
  function report() {
    const s = size(), { x, y } = here;
    moved(inside ? [x - 1.45, y + RIM + 0.6, 3.7, RIM + 0.6] : [x - s * 0.42, y + s * 0.36, s * 0.84, s * 0.36]);
  }
  // Down in the box it also crouches, or its feet would come through the bench.
  const low = (d: number) => ({ y: here.y + Math.max(d, -0.4), squash: clamp((-0.4 - d) * 0.55, 0, 0.2) });
  function rest() {
    Object.assign(pet(), { ...sitting({ ...here, way: pet().way }), nod: pet().nod });
    if (inside) Object.assign(pet(), { frame: 2, tuck: 1, ...low(depth), x: here.x + (pet().way < 0 ? 0.84 : 0) });
  }
  /** Where the cat was left, without a leap. */
  function settle(k: number) {
    for (const key of ['leap', 'cat', 'tail', 'ear', 'eye', 'depth', 'carton']) drive.cancel(key);
    at = goal = Math.min(k, stage().perches.length - 1);
    spot = 0;
    leaping = acting = wound = false;
    here = stage().perches[at][0];
    inside = piece()?.kind === 'box';
    depth = inside ? 0.1 : 0;
    pet().way = here.way ?? 1;
    const insect = piece()?.moth;
    if (insect) Object.assign(moth, { x: insect.group.position.x, y: insect.group.position.y, on: false });
    rest();
    report();
    next = performance.now() + wait(1800, 3200);
  }

  /* To another case. If the view has gone on in the meantime, so does the cat. */
  async function follow(k: number, quick = false) {
    goal = k;
    if (leaping) return;
    leaping = true;
    for (const key of ['cat', 'tail', 'ear', 'depth']) drive.cancel(key);
    acting = wound = false;
    while (at !== goal) {
      const to = stage().perches[goal][0], way = to.x > here.x ? 1 : -1, apart = stage().plan.bays[1]?.x ?? 1;
      const from = { ...here, y: here.y + (inside ? 0.5 : 0) };
      // Too far behind to be seen. Join in at the edge of the view.
      if (Math.abs(to.x - from.x) > apart * 1.7) from.x = to.x - way * apart * 0.95;
      const boxed = goal > 0 && stage().pieces[goal - 1]?.kind === 'box', land = goal;
      const target = boxed ? { ...to, y: to.y + 1.15 } : to;
      const ms = (drive.lens.tall ? 760 : 1020) * (quick ? 0.86 : 1);
      // From a run-up it is already on its toes.
      if (!(await play('leap', ms, (t) => {
        const u = quick ? 0.16 + t * 0.84 : t;
        Object.assign(pet(), leap(boxed ? Math.min(u, 0.86) : u, from, target, boxed ? 1.1 : drive.lens.tall ? -0.6 : 0));
        if (boxed) pet().tuck = clamp((u - 0.62) / 0.2, 0, 1);
      }))) return void (leaping = false);
      at = land;
      spot = 0;
      here = to;
      inside = boxed;
      if (boxed && !(await plunge())) return void (leaping = false);
    }
    leaping = false;
    rest();
    report();
    drive.kick();
    next = performance.now() + wait(700, 1400);
  }
  async function plunge() {
    const carton = piece()!.box!, top = pet().y - here.y;
    const fell = await play('leap', 190, (t) => {
      Object.assign(pet(), { frame: 6, x: here.x, z: here.z, tuck: 1, roll: 0, ...low(mix(top, -0.7, t * t)) });
    });
    depth = -0.7;
    void play('carton', 700, (t) => {
      const k = Math.exp(-4.5 * t) * Math.sin(t * 26) * (1 - t);
      carton.rotation.z = k * 0.045;
      carton.scale.set(1 + k * 0.05, 1 - k * 0.07, 1);
    });
    nudge(0.05);
    return fell;
  }
  const nudge = (speed: number) => { yarn.speed += speed; };

  /* The threshold, acted out. It wiggles, rises on its hind legs and waits
     for the view to let go. */
  function wind(way: 1 | -1, progress: number) {
    if (leaping) return;
    if (!wound) for (const key of ['cat', 'tail', 'ear', 'depth']) drive.cancel(key);
    wound = progress > 0;
    acting = false;
    const cat = pet();
    if (inside) {
      depth = mix(0.1, 0.55, progress);
      cat.way = way;
      return rest();
    }
    if (at || way > 0) cat.way = way;
    cat.frame = progress < 0.42 ? 0 : progress < 0.86 ? 1 : 2;
    cat.sway = progress < 0.42 ? Math.sin(progress * 60) * 0.9 * wave(progress / 0.42) : 0;
    cat.squash = 0.05 * wave(progress / 0.42);
    cat.tail = progress * 0.5;
  }
  function unwind() {
    if (!wound) return;
    wound = false;
    if (inside) return void sink(0.1, 260);
    const { frame, tail } = pet();
    void play('cat', 240, (t) => {
      pet().frame = t < 0.5 ? Math.min(frame, 1) : 0;
      pet().tail = tail * (1 - t);
      pet().sway = 0;
    }).then((done) => done && rest());
  }

  /* Small things to do. Each one ends as it began. */
  const swish = (strength = 1, ms = 1500) => play('tail', ms, (t) => {
    const k = wave(t) * strength;
    pet().tail = 0.22 * k * Math.sin(t * 13);
    pet().curl = 0.5 * k * Math.sin(t * 13 - 1.1);
  });
  const flick = () => play('ear', 340, (t) => { pet().ear = -0.55 * wave((t * 2) % 1); }).then(() => { pet().ear = 0; });
  const blink = () => play('eye', 260, (t) => { pet().blink = wave(t) ** 0.4; }).then(() => { pet().blink = 0; });
  async function turn(way: 1 | -1) {
    if (pet().way === way) return true;
    if (!(await play('cat', 90, () => { pet().frame = 7; }))) return false;
    pet().way = way;
    if (!(await play('cat', 90, () => {}))) return false;
    pet().frame = 0;
    return true;
  }
  // Up on its hind legs for a moment.
  const reach = (ms = 420) => play('cat', ms, (t) => {
    pet().frame = t < 0.14 || t > 0.84 ? 0 : 1;
    pet().nod = mix(pet().nod, 0.22, 0.2);
  }).then((done) => {
    if (done) pet().frame = 0;
    return done;
  });
  // The tail meets the last book on the shelf.
  async function topple() {
    const shelf = stage().plan.rowY.indexOf(here.y);
    const book = stage().books.findLast(({ row, item }) => row === shelf && !('face' in item && item.face));
    void swish(1.8, 1300);
    if (!book) return;
    await play('book', 1500, (t) => {
      const u = clamp((t - 0.12) / 0.88, 0, 1);
      book.tip = -0.24 * Math.sin(u * 15) * Math.exp(-4 * u) * (1 - u);
      stage().move(book);
    });
    book.tip = 0;
    stage().move(book);
  }
  const sink = (to: number, ms: number) => {
    const from = depth;
    return play('depth', ms, (t) => {
      depth = mix(from, to, 1 - (1 - t) ** 3);
      if (!leaping && inside) rest();
    });
  };
  // Hide, then look out on the other side.
  async function hide(ms = 500) {
    acting = true;
    if (!(await sink(-0.75, 170)) || !(await play('cat', ms, () => {}))) return;
    pet().way = pet().way > 0 ? -1 : 1;
    if (!(await sink(-0.22, 260)) || !(await play('cat', 420, () => {})) || !(await sink(0.1, 300))) return;
    acting = false;
    next = performance.now() + wait(3000, 5200);
  }
  async function pounce() {
    acting = true;
    if (!(await sink(-0.6, 260))) return;
    pet().way = 1;
    if (!(await play('cat', 220, () => {}))) return;
    let struck = false;
    if (!(await play('cat', 640, (t) => {
      const up = 4 * t * (1 - t), cat = pet();
      Object.assign(cat, sitting({ ...here, way: 1 }), {
        frame: t < 0.1 ? 2 : t < 0.62 ? 3 : 2, tuck: 1, ...low(up * 2.05 - 0.6),
      });
      if (!struck && t > 0.42) {
        struck = true;
        nudge(0.42);
      }
    }))) return;
    depth = -0.6;
    rest();
    if (!(await play('cat', 380, () => {})) || !(await sink(0.12, 320))) return;
    acting = false;
    next = performance.now() + wait(4500, 8000);
  }
  async function hop() {
    const all = stage().perches[at];
    if (all.length > 1) {
      // Up to the top, then down again, a board at a time.
      if (spot === all.length - 1) climb = -1;
      if (spot === 0) climb = 1;
    }
    const to = all[spot + (all.length > 1 ? climb : 0)], from = here;
    acting = true;
    const same = to === from, way = pet().way;
    if (!(await play('cat', same ? 620 : 700, (t) => {
      Object.assign(pet(), leap(t, from, to, same ? (drive.lens.tall ? -0.2 : 0.75) : 0));
      if (same) pet().way = t < 0.5 ? way : -way as 1 | -1;
    }))) return;
    spot = all.indexOf(to);
    here = to;
    acting = false;
    rest();
    report();
    next = performance.now() + wait(2400, 4800);
  }
  let climb = 1;

  /** Someone taps the cat. */
  function tease() {
    if (!free()) return;
    touched = performance.now();
    const kind = piece()?.kind;
    if (kind === 'box') void pounce();
    else if (kind === 'window') {
      moth.until = touched + 6000;
      void swat();
    } else if (kind === 'steps' || drive.lens.tall) void hop();
    else {
      void reach(560);
      void topple();
    }
  }
  async function swat() {
    acting = true;
    const cat = pet();
    if (!(await turn(moth.x + piece()!.group.position.x > cat.x ? 1 : -1)) || !(await reach(520))) return;
    moth.up = 1.5;
    acting = false;
    next = performance.now() + wait(1500, 2800);
  }
  function idle(now: number) {
    const kind = piece()?.kind, dice = Math.random();
    void blink();
    if (kind === 'box') void (dice < 0.55 ? pounce() : hide());
    else if (kind === 'window' && moth.on) void swat();
    else if (kind === 'steps' && dice < 0.5) void hop();
    else if (!at && !drive.lens.tall && dice < 0.3) void topple();
    else {
      void swish();
      if (dice > 0.6) void flick();
    }
    // Less and less, once nobody is moving the light.
    const bored = now - touched > 30000;
    next = now + (bored ? wait(9000, 16000) : wait(3200, 6000));
  }

  /** Every frame. True while something is still moving. */
  function live(now: number): boolean | number {
    const { state } = stage();
    if (state.open || state.lamp < 0.9 && !state.slide) return false;
    const dt = clamp((now - before) / 1000, 0, 0.05), cat = pet();
    before = now;
    let busy = false;
    const thing = piece(), beam = { x: aim.beamX, y: aim.beamY }, left = thing?.group.position.x ?? 0;
    if (thing?.moth) busy = flutter(now, dt, beam.x - left, beam.y, thing.moth);
    for (const { yarn: hung } of stage().pieces) if (hung) {
      yarn.speed += (-6.2 * yarn.angle - 0.55 * yarn.speed) * dt;
      yarn.angle += yarn.speed * dt;
      const swinging = Math.abs(yarn.angle) + Math.abs(yarn.speed) > 0.004;
      if (!swinging) yarn.angle = yarn.speed = 0;
      hung.rotation.z = yarn.angle;
      busy ||= swinging;
    }
    if (free()) {
      // What it is looking at: the moth, the yarn or the light.
      const [ex, ey] = stage().cat.eyeAt(cat, size());
      const watching = thing?.moth && moth.on ? { x: moth.x + left, y: moth.y }
        : thing?.yarn && Math.abs(yarn.speed) > 0.03 ? { x: thing.yarn.position.x + left + yarn.angle * 7.4, y: here.y + 3 } : beam;
      const dx = (watching.x - ex) * cat.way, dy = watching.y - ey, near = Math.exp(-(dx * dx + dy * dy) / 40);
      const to = clamp(Math.atan2(dy, Math.max(dx, 1.1)), -0.32, 0.36) * near;
      if (Math.abs(to - cat.nod) > 0.004) {
        cat.nod += (to - cat.nod) * 0.13;
        busy = true;
      }
      if (now - touched < 1500 && !inside && here.turns && dx < -1.6 && near > 0.35) void turn(-cat.way as 1 | -1);
      if (now > next) idle(now);
    }
    return busy || !free() || Math.max(120, next - now);
  }
  function flutter(now: number, dt: number, x: number, y: number, { group, wings, home: up }: NonNullable<Piece['moth']>) {
    const awake = now < moth.until, sill = here.y, home = { x: 0, y: up };
    if (!awake && !moth.on) return false;
    moth.on = true;
    const s = now / 1000, close = Math.abs(x) < 3 && y > sill - 0.5 && y < sill + 5;
    // It wants the light. Without one near it goes round the window.
    const to = !awake ? home : {
      x: (close ? x : 0) + Math.sin(s * 2.7) * 0.75 + Math.sin(s * 6.1) * 0.24,
      y: (close ? y : sill + 1.9) + Math.cos(s * 3.4) * 0.5 + Math.sin(s * 7.3) * 0.2 + moth.up,
    };
    moth.up *= 1 - dt * 1.6;
    const pull = 1 - Math.exp(-dt * (awake ? 3.2 : 2.4));
    const dx = (to.x - moth.x) * pull;
    moth.x += dx;
    moth.y += (Math.max(to.y, sill + 0.4) - moth.y) * pull;
    const landed = !awake && Math.hypot(home.x - moth.x, home.y - moth.y) < 0.03;
    const open = landed ? 0.5 : 0.25 + 1.05 * Math.abs(Math.sin(now * 0.021));
    wings[0].rotation.y = -open;
    wings[1].rotation.y = open;
    group.position.set(moth.x, moth.y, awake ? 0.55 : mix(0.55, -0.61, clamp(1 - Math.hypot(home.x - moth.x, home.y - moth.y), 0, 1)));
    group.rotation.z = clamp(-dx * 9, -0.5, 0.5);
    if (landed) moth.on = false;
    return !landed;
  }
  return {
    settle, follow, wind, unwind, tease, live,
    /** The light moved, by this much. */
    lit(dx: number) {
      const now = performance.now(), thing = piece();
      if (now - touched > 30000) next = Math.min(next, now + 900);
      touched = now;
      if (!drive.stage || leaping) return;
      if (thing?.moth) moth.until = now + 4500;
      if (thing?.yarn) {
        const x = thing.group.position.x + thing.yarn.position.x + yarn.angle * 7.4;
        if (Math.hypot(aim.beamX - x, aim.beamY - here.y - 3) < 0.7) nudge(clamp(dx, -1, 1) * 0.22);
      }
      if (inside && free() && depth > 0) {
        const [x, y] = stage().cat.eyeAt(pet(), size());
        if (Math.hypot(aim.beamX - x, aim.beamY - y) < 0.95) void hide(420);
      }
    },
    get place() { return here; },
  };
}
