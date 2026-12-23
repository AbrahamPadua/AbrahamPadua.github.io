// What the homepage preview and the library page have in common: a few
// values that move over time, books that answer the pointer, and real links
// lying over the picture.
import { bookPath, latest } from '../../content/books';
import { covers } from '../../content/covers';
import { Lens, arrange, clamp, mix, type Bay, type Plan, type Pose, type Rect } from './layout';
import type { Look, Mover, Stage } from './stage';

type Curve = (t: number) => number;
interface Tween {
  from?: number;
  to: number;
  ms: number;
  at: number;
  get: () => number;
  set: (value: number) => void;
  curve: Curve;
  done: (finished: boolean) => void;
}
interface Options {
  pose: () => Pose;
  side?: boolean; // The cases stand side by side.
  // What the page shows first. The shaders for it are ready beforehand.
  looks: Look[];
  href: (book: Mover) => string;
  // The controls that only one of the pages has. The lamp comes with its
  // place on the shelf plane.
  extras: (overlay: HTMLElement, lamp: Rect) => void;
  // The keyboard reached a book.
  focused: (book: Mover) => void;
  // Whatever moves by itself. True asks for another frame, a number for one
  // after that many milliseconds.
  live?: (now: number) => boolean | number;
}
export type Drive = ReturnType<typeof createDrive>;

export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const linear: Curve = (t) => t;
export const ease: Curve = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
// The room needs motion, WebGL and a connection that can spare it. The
// covers, the list and every link are there without it.
export const capable = () => {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return !still.matches && !connection?.saveData && 'WebGL2RenderingContext' in window;
};
export function element<K extends keyof HTMLElementTagNameMap>(tag: K, attributes: Record<string, string | undefined>, ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined) node.setAttribute(name, value);
  node.append(...children);
  return node;
}
// The overlay has 100 px to a unit and one transform to follow the camera.
export function cover<T extends HTMLElement>(node: T, [x, y, w, h]: Rect) {
  Object.assign(node.style, { left: x * 100 + 'px', top: -y * 100 + 'px', width: w * 100 + 'px', height: h * 100 + 'px' });
  return node;
}

