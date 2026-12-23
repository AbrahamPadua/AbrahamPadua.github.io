// The bedroom on the homepage. The lamp wakes as the section comes into view
// and the pointer is a torch. The bookcases stand along the wall, one to a
// slide, and any of them opens into the library.
import { bookPath } from '../../content/books';
import { createAntics } from './antics';
import { capable, cover, createDrive, ease, element, linear, still } from './drive';
import { entryId, plainClick } from './history';
import { PITCH, clamp, mix, rowScroll, type Plan } from './layout';
import { watchSwipes } from './slides';
import type { Mover } from './stage';

export function setupNight(section: HTMLElement) {
  const view = section.querySelector<HTMLElement>('.night-view')!, all = section.querySelector<HTMLAnchorElement>('.all-books')!;
  const root = document.documentElement, address = all.getAttribute('href')!;
  const door = section.querySelector<HTMLTemplateElement>(':scope > template')!.content.firstElementChild!.cloneNode(true) as HTMLElement;
  // The top of the library page, shown over the case while it opens.
  const masthead = document.querySelector('.masthead')!.cloneNode(true) as HTMLElement;
  masthead.removeAttribute('id');
  door.prepend(masthead);
  // Coming back from the library, the lamp is still on.
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const returning = visit?.type === 'back_forward' || new RegExp('^' + location.origin + address).test(document.referrer);
  const pager = section.querySelector<HTMLElement>('.night-pager')!, paws = pager.querySelector<HTMLElement>('.paws')!;
  const [before, after] = pager.querySelectorAll<HTMLButtonElement>('[data-step]');
  const paw = pager.querySelector('template')!;
  let lampButton: HTMLButtonElement | undefined, catButton: HTMLButtonElement | undefined;
  // The case in view, and the cases it was counted from.
  let slide = 0, along: Plan | undefined, pointer = false;
  let lit = false, touched = false, half = false, opening = false, watching = false, started = false, failed = false;
  // While the case opens: how far the section was from the top of the
  // window, and which part of the library it opens on.
  let offset = 0, scroll = 0;

  const headBottom = () => door.lastElementChild!.getBoundingClientRect().bottom - door.getBoundingClientRect().top;
  const drive = createDrive(view, {
    side: true,
    pose() {
      const { lens } = drive, { state, plan } = drive.stage!, { open } = state, near = lens.home(state.slide);
      if (!open) return near;
      const far = lens.shelf(scroll, headBottom()), y = near.y + offset / near.ppu, own = plan.bays[state.anchor];
      // Interpolate the scale geometrically, so the push has an even speed.
      return {
        ppu: near.ppu * (far.ppu / near.ppu) ** open,
        x: mix(near.x, far.x + own.x, open), y: mix(y, far.y + own.y, open),
      };
    },
    // Dark, under the lamp, with the torch, and by the moon at the next case.
    looks: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 0, 1]],
    live: (now) => (opening || !started ? false : antics.live(now)),
    href: (book) => (book.row < 0 ? bookPath(book.item.book) : address + '#' + book.item.book.slug),
    extras(overlay, lamp) {
      const { plan } = drive.stage!;
      overlay.prepend(...plan.bays.map(({ from, to, x, y }) => cover(
        element('a', { href: address, tabindex: '-1', 'aria-hidden': 'true' }),
        [x, y - from * PITCH + 0.16, plan.inner, (to - from) * PITCH]
      )));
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
      catButton = element('button', { type: 'button', 'aria-label': 'Play with the cat', class: 'cat' });
      catButton.addEventListener('click', antics.tease);
      overlay.append(catButton);
      // Whatever stands by the bed is only in view from there.
      for (const thing of overlay.querySelectorAll<HTMLElement>(':scope > a:not([aria-hidden]), :scope > [aria-label=Lamp]'))
        thing.addEventListener('focus', () => show(0));
      arrange(plan);
    },
    // The view and the torch follow the keyboard along the shelves.
    focused(book) {
      if (book.row < 0) return;
      const { plan } = drive.stage!, k = bayOf(book);
      touched = true;
      show(k);
      drive.aim.beamX = plan.bays[k].x + book.item.x;
      drive.aim.beamY = plan.bays[k].y + plan.rowY[book.row] + 1.1;
      if (drive.stage!.state.torch < 1) void torch(1);
    },
  });
  const antics = createAntics(drive, (rect) => { if (catButton) cover(catButton, rect); });
  const bayOf = ({ row }: Mover) => drive.stage!.plan.bays.findIndex(({ to }) => row < to);
  const place = () => drive.stage!.perches[0]?.[0] ?? { x: 4, y: -2.7 };

  /* One case to a slide. */
  function arrange(plan: Plan) {
    if (along === plan) return antics.settle(slide);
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
    antics.settle(slide);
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
  function show(to: number, thrown = false) {
    const { stage } = drive;
    if (!stage || opening) return;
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
    void antics.follow(slide, thrown);
    if (stage.state.torch < 1) void torch(1, 500);
    void glide(slide, thrown ? 900 : 1050, thrown ? out : ease).then((done) => {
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
    free: () => started && !opening,
    open: (way) => slide + way >= 0 && slide + way < (along?.bays.length ?? 1),
    threshold: () => clamp(drive.lens.w * 0.2, 64, 150),
    lean(way, progress, pixels) {
      drive.cancel('sweep');
      drive.cancel('slide');
      drive.pull(null);
      carry(slide - pixels / (drive.lens.apart * drive.lens.ppu));
      antics.wind(way, progress);
      drive.kick();
    },
    back() {
      antics.unwind();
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
  async function arrive() {
    if (lit || !started || !drive.stage || !half) return;
    const { stage, aim } = drive;
    switchOn();
    await wake();
    // Once the lights are steady, link the torch alone and the case as it opens.
    const later = () => void stage.warm([0, 1, 0], [0, 1, 0, 1], [1, 1, 0.5], [1, 0, 1]);
    if (touched || opening || slide) return void torch(1).then(later);
    // The torch then takes one look along the shelf, as far as the cat.
    const { beam } = stage.state, end = place();
    aim.beamX = beam.x = 0.8;
    aim.beamY = beam.y = -4.6;
    void torch(1, 700);
    void drive.tween('sweep', 1, 3400, () => 0, (v) => {
      if (touched || opening || slide) return;
      aim.beamX = mix(0.8, end.x + 0.5, v);
      aim.beamY = mix(-4.6, end.y + 0.75, v ** 1.6);
    }, (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), 200).then(later);
  }
  function point(x: number, y: number, lean: boolean) {
    const { stage, aim, lens } = drive;
    if (!stage || opening) return;
    const box = view.getBoundingClientRect(), px = x - box.left, py = y - box.top;
    touched = true;
    const was = aim.beamX;
    [aim.beamX, aim.beamY] = lens.toWorld(px, py);
    antics.lit(aim.beamX - was);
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
    if (!drive.stage || opening || pointerType === 'touch') return;
    drive.aim.x = drive.aim.y = 0;
    void torch(slide ? 0.8 : 0.45, 500);
  });
  /* Opening is one camera move on this page. The library then takes over
     from the same frame, under its own address. */
  async function open(url: string, book?: Mover) {
    const { stage, lens } = drive;
    if (!stage || opening) return;
    opening = true;
    drive.cancel('sweep');
    // The case that was chosen stays put and the others stack around it.
    stage.state.anchor = book ? bayOf(book) : slide;
    drive.lens.held = true;
    document.head.append(element('link', { rel: 'prefetch', href: url.split('#')[0] }));
    offset = section.getBoundingClientRect().top;
    document.body.append(door);
    // Keep the place of a scrollbar, if there is one, while it is away.
    root.style.scrollbarGutter = innerWidth > root.clientWidth ? 'stable' : '';
    root.dataset.opening = '';
    await drive.size();
    const { bays } = stage.plan;
    scroll = book || slide ? Math.round(rowScroll(lens, stage.plan, book ? book.row : bays[slide].from, headBottom())) : 0;
    door.style.top = -scroll + 'px';
    switchOn();
    if (stage.state.lamp < 1) {
      void glow(1, 300);
      void rise(1, 600);
    }
    drive.pull(null);
    if (!(await swing(1, 1650))) return;
    try {
      sessionStorage.setItem('library-door', JSON.stringify({ url, scroll, from: entryId(), at: Date.now(), width: innerWidth, height: innerHeight }));
    } catch { /* The library can still open without the matching frame. */ }
    location.assign(url);
  }
  const swing = (to: number, ms: number) =>
    drive.tween('open', to, ms, () => drive.stage!.state.open, (v) => {
      drive.stage!.state.open = v;
      drive.stage!.lampShadow();
    });
  async function close() {
    if (!drive.stage || !opening) return;
    if (!(await swing(0, 1100))) return;
    opening = false;
    door.remove();
    delete root.dataset.opening;
    root.style.scrollbarGutter = '';
    offset = 0;
    drive.lens.held = false;
    await drive.size();
  }
  section.addEventListener('click', (event) => {
    const target = (event.target as Element).closest<HTMLAnchorElement>('a');
    if (!target || event.defaultPrevented || !drive.stage || !plainClick(event)) return;
    const url = new URL(target.href);
    if (url.pathname !== address) return;
    event.preventDefault();
    void open(url.href, url.hash ? drive.find(url.hash.slice(1)) : undefined);
  });
  addEventListener('keydown', ({ key }) => { if (key === 'Escape') void close(); });
  // Back finds this page as it was left, with the case open. Let it close.
  addEventListener('pageshow', ({ persisted }) => { if (persisted) void close(); });
  addEventListener('pagehide', ({ persisted }) => { if (!persisted) drive.stage?.destroy(); });

  async function load() {
    try {
      const { state, plan } = await drive.start();
      started = true;
      if (returning) {
        switchOn();
        slide = clamp(Number(history.state?.shelf) || 0, 0, plan.bays.length - 1);
        state.slide = slide;
        state.lamp = state.rise = 1;
        state.torch = slide ? 1 : 0.45;
        drive.aim.beamX = state.beam.x = plan.bays[slide].x + drive.lens.inner - 1.4;
        mark();
        antics.settle(slide);
      }
      drive.kick();
      requestAnimationFrame(() => { section.dataset.stage = 'ready'; });
      void arrive();
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Using the still nightstand', error);
      failed = true;
      prepare();
    }
  }
  function prepare() {
    if (failed || !capable()) {
      section.dataset.stage = 'still';
      return;
    }
    section.dataset.stage = drive.stage ? 'ready' : 'dark';
    if (watching) return drive.kick();
    watching = true;
    // Start well before it is needed. The books are printed between frames.
    // A jump to this section can report both sides of it at once. The last one counts.
    new IntersectionObserver((entries, observer) => {
      if (!entries.at(-1)!.isIntersecting) return;
      observer.disconnect();
      void load();
    }, { rootMargin: '150% 0px' }).observe(section);
    new IntersectionObserver((entries) => {
      const entry = entries.at(-1)!;
      half = entry.intersectionRatio > 0.5;
      drive.visible = entry.isIntersecting || opening;
      void arrive();
    }, { threshold: [0, 0.52] }).observe(section);
  }
  prepare();
  still.addEventListener('change', prepare);
}
