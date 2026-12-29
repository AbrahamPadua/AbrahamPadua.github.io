// The bedroom on the homepage. The lamp wakes as the section comes into view
// and the pointer is a torch. The bookcases stand along the wall, one to a
// slide, and a book with notes opens in front of them.
import { createAntics } from './antics';
import { createPierre } from './pierre';
import { capable, cover, createDrive, ease, element, linear, still } from './drive';
import { plainClick } from './history';
import { clamp, mix, type Plan, type Rect } from './layout';
import { read } from './reader';
import { watchSwipes } from './slides';
import type { Mover } from './stage';

export function setupNight(section: HTMLElement) {
  const view = section.querySelector<HTMLElement>('.night-view')!;
  // Coming back from a book, the lamp is still on and its case is in view.
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const from = document.referrer.startsWith(location.origin) ? /\/library\/([^/]+)\/$/.exec(document.referrer)?.[1] : undefined;
  const returning = visit?.type === 'back_forward' || !!from;
  const photo = section.querySelector<HTMLImageElement>('.night-still img')!;
  const pager = section.querySelector<HTMLElement>('.night-pager')!, paws = pager.querySelector<HTMLElement>('.paws')!;
  const [before, after] = pager.querySelectorAll<HTMLButtonElement>('[data-step]');
  const paw = pager.querySelector('template')!;
  let lampButton: HTMLButtonElement | undefined, catButton: HTMLButtonElement | undefined;
  // The case in view, and the cases it was counted from.
  let slide = 0, along: Plan | undefined, pointer = false;
  let lit = false, touched = false, half = false, near = false, watching = false, loading = false, started = false, failed = false;

  const drive = createDrive(view, {
    pose: () => drive.lens.home(drive.stage!.state.slide),
    // Dark, under the lamp, with the torch, and by the moon at the next case.
    looks: [[0, 0], [1, 0], [1, 1], [1, 1, 1]],
    read,
    dropped: prepare,
    live: (now) => (started ? cat.live(now) : false),
    extras(overlay, lamp) {
      lampButton = cover(element('button', { type: 'button', 'aria-label': 'Lamp', 'aria-pressed': String(lit) }), lamp);
      lampButton.addEventListener('click', () => {
        lit = !lit;
        lampButton!.setAttribute('aria-pressed', String(lit));
        if (lit) void wake(true);
        else {
          glow(0, 130);
          rise(0, 900);
        }
      });
      overlay.prepend(lampButton);
      catButton = element('button', { type: 'button', 'aria-label': 'Reach for Pierre, the cat', class: 'cat' });
      catButton.addEventListener('click', () => cat.tease());
      overlay.append(catButton);
      // Whatever stands by the bed is only in view from there.
      for (const thing of overlay.querySelectorAll<HTMLElement>(':scope > [data-book], :scope > [aria-label=Lamp]'))
        thing.addEventListener('focus', () => show(0, false, true));
      arrange(drive.stage!.plan);
    },
    // The view and the torch follow the keyboard along the shelves.
    focused(book) {
      if (book.row < 0) return;
      const { plan } = drive.stage!, k = bayOf(book);
      touched = true;
      show(k, false, true);
      drive.aim.beamX = plan.bays[k].x + book.item.x;
      drive.aim.beamY = plan.bays[k].y + plan.rowY[book.row] + 1.1;
      if (drive.stage!.state.torch < 1) void torch(1);
    },
  });
  const reach = (rect: Rect) => { if (catButton) cover(catButton, rect); };
  const antics = createAntics(drive, (rect) => { if (cat === antics) reach(rect); });
  const pierre = createPierre(drive, reach, carry, show, seat);
  let cat: typeof antics | typeof pierre = antics;
  /** The cat for this window takes his place. */
  function seat() {
    pierre.stop();
    cat = pierre.fits() ? pierre : antics;
    drive.stage!.filming = cat === pierre;
    cat.settle(slide);
  }
  const bayOf = ({ row }: Mover) => drive.stage!.plan.bays.findIndex(({ to }) => row < to);
  const place = () => drive.stage!.perches[0]?.[0] ?? { x: 4, y: -2.7 };

  /* One case to a slide. */
  function arrange(plan: Plan) {
    if (along === plan) return seat();
    along = plan;
    // A different window can hold more or fewer shelves to a case.
    slide = Math.min(slide, plan.bays.length - 1);
    drive.stage!.state.slide = slide;
    paws.replaceChildren(...plan.bays.map(({ from, to }, k) => {
      const [first, last] = [from, to - 1].map((row) => plan.shelves[row].label);
      const button = element('button', { type: 'button', 'aria-label': first === last ? first : first + (Number(last) ? ' to ' : ' and ') + last.toLowerCase() }, paw.content.cloneNode(true));
      button.addEventListener('click', () => show(k));
      return button;
    }));
    pager.hidden = plan.bays.length < 2;
    mark();
    seat();
  }
  function mark() {
    const last = paws.children.length - 1;
    [...paws.children].forEach((button, k) => {
      if (k === slide) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    });
    for (const [button, end] of [[before, slide === 0], [after, slide === last]] as const) button.setAttribute('aria-disabled', String(end));
  }
  // The torch is carried along, so it keeps its place in the window.
  function carry(to: number) {
    const { state } = drive.stage!, dx = (to - state.slide) * drive.lens.apart;
    state.slide = to;
    state.beam.x += dx;
    drive.aim.beamX += dx;
  }
  const glide = (to: number, ms: number, curve = ease) =>
    drive.tween('slide', to, ms, () => drive.stage!.state.slide, carry, curve);
  const out = (t: number) => 1 - (1 - t) ** 3.4;
  /** Thrown by a swipe, or in a hurry for the keyboard, the view does not wait
      for the cat. */
  function show(to: number, thrown = false, hurried = false) {
    const { stage } = drive;
    if (!stage) return;
    to = clamp(to, 0, stage.plan.bays.length - 1);
    if (to === slide) return void (thrown && glide(slide, 420, out));
    slide = to;
    mark();
    try { history.replaceState({ ...history.state, shelf: slide }, ''); } catch { /* It opens at the bed next time. */ }
    if (!lit) switchOn();
    if (stage.state.lamp < 1 && !drive.running('lamp')) {
      void glow(1, 500);
      void rise(1, 700);
    }
    drive.pull(null);
    drive.cancel('sweep');
    drive.cancel('slide');
    const led = !thrown && !hurried && 'lead' in cat ? cat.lead(slide) : undefined;
    if (!led) void cat.follow(slide, thrown);
    if (stage.state.torch < 1) void torch(1, 500);
    void (led ?? glide(slide, thrown ? 900 : 1050, thrown ? out : ease)).then((done) => {
      // With no pointer to hold it, the torch takes a look by itself.
      if (done && !pointer) void sweep();
    });
  }
  function sweep() {
    const { plan } = drive.stage!, { aim } = drive, own = plan.bays[slide], row = Math.min(own.from + 1, own.to - 1);
    const from = { x: aim.beamX, y: aim.beamY }, y = own.y + plan.rowY[row] + 1.2;
    return drive.tween('sweep', 1, 2600, () => 0, (v) => {
      aim.beamX = v < 0.3 ? mix(from.x, own.x + 0.9, v / 0.3) : mix(own.x + 0.9, own.x + plan.inner * 0.56, (v - 0.3) / 0.7);
      aim.beamY = mix(from.y, y, Math.min(1, v / 0.3));
    }, ease);
  }
  const step = (way: 1 | -1) => show(slide + way);
  before.addEventListener('click', () => step(-1));
  after.addEventListener('click', () => step(1));
  watchSwipes(view, {
    free: () => started,
    open: (way) => slide + way >= 0 && slide + way < (along?.bays.length ?? 1),
    threshold: () => clamp(drive.lens.w * 0.2, 64, 150),
    lean(way, progress, pixels) {
      drive.cancel('sweep');
      drive.cancel('slide');
      drive.pull(null);
      carry(slide - pixels / (drive.lens.apart * drive.lens.ppu));
      cat.wind(way, progress);
      drive.kick();
    },
    back() {
      cat.unwind();
      void glide(slide, 460, out);
    },
    go: (way) => show(slide + way, true),
  });

  /* The lamp lifts its head, blinks once and looks down at the books. */
  const glow = (to: number, ms: number, curve = linear, delay = 0) =>
    drive.tween('lamp', to, ms, () => drive.stage!.state.lamp, (v) => { drive.stage!.state.lamp = v; }, curve, delay);
  const torch = (to: number, ms = 300) =>
    drive.tween('torch', to, ms, () => drive.stage!.state.torch, (v) => { drive.stage!.state.torch = v; });
  const settle = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
  const rise = (to: number, ms: number, curve = ease, delay = 0) =>
    drive.tween('rise', to, ms, () => drive.stage!.state.rise, (v) => {
      drive.stage!.state.rise = v;
      drive.stage!.lampShadow();
    }, curve, delay);
  async function wake(quick = false) {
    const up = rise(1, quick ? 700 : 1050, settle, quick ? 0 : 260);
    if (!(await glow(0.5, 90, linear, quick ? 240 : 760))) return;
    if (!(await glow(0.08, 100, linear, 50))) return;
    if (!(await glow(1, 700, (t) => 1 - (1 - t) ** 3, 80))) return;
    await up;
  }
  function switchOn() {
    lit = true;
    lampButton?.setAttribute('aria-pressed', 'true');
  }
  // The lamp is on already, after a book or in the photograph.
  function settled() {
    const stage = drive.stage!, { state } = stage;
    switchOn();
    for (const key of ['lamp', 'rise']) drive.cancel(key);
    state.lamp = state.rise = 1;
    state.torch = 1;
    // By the lamp the torch is on the cat, as in the photograph.
    const { x, y } = place();
    drive.aim.beamX = state.beam.x = slide ? stage.plan.bays[slide].x + drive.lens.inner - 1.4 : x + 0.9;
    if (!slide) drive.aim.beamY = state.beam.y = y + 0.95;
    stage.lampShadow();
    seat();
  }
  async function arrive() {
    if (lit || section.dataset.stage !== 'ready' || !half) return;
    const { aim } = drive, stage = drive.stage!;
    switchOn();
    await wake();
    // Once the lights are steady, link the torch alone and the moonlit cases.
    const later = () => void stage.warm([0, 1], [0, 1, 1]);
    if (touched || slide) return void torch(1).then(later);
    // The torch then takes one look along the shelf, as far as the cat.
    const { beam } = stage.state, end = place();
    aim.beamX = beam.x = 0.8;
    aim.beamY = beam.y = -4.6;
    void torch(1, 700);
    void drive.tween('sweep', 1, 3400, () => 0, (v) => {
      if (touched || slide) return;
      aim.beamX = mix(0.8, end.x + 0.9, v);
      aim.beamY = mix(-4.6, end.y + 0.95, v ** 1.6);
    }, (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), 200).then(later);
  }
  function point(x: number, y: number, lean: boolean) {
    const { stage, aim, lens } = drive;
    if (!stage) return;
    const box = view.getBoundingClientRect(), px = x - box.left, py = y - box.top;
    touched = true;
    const was = aim.beamX;
    [aim.beamX, aim.beamY] = lens.toWorld(px, py);
    cat.lit(aim.beamX - was);
    if (lean) {
      aim.x = (px / box.width - 0.5) * 0.34;
      aim.y = -(py / box.height - 0.5) * 0.2;
    }
    if (lit && stage.state.lamp > 0.9 && stage.state.torch < 1 && !drive.running('torch')) void torch(1);
    drive.kick();
  }
  for (const type of ['pointermove', 'pointerdown'] as const)
    section.addEventListener(type, (event) => point(event.clientX, event.clientY, event.pointerType !== 'touch'));
  section.addEventListener('touchmove', ({ touches: [finger] }) => point(finger.clientX, finger.clientY, false), { passive: true });
  section.addEventListener('pointerenter', ({ pointerType }) => { pointer = pointerType !== 'touch'; });
  section.addEventListener('pointerleave', ({ pointerType }) => {
    pointer = false;
    if (!drive.stage || pointerType === 'touch') return;
    drive.aim.x = drive.aim.y = 0;
    void torch(slide ? 0.8 : 0.45, 500);
  });
  // Give this place its address before a book opens, so its page leads back here.
  section.addEventListener('click', (event) => {
    if (!event.defaultPrevented && plainClick(event) && (event.target as Element).closest('a')) history.replaceState(history.state, '', '#' + section.id);
  });
  addEventListener('pagehide', ({ persisted }) => { if (!persisted) drive.stage?.destroy(); });

  // Loose sheets may still be falling further up. Both at once would make the
  // sheets stutter, so the room waits for them unless it is already in view.
  async function calm() {
    while (document.querySelector('[data-cascade]') && section.getBoundingClientRect().top > innerHeight)
      await new Promise((resolve) => setTimeout(resolve, 120));
  }
  async function load() {
    try {
      const { state, plan } = await drive.start();
      started = true;
      if (returning) {
        const book = from ? drive.find(from) : undefined;
        slide = clamp(Number(history.state?.shelf ?? (book ? bayOf(book) : 0)), 0, plan.bays.length - 1);
        state.slide = slide;
        settled();
        mark();
      }
      drive.kick();
      requestAnimationFrame(prepare);
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Using the still nightstand', error);
      failed = true;
      prepare();
    }
  }
  // The visitor is here before the room. The photograph stands in, unless the
  // room is only a moment away.
  async function standIn() {
    photo.loading = 'eager';
    try {
      await Promise.all([photo.decode(), new Promise((resolve) => setTimeout(resolve, 500))]);
    } catch { return; /* It stays dark until the room is ready. */ }
    if (!started) section.dataset.photo = '';
  }
  // Start well before it is needed. The books are printed between frames.
  // A jump to this section can report both sides of it at once. The last one counts.
  const approach = new IntersectionObserver((entries) => {
    if (loading || !entries.at(-1)!.isIntersecting) return;
    loading = true;
    approach.disconnect();
    void calm().then(load);
  }, { rootMargin: '150% 0px' });
  // The room rests while the photograph is in its place.
  const look = () => { drive.visible = near && section.dataset.stage !== 'still'; };
  // Never read the motion setting on every frame. Chrome can then drop its
  // change event.
  function prepare() {
    approach.disconnect();
    if (failed || !capable() || drive.stage?.lost) {
      section.dataset.stage = 'still';
      section.dataset.photo = '';
      return look();
    }
    // The room comes up over the photograph with its lamp on.
    if (started && near && 'photo' in section.dataset && drive.stage!.state.lamp < 1) settled();
    section.dataset.stage = started ? 'ready' : 'dark';
    look();
    if (!loading) approach.observe(section);
    if (started) {
      void drive.size();
      void arrive();
    }
    if (watching) return;
    watching = true;
    new IntersectionObserver((entries) => {
      const entry = entries.at(-1)!;
      half = entry.intersectionRatio > 0.5;
      near = entry.isIntersecting;
      look();
      if (near && !started) void standIn();
      void arrive();
    }, { threshold: [0, 0.52] }).observe(section);
  }
  prepare();
  still.addEventListener('change', prepare);
}
