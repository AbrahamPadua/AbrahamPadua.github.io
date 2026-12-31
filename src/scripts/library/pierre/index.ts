// Pierre, from his films. He sits in his box, at the window or in the carton,
// and does one small thing now and then. On a phone he sits on top of the
// bookcases instead, as phone.ts says. Where the room is neither of the two,
// antics.ts plays him.
import { linear, type Drive } from '../drive';
import { clamp, type Rect } from '../layout';
import { REST, ROOM, arrive, beside, facing, lead, small, type Move, type Place } from './moves';
import type { Tick } from './films';
import { createHouse, type House } from './phone';

interface Act extends Move {
  i: number; // Which tick he is at.
  seen: number;
  loose: boolean; // The view has gone on without him.
  still: boolean; // He is in his place, and could leave it at any moment.
  cored: (arrived: boolean) => void;
}
const between = (from: number, to: number) => from + Math.random() * (to - from);

/** carry moves the view, show takes it to another case, and lost says that
    his films did not come. */
export function createPierre(drive: Drive, moved: (rect: Rect) => void, carry: (slide: number) => void, show: (k: number) => void, lost: () => void) {
  const { aim } = drive, stage = () => drive.stage!;
  let at = 0, due: number | null = null, act: Act | null = null;
  let met = false, gaze = 0, before = 0, next = 0, calm = 0, missing = false;
  let loading = false;
  let house: House | null = null; // Only on a phone.
  const light = { x: 0, y: 0, at: 0 };

  // shortcut: his films need about 370 MB of graphics memory, so a small
  // computer keeps the model. Compressed textures would lift this. The set for
  // a phone needs 70 MB. Safari does not say how much memory there is.
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  function fits() {
    const { perches, pieces, plan } = stage();
    const same = (a: number, b: number) => Math.abs(a - b) < 0.01;
    if (missing) return false;
    if (drive.lens.tall) return memory >= 4;
    return memory >= 8 && pieces.length === 2 && pieces[0].kind === 'window' && pieces[1].kind === 'box' && same(plan.nook.y, ROOM.nook)
      && ROOM.places.every(([x, y], k) => same(perches[k + 1][0].x, x) && same(perches[k + 1][0].y, y));
  }
  const draw = (tick: Tick | null) => { stage().tick = tick && (house ? tick : beside(tick, stage().plan.nook.x)); };
  const rest = () => (house && at ? house.rest(at) : REST[at as Place]);
  /** The middle of him, where he sits. */
  function heart(): [x: number, y: number] {
    const { nook: { x, y }, bays, inner } = stage().plan;
    if (!at) return [x, y + 1.05];
    return house ? [bays[at].x + inner - 1.2, 0.9] : at === 1 ? [12.2, -5.5] : [26.9, -6.1];
  }
  function report() {
    const { x, y } = stage().plan.nook;
    if (house && at) return moved([heart()[0] - 1.1, 1.75, 2.2, 1.6]);
    moved(([[x - 0.8, y + 1.85, 1.6, 1.6], [10.9, -4.3, 2.7, 2.3], [25.7, -5.1, 2.4, 2.2]] as Rect[])[at]);
  }
  function play({ list, core }: Move, still = false) {
    act?.cored(false);
    before = performance.now();
    return new Promise<boolean>((cored) => {
      act = { list, core, still, i: 0, seen: -1, loose: false, cored };
      drive.kick();
    });
  }
  const little = (name: keyof typeof small) =>
    void play({ list: house && at ? house.small(name as 'blink', at) : small[name], core: 0 }, house ? at > 0 : at === 1);
  const coming = (from: number, to: number) => (house ? house.arrive(from, to) : arrive(from as Place, to as Place));
  function stop() {
    act?.cored(false);
    act = null;
  }
  // Also again after the graphics card has dropped them.
  function load() {
    if (loading || stage().filmed) return;
    loading = true;
    stage().loadFilms().catch(() => {
      missing = true;
      lost();
    }).finally(() => {
      loading = false;
      drive.kick();
    });
  }
  /** Where he was left, without a move. */
  function settle(k: number) {
    stop();
    house = drive.lens.tall ? createHouse(stage().plan) : null;
    at = clamp(k, 0, stage().perches.length - 1);
    due = null;
    gaze = 0;
    next = performance.now() + between(3000, 5000);
    // The room does not wait for his films. Until they are here he is hiding.
    load();
    met ||= at > 0 && stage().filmed;
    draw(met ? rest() : null);
    report();
  }
  /** The view is on its way there by itself. He comes after it. */
  function follow(k: number) {
    due = k;
    if (act) act.loose = true;
    drive.kick();
  }
  /** He takes the view along, if he is ready to. Resolves once it is there. */
  function go(k: number) {
    const film = house ? house.lead(at, k) : lead[at as Place][k as Place];
    if (!film || busy() || Math.abs(stage().state.slide - at) > 0.01) return;
    return play(film).then((arrived) => {
      if (!arrived) return false;
      at = k;
      report();
      return true;
    });
  }
  // The carton gives when he lands in it, and the yarn above it swings.
  function bump(k: number) {
    const { box, yarn } = stage().pieces[1];
    void drive.tween('carton', 1, 700, () => 0, (t) => {
      const q = Math.exp(-4.5 * t) * Math.sin(t * 26) * (1 - t);
      box!.rotation.z = k * q * 0.045;
      box!.scale.set(1 + Math.abs(k) * q * 0.05, 1 - Math.abs(k) * q * 0.07, 1);
    }, linear);
    void drive.tween('yarn', 1, 12000, () => 0, (t) => { yarn!.rotation.z = 0.022 * Math.sin(t * 30) * Math.exp(-3.24 * t) * (1 - t); }, linear);
  }
  /** Every frame. True while something is still moving, or the time until something will. */
  function live(now: number): boolean | number {
    const { state, plan } = stage(), dt = clamp(now - before, 0, 100);
    before = now;
    load();
    if (!stage().filmed || (state.lamp < 0.9 && !state.slide)) return false;
    if (due !== null && Math.abs(state.slide - due) < 0.15 && (!act || act.i >= act.core)) {
      const from = at;
      at = due;
      due = null;
      report();
      if (from !== at) {
        met = true;
        void play(coming(from, at));
      }
    }
    if (!met) {
      met = true;
      void play(at ? coming(house || at === 2 ? at - 1 : 2, at) : { list: small.emerge, core: 0 });
    }
    if (act) {
      const { list, core, seen, loose, cored } = act, i = Math.min(list.length - 1, Math.floor(act.i += dt * 0.06));
      for (let k = seen + 1; k <= i; k++) if (list[k].bump) bump(list[k].bump!);
      act.seen = i;
      if (!loose && list[i].slide !== undefined) carry(list[i].slide!);
      draw(list[i]);
      if (i >= core) cored(true);
      if (act.i < list.length) return true;
      act = null;
      gaze = 0;
      next = now + between(5000, 9000);
      draw(rest());
    }
    if (due !== null) return true;
    if (at === 0) {
      // His head goes after the torch, a little behind it, and not for every small move.
      const to = clamp((state.beam.x - plan.nook.x) / 1.9, -1, 1), want = Math.sign(to) * Math.max(0, (Math.abs(to) - 0.5) * 2);
      const moving = Math.abs(want - gaze) > 0.01;
      if (moving) gaze += (want - gaze) * (1 - 0.91 ** (dt * 0.06));
      draw(facing(gaze));
      return moving;
    }
    if (now > next) little(at === 2 && !house ? 'peer' : (['blink', 'ear', 'tail'] as const)[Math.floor(Math.random() * 3)]);
    return !!act || Math.max(120, next - now);
  }
  const busy = () => !stage().filmed || !met || due !== null || (act && !act.still);
  return {
    fits, settle, follow, lead: go, live, stop, unwind() {},
    /** A swipe has the view now. */
    wind() { if (act) act.loose = true; },
    /** Someone reaches for him. At the window he bolts for his box. */
    tease() {
      if (busy()) return;
      if (house && at) little('flinch');
      else if (at === 1) show(0);
      else little(at ? 'hide' : 'startle');
    },
    /** The light moved. Anything quick and close is danger. */
    lit() {
      const now = performance.now(), speed = (Math.hypot(aim.beamX - light.x, aim.beamY - light.y) / Math.max(8, now - light.at)) * 1000;
      Object.assign(light, { x: aim.beamX, y: aim.beamY, at: now });
      if (speed < 5 || busy() || now < calm) return;
      const [cx, cy] = heart();
      if (Math.hypot(aim.beamX - cx, aim.beamY - cy) > 1.6) return;
      calm = now + 3500;
      little(!at ? 'startle' : house || at === 1 ? 'flinch' : 'hide');
    },
  };
}