export function createDrive(view: HTMLElement, { pose, side = false, looks, href, extras, focused, live }: Options) {
  const canvas = element('canvas', { 'aria-hidden': 'true' });
  const links = view.querySelector<HTMLElement>('.hits')!, boards = view.querySelector<HTMLElement>('.boards')!;
  const lens = new Lens(), tweens = new Map<string, Tween>();
  // Where the pointer wants the torch, and how far the camera leans to it.
  const aim = { beamX: 4, beamY: -2, x: 0, y: 0 };
  let stage: Stage | undefined, faced = false, visible = false;
  let nap = 0, drawn = 0, running = false, dirty = false, moved = true, pulled: Mover | null = null, targets: HTMLAnchorElement[] = [];

  function kick() {
    dirty = true;
    if (running || !stage || !visible) return;
    running = true;
    requestAnimationFrame(frame);
  }
  function tween(key: string, to: number, ms: number, get: Tween['get'], set: Tween['set'], curve = ease, delay = 0) {
    tweens.get(key)?.done(false);
    return new Promise<boolean>((done) => {
      tweens.set(key, { to, ms, at: performance.now() + delay, get, set, curve, done });
      kick();
    });
  }
  function cancel(key: string) {
    tweens.get(key)?.done(false);
    tweens.delete(key);
  }
  function frame(now: number) {
    if (!stage) return;
    const { state } = stage;
    let busy = false;
    for (const [key, step] of tweens) {
      busy = true;
      if (now < step.at) continue;
      step.from ??= step.get();
      const t = clamp((now - step.at) / step.ms, 0, 1);
      step.set(mix(step.from, step.to, step.curve(t)));
      if (t < 1) continue;
      tweens.delete(key);
      step.done(true);
    }
    const follow = (from: number, to: number) => {
      if (Math.abs(to - from) < 0.002) return to;
      busy = true;
      return from + (to - from) * 0.16;
    };
    state.beam.set(follow(state.beam.x, aim.beamX), follow(state.beam.y, aim.beamY));
    state.x = follow(state.x, aim.x);
    state.y = follow(state.y, aim.y);
    for (const book of [...stage.books, ...stage.bedside]) {
      const left = book.goal - book.out;
      if (!left) continue;
      busy = true;
      book.out = Math.abs(left) < 0.003 ? book.goal : book.out + left * 0.15;
      stage.move(book);
    }
    const own = live?.(now) ?? false;
    if (own === true) busy = true;
    if (busy || dirty || own) {
      dirty = false;
      draw();
    }
    clearTimeout(nap);
    if (!busy && typeof own === 'number') nap = window.setTimeout(kick, own);
    // Drawing stops as soon as everything has settled.
    running = busy && visible;
    if (running) requestAnimationFrame(frame);
  }
  function draw() {
    if (!stage) return;
    stage.place(pose());
    stage.draw();
    const scale = lens.ppu / 100, [x, y] = lens.toScreen(0, 0);
    links.style.transform = boards.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    // The labels ride on their own case while the cases stack up.
    if (stage.state.open || moved) {
      moved = stage.state.open > 0;
      stage.cases.forEach(({ position }, k) => {
        const part = boards.children[k] as HTMLElement | undefined;
        if (part) part.style.transform = `translate(${position.x * 100}px,${-position.y * 100}px)`;
      });
    }
    view.style.setProperty('--scale', String(scale));
  }

  // One book at a time comes out of its row and turns its jacket to the room.
  function pull(book: Mover | null) {
    if (pulled) pulled.goal = 0;
    pulled = book;
    if (book) {
      book.goal = 1;
      // Have the jacket itself ready, in case this book is opened next.
      const file = covers[book.item.book.slug];
      if (file) new Image().src = file.src;
    }
    kick();
  }
  function link(book: Mover, rect: Rect) {
    const { title, author } = book.item.book;
    const now = latest(book.item.book).status === 'Reading' ? '. Reading now' : '';
    const a = cover(element('a', { href: href(book), 'aria-label': `${title}, ${author}${now}` }), rect);
    const release = () => { if (pulled === book) pull(null); };
    let touch = false;
    a.dataset.book = book.item.book.slug;
    a.addEventListener('pointerenter', (event) => { if (event.pointerType !== 'touch') pull(book); });
    a.addEventListener('pointerleave', (event) => { if (event.pointerType !== 'touch') release(); });
    a.addEventListener('focus', () => {
      if (!a.matches(':focus-visible')) return;
      pull(book);
      focused(book);
    });
    a.addEventListener('blur', release);
    a.addEventListener('pointerdown', (event) => { touch = event.pointerType === 'touch'; });
    // The first tap brings the book out. The second one opens it.
    a.addEventListener('click', (event) => {
      if (touch && pulled !== book) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pull(book);
      }
    });
    return a;
  }
  function overlay(plan: Plan) {
    if (!stage) return;
    const { books, bedside, nightstand } = stage;
    const held = targets.indexOf(document.activeElement as HTMLAnchorElement);
    const group = element('div', { role: 'group', 'aria-label': 'Bookshelf. Use the arrow keys to move.' });
    targets = books.map((book, i) => {
      const a = link(book, book.rect);
      a.tabIndex = i ? -1 : 0;
      return a;
    });
    // One box to a case, moved to where that case stands.
    const shelf = ({ from, to, x, y }: Bay) => {
      const part = element('div', {}, ...targets.filter((_, i) => books[i].row >= from && books[i].row < to));
      part.style.transform = `translate(${x * 100}px,${-y * 100}px)`;
      return part;
    };
    group.append(...plan.bays.map(shelf));
    links.replaceChildren(group);
    group.addEventListener('keydown', (event) => {
      const i = targets.indexOf(event.target as HTMLAnchorElement);
      if (i < 0) return;
      let next = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: targets.length - 1 } as Record<string, number>)[event.key];
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        // The nearest book on the next shelf that has any.
        const rows = [...new Set(books.map((book) => book.row))];
        const row = rows[rows.indexOf(books[i].row) + (event.key === 'ArrowDown' ? 1 : -1)];
        const near = (n: number) => Math.abs(books[n].item.x - books[i].item.x);
        next = books.reduce((best, book, n) => (book.row === row && (best < 0 || near(n) < near(best)) ? n : best), -1);
        if (next < 0) next = i;
      }
      if (next === undefined) return;
      event.preventDefault();
      choose(clamp(next, 0, targets.length - 1));
    });
    // The nightstand stands forward of the shelf, so project it back.
    stage.place(lens.home());
    const { x, y, z } = nightstand.position, k = nightstand.scale.x;
    const flat = ([left, top, w, h]: Rect, depth: number): Rect => {
      const at = (a: number, b: number) => lens.toWorld(...lens.toScreen(x + a * k, y + b * k, z + depth * k));
      const [x0, y0] = at(left, top), [x1, y1] = at(left + w, top - h);
      return [x0, y0, x1 - x0, y0 - y1];
    };
    for (const book of bedside) {
      const [left, top, w, h] = book.rect, depth = 'z' in book.item ? book.item.z : 0;
      const a = link(book, flat([left, top + 0.3, w, h + 0.3], depth));
      if (depth > 0.2) a.style.zIndex = '1';
      links.append(a);
    }
    extras(links, flat([stage.lampAt.x - 0.9, 4, 3, 1.7], 0.6));
    if (held >= 0 && targets[held]) choose(held);
    boards.replaceChildren(...plan.bays.map(({ from, to }) => element('div', {}, ...plan.shelves.flatMap(({ first, label }, row) => {
      if (!first || row < from || row >= to) return [];
      const text = element('p', {}, label);
      Object.assign(text.style, { left: '18px', top: -plan.rowY[row] * 100 + 'px' });
      return text;
    }))));
    moved = true;
  }
  // A single focus stop for the shelf. The arrow keys move it.
  function choose(i: number, focus = true) {
    for (const [n, a] of targets.entries()) a.tabIndex = n === i ? 0 : -1;
    if (focus) targets[i].focus({ preventScroll: true });
  }
  // The library page keeps the cases stacked. Only the homepage spreads them.
  const plan = () => arrange(lens.inner, faced, lens.high, lens.lead, side ? lens.apart : 0);
  const suits = ({ inner, bays }: Plan) => inner === lens.inner && Math.max(...bays.map(({ from, to }) => to - from)) === lens.high;
  // A phone gets its own pixel density. A large screen is capped sooner.
  const pixels = (width: number) => Math.min(devicePixelRatio || 1, width < 760 ? 2 : 1.75);
  async function size() {
    const now = measureView(), density = pixels(now[0]);
    if (drawn && now[0] === lens.w && now[1] === lens.h && drawn === density) return;
    lens.resize(...now);
    if (!stage) return;
    drawn = density;
    await stage.resize(density);
    if (!suits(stage.plan)) await rebuild();
    else overlay(stage.plan);
    kick();
  }
  async function rebuild() {
    if (!stage) return;
    pulled = null;
    const next = plan();
    await stage.build(next);
    overlay(next);
    kick();
  }
  async function start() {
    lens.resize(...measureView());
    const { createStage } = await import('./stage');
    view.prepend(canvas);
    stage = await createStage(canvas, lens, pixels(lens.w), plan, looks);
    if (!suits(stage.plan) || stage.plan.faced !== faced) await stage.build(plan());
    await size();
    let timer = 0;
    addEventListener('resize', () => {
      clearTimeout(timer);
      timer = window.setTimeout(size, 60);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      stage!.lampShadow();
      kick();
    });
    await stage.rehearse(pose());
    return stage;
  }
  const measureView = () => {
    const { width, height } = view.getBoundingClientRect();
    return [Math.round(width), Math.round(height)] as const;
  };

  // A book that is opened hands its jacket to the next page. The browser
  // carries it from here to there.
  addEventListener('pageswap', (event) => {
    const url = event.activation?.entry?.url, book = pulled;
    if (!stage || !book || !event.viewTransition || !url || new URL(url).pathname !== bookPath(book.item.book)) return;
    const file = covers[book.item.book.slug];
    if (!file) return;
    const { left, top, right, bottom } = stage.jacket(book), box = view.getBoundingClientRect();
    const image = new Image();
    image.src = file.src;
    image.alt = '';
    Object.assign(image.style, {
      position: 'fixed', left: box.left + left + 'px', top: box.top + top + 'px', zIndex: '50',
      width: right - left + 'px', height: bottom - top + 'px', viewTransitionName: 'book-' + book.item.book.slug,
    });
    document.body.append(image);
    const clear = () => image.remove();
    event.viewTransition.finished.then(clear, clear);
  });

  return {
    lens, aim, tween, cancel, kick, draw, pull, choose, size, start, rebuild, plan,
    running: (key: string) => tweens.has(key),
    get stage() { return stage; },
    get pulled() { return pulled; },
    find: (slug: string) => stage?.books.find(({ item }) => item.book.slug === slug),
    index: (book: Mover) => stage!.books.indexOf(book),
    set faced(on: boolean) { faced = on; },
    set visible(on: boolean) {
      visible = on;
      if (on) kick();
    },
  };
}
