// The nightstand on the homepage. The lamp wakes as the section comes into
// view, the pointer is a torch, and the bookcase opens into the library.
import { bookPath } from '../../content/books';
import { capable, cover, createDrive, ease, element, linear, still } from './drive';
import { entryId, plainClick } from './history';
import { mix, rowScroll, type Rect } from './layout';
import type { Mover } from './stage';

export function setupNight(section: HTMLElement) {
  const view = section.querySelector<HTMLElement>('.night-view')!, all = section.querySelector<HTMLAnchorElement>('.all-books')!;
  const root = document.documentElement, address = all.getAttribute('href')!;
  const door = section.querySelector('template')!.content.firstElementChild!.cloneNode(true) as HTMLElement;
  // The top of the library page, shown over the case while it opens.
  const masthead = document.querySelector('.masthead')!.cloneNode(true) as HTMLElement;
  masthead.removeAttribute('id');
  door.prepend(masthead);
  // Coming back from the library, the lamp is still on.
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const returning = visit?.type === 'back_forward' || new RegExp('^' + location.origin + address).test(document.referrer);
  let lampButton: HTMLButtonElement | undefined;
  let lit = false, touched = false, half = false, opening = false, watching = false, started = false, failed = false;
  // While the case opens: how far the section was from the top of the
  // window, and which part of the library it opens on.
  let offset = 0, scroll = 0;

  const headBottom = () => door.lastElementChild!.getBoundingClientRect().bottom - door.getBoundingClientRect().top;
  const drive = createDrive(view, {
    pose() {
      const { lens } = drive, near = lens.home(), open = drive.stage!.state.open;
      if (!open) return near;
      const far = lens.shelf(scroll, headBottom()), y = near.y + offset / near.ppu;
      // Interpolate the scale geometrically, so the push has an even speed.
      return { ppu: near.ppu * (far.ppu / near.ppu) ** open, x: mix(near.x, far.x, open), y: mix(y, far.y, open) };
    },
    // Dark, under the lamp, and with the torch.
    looks: [[0, 0, 0], [1, 0, 0], [1, 1, 0]],
    href: (book) => (book.row < 0 ? bookPath(book.item.book) : address + '#' + book.item.book.slug),
    extras(overlay, lamp) {
      const { inner, total } = drive.stage!.plan;
      const whole: Rect = [0, 0.16, inner, total];
      overlay.prepend(cover(element('a', { href: address, tabindex: '-1', 'aria-hidden': 'true' }), whole));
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
    },
    // The torch follows the keyboard along the shelf.
    focused(book) {
      if (book.row < 0) return;
      touched = true;
      drive.aim.beamX = book.item.x;
      drive.aim.beamY = drive.stage!.plan.rowY[book.row] + 1.1;
      if (drive.stage!.state.torch < 1) void torch(1);
    },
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
    const later = () => void stage.warm([0, 1, 0], [1, 1, 0.5], [1, 0, 1]);
    if (touched || opening) return void torch(1).then(later);
    // The torch then takes one look along the shelf, as far as the cat.
    const { corner, plan } = stage, { beam } = stage.state;
    const end = corner ?? { x: plan.inner - 1.2, row: 0 };
    aim.beamX = beam.x = 0.8;
    aim.beamY = beam.y = -4.6;
    void torch(1, 700);
    void drive.tween('sweep', 1, 3400, () => 0, (v) => {
      if (touched || opening) return;
      aim.beamX = mix(0.8, end.x + 0.5, v);
      aim.beamY = mix(-4.6, plan.rowY[end.row] + 0.75, v ** 1.6);
    }, (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), 200).then(later);
  }
  function point(x: number, y: number, lean: boolean) {
    const { stage, aim, lens } = drive;
    if (!stage || opening) return;
    const box = view.getBoundingClientRect(), px = x - box.left, py = y - box.top;
    touched = true;
    [aim.beamX, aim.beamY] = lens.toWorld(px, py);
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
  section.addEventListener('pointerleave', ({ pointerType }) => {
    if (!drive.stage || opening || pointerType === 'touch') return;
    drive.aim.x = drive.aim.y = 0;
    void torch(0.45, 500);
  });
  /* Opening is one camera move on this page. The library then takes over
     from the same frame, under its own address. */
  async function open(url: string, book?: Mover) {
    const { stage, lens } = drive;
    if (!stage || opening) return;
    opening = true;
    document.head.append(element('link', { rel: 'prefetch', href: url.split('#')[0] }));
    offset = section.getBoundingClientRect().top;
    document.body.append(door);
    // Keep the place of a scrollbar, if there is one, while it is away.
    root.style.scrollbarGutter = innerWidth > root.clientWidth ? 'stable' : '';
    root.dataset.opening = '';
    await drive.size();
    scroll = book ? rowScroll(lens, stage.plan, book.row, headBottom()) : 0;
    door.style.top = -scroll + 'px';
    switchOn();
    if (stage.state.lamp < 1) {
      void glow(1, 300);
      void rise(1, 600);
    }
    drive.pull(null);
    if (!(await swing(1, 1650))) return;
    try {
      sessionStorage.setItem('library-door', JSON.stringify({ url, from: entryId(), at: Date.now(), width: innerWidth, height: innerHeight }));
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
      const { state } = await drive.start();
      started = true;
      if (returning) {
        switchOn();
        state.lamp = state.rise = 1;
        state.torch = 0.45;
        drive.aim.beamX = state.beam.x = drive.lens.inner - 1.4;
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
