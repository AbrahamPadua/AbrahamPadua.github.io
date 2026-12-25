// What Pierre does on the homepage. He trusts nothing. He watches the torch
// from the hole in his box, and is gone at the first quick move. He winds up
// while a swipe is undecided, and leaps to the next case along with the view.
import { linear, type Drive } from './drive';
import { BOX, catSize, clamp, mix, type Rect } from './layout';
import { CROUCH, FACE, PUSH, LAND, RIM, TURN, leap, middle, planted, sitting, smooth, type Perch } from './pose';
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
  // Since when something is behind him, and until when he will not turn to it.
  let behind = 0, still = 0;
  // In his box, where he looks from -2 to 2, and what is on his face.
  let gaze = 0, wary = false, sleepy = false, met = false, shaken = 0;
  const light = { x: 0, y: 0, at: 0 };
  // The yarn, as a pendulum, and the moth.
  const yarn = { angle: 0, speed: 0 }, moth = { x: 0, y: 0, up: 0, until: 0, on: false };

  const piece = () => (at ? stage().pieces[at - 1] : undefined);
  const size = () => catSize(stage().plan.inner);
  const free = () => !leaping && !acting && !wound;
  const hunting = () => moth.on && !!piece()?.moth;
  function report() {
    const s = size(), { x, y } = here;
    if (here.nook) return moved([x - 0.8, y + 1.85, 1.6, 1.6]);
    moved(inside ? [x - 1.45, y + RIM + 0.6, 3.7, RIM + 0.6] : [x - s * 0.38, y + s * 0.47, s * 0.76, s * 0.47]);
  }
  // Down in the box it also crouches, or its feet would come through the bench.
  const low = (d: number) => ({ y: here.y + Math.max(d, -0.4), squash: clamp((-0.4 - d) * 0.55, 0, 0.2) });
  function rest() {
    if (here.nook) {
      const front = Math.abs(gaze) < 0.6, { blink, ear } = pet();
      Object.assign(pet(), sitting({ ...here, way: 1, y: here.y - 0.62 - depth * 0.22, z: here.z - depth * 0.8 }), {
        frame: wary ? FACE.scared : front && blink > 0.5 ? FACE.shut : front && sleepy ? FACE.sleepy : FACE.front + Math.round(gaze),
        sway: gaze / 2, dark: Math.min(1, depth * 1.25) ** 0.7, blink, ear,
      });
      return;
    }
    Object.assign(pet(), { ...sitting({ ...here, way: pet().way }), nod: pet().nod });
    if (inside) Object.assign(pet(), { frame: 2, tuck: 1, up: true, ...low(depth), x: here.x + (pet().way < 0 ? 0.84 : 0) });
    // Low while the moth is about, and on the boards, where another board or
    // the title is just above him. Otherwise he stands and stares.
    else if (hunting() || piece()?.kind === 'steps') stand(CROUCH, 'fore');
  }
  /** Another pose on the same feet. */
  const stand = (frame: number, foot: 'hind' | 'fore') => Object.assign(pet(), { frame, x: planted(frame, foot, here.x, pet().way, size()) });
  /** Where the cat was left, without a leap. */
  function settle(k: number) {
    for (const key of ['leap', 'cat', 'tail', 'ear', 'eye', 'depth', 'carton']) drive.cancel(key);
    at = goal = Math.min(k, stage().perches.length - 1);
    spot = 0;
    leaping = acting = wound = false;
    here = stage().perches[at][0];
    inside = piece()?.kind === 'box';
    // He hides until the lamp has been on for a while. If it already was, as in
    // the photograph, he is looking out.
    depth = here.nook ? 1 - stage().state.lamp : inside ? 0.1 : 0;
    gaze = 0;
    wary = sleepy = met = false;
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
    for (const key of ['cat', 'tail', 'ear', 'eye', 'depth']) drive.cancel(key);
    acting = wound = wary = sleepy = false;
    while (at !== goal) {
      const to = stage().perches[goal][0], way = to.x > here.x ? 1 : -1, apart = stage().plan.bays[1]?.x ?? 1;
      const s = size(), { tall } = drive.lens, began = performance.now(), turned = pet().way !== way;
      const boxed = goal > 0 && stage().pieces[goal - 1]?.kind === 'box', land = goal;
      // He gathers himself first, and never goes backward.
      if (here.nook ? !(await ease(depth, 0.35, 90, way * 2)) : inside ? !(await sink(-0.25, 90)) : !(await turn(way, 60))) return void (leaping = false);
      // Now and then he checks on you before he goes.
      if (!turned && !quick && !here.nook && !inside && Math.random() < 0.4 && !(await play('cat', 150, () => { stand(TURN, 'hind'); }))) return void (leaping = false);
      const from: Perch = { ...here }, target: Perch = { ...to };
      if (here.nook) Object.assign(from, { mid: hole(here), z: 0.35 });
      if (inside) {
        const [x, y] = middle(2, way, s);
        from.mid = [here.x + (way < 0 ? 0.84 : 0) + x, here.y + y];
      }
      if (to.nook) Object.assign(target, { mid: hole(to), z: 0.35 });
      // His feet come down on the rim.
      if (boxed) target.mid = [to.x, to.y + RIM + middle(6, 1, s)[1]];
      // Too far behind to be seen. Join in at the edge of the view.
      if (Math.abs(to.x - from.x) > apart * 1.7) {
        from.x = to.x - way * apart * 0.95;
        if (from.mid) from.mid[0] = from.x;
      }
      // Out of a box he is already pushing off. After a run-up or a turn he is on his toes.
      const start = from.mid ? PUSH : quick || turned ? 0.12 : 0, end = target.mid ? LAND : 1;
      // The view passes his place in the case early on a phone and late on a
      // wide window, so on one of the two ways he lets it go ahead of him.
      const late = !quick && way > 0 === tall ? (tall ? 330 : 210) - (performance.now() - began) : 0;
      if (here.nook) void jolt();
      if (!(await play('leap', (quick ? 740 : 840) * (end - start), (t) => {
        const u = start + t * (end - start);
        Object.assign(pet(), { dark: 0, blink: 0 }, leap(u, from, target, s, tall ? -0.6 - 0.28 * Math.max(0, to.y - from.y) : boxed ? 0.4 : 0));
        if (boxed) pet().tuck = clamp((u - 0.6) / (LAND - 0.6), 0, 1);
      }, Math.max(0, late)))) return void (leaping = false);
      at = land;
      spot = 0;
      here = to;
      inside = boxed;
      if (boxed && !(await plunge())) return void (leaping = false);
      if (to.nook) {
        void jolt();
        // Behind the front of the box only the hole shows him.
        const y = pet().y;
        if (!(await play('leap', 110, (t) => { Object.assign(pet(), { frame: 6, y: y - t * 0.4, z: -0.9, tuck: 1, dark: t }); }))) return void (leaping = false);
        depth = 1;
      }
    }
    leaping = false;
    if (here.nook) {
      rest();
      report();
      return void emerge(700);
    }
    report();
    next = performance.now() + wait(700, 1400);
    if (!inside) return void recover();
    rest();
    drive.kick();
  }
  // Low where he landed for a moment, then up to look round.
  async function recover() {
    if (!(await play('cat', 130, () => { stand(CROUCH, 'fore'); }))) return false;
    rest();
    return true;
  }
  /** The middle of the hole in his box. */
  const hole = ({ x, y }: Perch): [number, number] => [x, y + BOX / 2];
  async function plunge() {
    const carton = piece()!.box!, { x, y } = pet(), top = y - here.y;
    const fell = await play('leap', 180, (t) => {
      Object.assign(pet(), { frame: 6, x: mix(x, here.x, t), z: here.z, tuck: 1, roll: 0, ...low(mix(top, -0.7, t * t)) });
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
    if (!wound) {
      for (const key of ['cat', 'tail', 'ear', 'depth']) drive.cancel(key);
      acting = false;
    }
    wound = progress > 0;
    const cat = pet();
    if (here.nook) {
      depth = 0;
      gaze = way * 2 * Math.min(1, progress * 2);
      wary = progress > 0.5;
      return rest();
    }
    if (inside) {
      depth = mix(0.1, 0.55, progress);
      cat.way = way;
      return rest();
    }
    // He turns to where he will go, and only then gathers himself.
    if (acting) return;
    if ((at || way > 0) && cat.way !== way) return void turn(way, 60);
    stand(progress < 0.42 ? 0 : progress < 0.86 ? 1 : 2, 'hind');
    cat.sway = progress < 0.42 ? Math.sin(progress * 60) * 0.9 * wave(progress / 0.42) : 0;
    cat.squash = 0.05 * wave(progress / 0.42);
    cat.tail = progress * 0.5;
  }
  function unwind() {
    if (!wound) return;
    wound = wary = false;
    if (here.nook) return void emerge(300);
    if (inside) return void sink(0.1, 260);
    // Halfway round he may as well finish.
    if (acting) return;
    const { frame, tail } = pet();
    void play('cat', 240, (t) => {
      stand(t < 0.5 && frame < 3 ? Math.min(frame, 1) : CROUCH, 'hind');
      pet().tail = tail * (1 - t);
      pet().sway = 0;
    }).then((done) => done && rest());
  }

  /* Small things to do. Each one ends as it began. */
  const swish = (strength = 1, ms = 1500) => play('tail', ms, (t) => {
    const k = wave(t) * strength;
    // Only up, since it rests just above what he sits on.
    pet().tail = 0.24 * k * Math.sin(t * 6.5) ** 2;
    pet().curl = 0.5 * k * Math.sin(t * 6.5 - 0.55) ** 2;
  });
  // Only the end of the tail, while the rest of him is perfectly still.
  const twitch = () => play('tail', 1700, (t) => { pet().curl = 0.1 * wave(t); });
  const flick = () => play('ear', 340, (t) => { pet().ear = -0.55 * wave((t * 2) % 1); }).then(() => { pet().ear = 0; });
  const lids = (shut: number) => {
    pet().blink = shut;
    if (here.nook && !leaping) rest();
  };
  const blink = () => play('eye', 260, (t) => lids(wave(t) ** 0.4)).then(() => lids(0));
  /** Round to the other side, on his feet. His head goes first, then a paw
      crosses over and the rest of him follows. */
  async function turn(way: 1 | -1, ms = 140) {
    const from = pet().way, s = size();
    if (from === way) return true;
    acting = true;
    // The middle of a turn is ahead of the middle of his picture.
    for (const [frame, side, ahead] of [[TURN, from, 0], [TURN + 1, from, 0.05], [TURN, way, 0]] as const)
      if (!(await play('cat', ms, () => { Object.assign(pet(), { frame, way: side, x: here.x - ahead * from * s, nod: 0 }); }))) return false;
    acting = false;
    rest();
    return true;
  }
  // The books beside the box feel it when he comes or goes.
  async function jolt() {
    const { plan, books } = stage(), row = plan.rowY.indexOf(plan.nook.y);
    // On a phone the box stands behind the lamp, away from the books.
    const beside = books.filter((b) => b.row === row && row < plan.bays[0].to && !b.out && Math.abs(b.item.x - plan.nook.x) < BOX / 2 + 0.4)
      .map((book) => ({ book, way: Math.sign(book.item.x - plan.nook.x) }));
    const lean = (t: number) => {
      for (const { way, book } of beside) {
        book.tip = way * -0.09 * Math.abs(Math.sin(t * 9)) * Math.exp(-4 * t) * (1 - t);
        stage().move(book);
      }
    };
    await play('book', 900, lean);
    lean(1);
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
  const ease = (from: number, to: number, ms: number, look = gaze) => {
    const was = gaze;
    return play('depth', ms, (t) => {
      const k = t * t * (3 - 2 * t);
      depth = mix(from, to, k);
      gaze = mix(was, look, k);
      rest();
    });
  };
  /** He looks out again, a little at a time, once it has been quiet. */
  async function emerge(ms: number) {
    acting = true;
    wary = sleepy = false;
    const quiet = async (pause: number) => {
      do if (!(await play('cat', pause, () => {}))) return false;
      while (performance.now() - shaken < 900);
      return true;
    };
    if (!(await quiet(ms)) || !(await ease(depth, Math.min(depth, 0.5), 520, 0)) || !(await play('cat', 380, () => {}))) return;
    void blink();
    // Now and then one side is enough.
    const side = Math.random() < 0.5 ? -1 : 1;
    for (const look of Math.random() < 0.35 ? [side] : [side, -side])
      if (!(await ease(depth, depth * 0.8, 240, look)) || !(await play('cat', wait(250, 700), () => {}))) return;
    if (!(await ease(depth, 0, 460, 0))) return;
    acting = false;
    next = performance.now() + wait(2400, 4200);
  }
  async function duck() {
    acting = true;
    wary = true;
    for (const key of ['eye', 'ear', 'cat', 'depth']) drive.cancel(key);
    pet().blink = 0;
    rest();
    if (!(await play('cat', 90, () => {})) || !(await ease(depth, 1, 130))) return;
    void emerge(wait(1100, 2000));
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
        frame: t < 0.1 ? 2 : t < 0.62 ? 3 : 2, tuck: 1, ...low(up * 2.05 - 0.6), x: here.x + up * 0.45,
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
    if (all.length < 2) return void flinch();
    // Up to the top, then down again, a board at a time.
    if (spot === all.length - 1) climb = -1;
    if (spot === 0) climb = 1;
    const from = here, to = all[spot + climb];
    if (!(await turn(to.x > from.x ? 1 : -1, 90))) return;
    acting = true;
    if (!(await play('cat', 720, (t) => { Object.assign(pet(), leap(t, from, to, size())); }))) return;
    spot += climb;
    here = to;
    report();
    await landed();
  }
  /** Low at once, and then not a move for a long while. */
  async function flinch() {
    acting = true;
    void flick();
    if (!(await play('cat', 420, (t) => {
      stand(CROUCH, 'fore');
      Object.assign(pet(), { nod: 0, squash: 0.09 * (1 - smooth(0.25, 1, t)) });
    }))) return;
    acting = false;
    next = still = performance.now() + wait(4000, 7000);
  }
  async function landed() {
    if (!(await recover())) return;
    acting = false;
    // Then he does not move at all for a while.
    next = performance.now() + (Math.random() < 0.5 ? wait(4000, 7000) : wait(2400, 4800));
  }
  let climb = 1;

  /** Someone reaches for him. */
  function tease() {
    touched = shaken = performance.now();
    if (here.nook && !leaping && !wound && !wary && depth < 0.8) return void duck();
    if (here.nook || !free()) return;
    if (piece()?.moth) moth.until = touched + 6000;
    void (inside ? hide() : hop());
  }
  function idle(now: number) {
    const dice = Math.random(), alone = now - touched > 8000;
    if (!here.nook && !inside) rest();
    // Something is not right. He holds still and stares, without a blink.
    if (!inside && !sleepy && Math.random() < 0.4) {
      if (!here.nook) void twitch();
      next = now + wait(4000, 7000);
      return;
    }
    void blink();
    if (here.nook) {
      sleepy = now - touched > 24000;
      if (dice < 0.5) void flick();
    }
    // He only plays when he thinks nobody is looking.
    else if (inside) void (alone && dice < 0.6 ? pounce() : hide());
    else if (piece()?.kind === 'steps' && dice < 0.5) void hop();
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
    if (state.lamp < 0.9 && !state.slide) return false;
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
    if (here.nook && free()) {
      if (!met) {
        met = true;
        void emerge(1500);
      }
      const dx = beam.x - here.x, far = Math.hypot(dx, beam.y - here.y - 1), to = clamp(dx / 1.5, -2, 2) * (far < 9 ? 1 : 0.5);
      if (Math.abs(to - gaze) > 0.02) {
        gaze += (to - gaze) * 0.14;
        busy = true;
      }
      rest();
      if (now > next) idle(now);
    } else if (free()) {
      // What it is looking at: the moth, the yarn or the light.
      const [ex, ey] = stage().cat.eyeAt(cat, size());
      const watching = hunting() ? { x: moth.x + left, y: moth.y }
        : thing?.yarn && Math.abs(yarn.speed) > 0.03 ? { x: thing.yarn.position.x + left + yarn.angle * 7.4, y: here.y + 3 } : beam;
      const dx = (watching.x - ex) * cat.way, dy = watching.y - ey, near = Math.exp(-(dx * dx + dy * dy) / 40);
      const to = clamp(Math.atan2(dy, Math.max(dx, 1.1)), -0.32, 0.36) * near;
      if (Math.abs(to - cat.nod) > 0.004) {
        cat.nod += (to - cat.nod) * 0.13;
        busy = true;
      }
      // He makes sure first, and does not turn back and forth.
      if (now - touched > 1500 || inside || !here.turns || dx > -1.6 || near < 0.35) behind = now;
      else busy = true;
      if (now - behind > 400 && now > still) {
        still = now + 2500;
        void turn(-cat.way as 1 | -1);
      }
      if (now > next) idle(now);
    }
    return busy || !free() || Math.max(120, next - now);
  }
  function flutter(now: number, dt: number, x: number, y: number, { group, wings, home: up }: NonNullable<Piece['moth']>) {
    const awake = now < moth.until, sill = here.y, home = { x: 0, y: up };
    if (!awake && !moth.on) return false;
    if (!moth.on) {
      moth.on = true;
      if (free()) rest();
    }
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
    const asleep = !awake && Math.hypot(home.x - moth.x, home.y - moth.y) < 0.03;
    const open = asleep ? 0.5 : 0.25 + 1.05 * Math.abs(Math.sin(now * 0.021));
    wings[0].rotation.y = -open;
    wings[1].rotation.y = open;
    group.position.set(moth.x, moth.y, awake ? 0.55 : mix(0.55, -0.61, clamp(1 - Math.hypot(home.x - moth.x, home.y - moth.y), 0, 1)));
    group.rotation.z = clamp(-dx * 9, -0.5, 0.5);
    if (asleep) moth.on = false;
    if (asleep && free()) rest();
    return !asleep;
  }
  return {
    settle, follow, wind, unwind, tease, live,
    /** The light moved, by this much. */
    lit(dx: number) {
      const now = performance.now(), thing = piece();
      if (now - touched > 30000) next = Math.min(next, now + 900);
      touched = now;
      sleepy = false;
      const speed = Math.hypot(aim.beamX - light.x, aim.beamY - light.y) / Math.max(8, now - light.at) * 1000;
      Object.assign(light, { x: aim.beamX, y: aim.beamY, at: now });
      if (!drive.stage || leaping) return;
      // Anything quick and close is danger. A slow light is only suspicious.
      const s = here.nook ? 1.05 : size() * 0.3, close = Math.hypot(aim.beamX - here.x, aim.beamY - here.y - s) < s + 0.5;
      if (close && speed > 5) {
        const again = now - shaken > 2500;
        shaken = now;
        // Also when he was only just looking out again.
        if (here.nook && !wound && !wary && depth < 0.8) void duck();
        else if (!here.nook && !inside && free() && again) void hop();
      }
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
  };
}
