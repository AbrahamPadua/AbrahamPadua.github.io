// What keeps the room alive: a few values that move over time, books that
// answer the pointer, and real buttons lying over the picture.
import { latest, type Book } from '../../content/books';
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
  // What the room shows first. The shaders for it are ready beforehand.
  looks: Look[];
  // Every other control. The lamp comes with its place on the shelf plane.
  extras: (overlay: HTMLElement, lamp: Rect) => void;
  // The keyboard reached a book.
  focused: (book: Mover) => void;
  // Opens a book at its notes, from its place in the window. Resolves once it
  // is shut.
  read: (book: Book, from: DOMRect, button: HTMLElement) => Promise<void>;
  // The graphics card dropped the room, or can draw it again.
  dropped: () => void;
  // Whatever moves by itself. True asks for another frame, a number for one
  // after that many milliseconds.
  live?: (now: number) => boolean | number;
}
export type Drive = ReturnType<typeof createDrive>;

// How long the pointer rests on a book before it comes out.
const DWELL = 1500;
export const still = matchMedia('(prefers-reduced-motion: reduce)');
export const linear: Curve = (t) => t;
export const ease: Curve = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
// The room needs motion, WebGL and a connection that can spare it. A
// photograph and a plain list of the books stand in for it.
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

export function createDrive(view: HTMLElement, { pose, looks, extras, focused, read, dropped, live }: Options) {
  const canvas = element('canvas', { 'aria-hidden': 'true' });
  const hits = view.querySelector<HTMLElement>('.hits')!, boards = view.querySelector<HTMLElement>('.boards')!;
  const lens = new Lens(), tweens = new Map<string, Tween>();
  // Where the pointer wants the torch, and how far the camera leans to it.
  const aim = { beamX: 4, beamY: -2, x: 0, y: 0 };
  let stage: Stage | undefined, visible = false;
  let nap = 0, drawn = 0, running = false, dirty = false, pulled: Mover | null = null, targets: HTMLButtonElement[] = [];
  // A book on its way out to be opened, and whether one is open.
  let dwell = 0, wanted: Mover | null = null, open = false;
  const buttons = new WeakMap<Mover, HTMLButtonElement>();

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
      if (book.out === 1) reach(book);
    }
    if (wanted?.out === 1) void unfold(wanted);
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
    hits.style.transform = boards.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    view.style.setProperty('--scale', String(scale));
  }

  // The jacket of a pulled book, in the window.
  function jacket(book: Mover) {
    const { left, top, right, bottom } = stage!.jacket(book), box = view.getBoundingClientRect();
    return new DOMRect(box.left + left, box.top + top, right - left, bottom - top);
  }
  // The jacket covers the spines beside it, so the button grows to match.
  function reach(book: Mover) {
    const button = buttons.get(book);
    if (!button) return;
    const { left, top, right, bottom } = jacket(book), own = button.getBoundingClientRect(), scale = lens.ppu / 100;
    const inset = [top - own.top, own.right - right, own.bottom - bottom, left - own.left];
    button.style.setProperty('--jacket', inset.map((side) => side / scale + 'px').join(' '));
    button.classList.add('out');
  }
  // One book at a time comes out of its row and turns its jacket to the room.
  function pull(book: Mover | null) {
    clearTimeout(dwell);
    wanted = null;
    if (book === pulled) return;
    if (pulled) {
      pulled.goal = 0;
      buttons.get(pulled)?.classList.remove('out');
    }
    pulled = book;
    if (book) {
      book.goal = 1;
      // Have the jacket itself ready for a book that can be opened.
      const { slug, notes } = book.item.book, file = covers[slug];
      if (notes?.length && file) new Image().src = file.src;
    }
    kick();
  }
  const release = (book: Mover) => { if (pulled === book && !wanted && !open) pull(null); };
  // A book with notes leaves the shelf to be read and comes back to it.
  async function unfold(book: Mover) {
    const button = buttons.get(book)!, show = (visible: boolean) => {
      book.mesh.visible = visible;
      stage!.lampShadow();
      kick();
    };
    wanted = null;
    open = true;
    const shut = read(book.item.book, jacket(book), button);
    show(false);
    await shut;
    open = false;
    show(true);
    if (!button.matches(':focus-visible')) release(book);
  }
  function handle(book: Mover, rect: Rect) {
    const { title, author, slug, notes } = book.item.book;
    const now = latest(book.item.book).status === 'Reading' ? '. Reading now' : '';
    const button = cover(element('button', {
      type: 'button', 'data-book': slug, 'aria-label': `${title}, ${author}${now}`, 'aria-haspopup': notes?.length ? 'dialog' : undefined,
    }), rect);
    buttons.set(book, button);
    button.addEventListener('pointerenter', ({ pointerType }) => {
      if (pointerType === 'touch') return;
      clearTimeout(dwell);
      dwell = window.setTimeout(pull, DWELL, book);
    });
    button.addEventListener('pointerleave', ({ pointerType }) => {
      if (pointerType === 'touch') return;
      clearTimeout(dwell);
      release(book);
    });
    button.addEventListener('focus', () => {
      if (!button.matches(':focus-visible')) return;
      pull(book);
      focused(book);
    });
    button.addEventListener('blur', () => release(book));
    // A click or a tap brings the book out at once, and opens one with notes.
    button.addEventListener('click', () => {
      pull(book);
      if (!notes?.length) return;
      wanted = book;
      kick();
    });
    return button;
  }
  function overlay(plan: Plan) {
    if (!stage) return;
    pull(null);
    const { books, bedside, nightstand } = stage;
    const held = targets.indexOf(document.activeElement as HTMLButtonElement);
    const group = element('div', { role: 'group', 'aria-label': 'Bookshelf. Use the arrow keys to move.' });
    targets = books.map((book, i) => {
      const button = handle(book, book.rect);
      button.tabIndex = i ? -1 : 0;
      return button;
    });
    // One box to a case, moved to where that case stands.
    const box = ({ x, y }: Bay, ...children: Node[]) => {
      const part = element('div', {}, ...children);
      part.style.transform = `translate(${x * 100}px,${-y * 100}px)`;
      return part;
    };
    group.append(...plan.bays.map((bay) => box(bay, ...targets.filter((_, i) => books[i].row >= bay.from && books[i].row < bay.to))));
    hits.replaceChildren(group);
    group.addEventListener('keydown', (event) => {
      const i = targets.indexOf(event.target as HTMLButtonElement);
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
      next = clamp(next, 0, targets.length - 1);
      choose(next);
      bring(books[next], plan);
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
      const button = handle(book, flat([left, top + 0.3, w, h + 0.3], depth));
      if (depth > 0.2) button.style.zIndex = '1';
      hits.append(button);
    }
    extras(hits, flat([stage.lampAt.x - 0.9, 4, 3, 1.7], 0.6));
    if (held >= 0 && targets[held]) choose(held);
    boards.replaceChildren(...plan.bays.map((bay) => box(bay, ...plan.shelves.flatMap(({ first, label }, row) => {
      if (!first || row < bay.from || row >= bay.to) return [];
      const text = element('p', {}, label);
      Object.assign(text.style, { left: '18px', top: -plan.rowY[row] * 100 + 'px' });
      return text;
    }))));
  }
  // A single focus stop for the shelf. The arrow keys move it.
  function choose(i: number, focus = true) {
    for (const [n, button] of targets.entries()) button.tabIndex = n === i ? 0 : -1;
    if (focus) targets[i].focus({ preventScroll: true });
  }
  // The page moves just enough to show the book, with room for its jacket. The
  // view may still be on its way there, so measure from where it will rest.
  function bring({ row, rect: [, up, , tall] }: Mover, { bays }: Plan) {
    const k = bays.findIndex(({ to }) => row < to), { ppu, y } = lens.home(k), room = 0.25;
    const top = view.getBoundingClientRect().top + lens.h / 2 - (bays[k].y + up + room - y) * ppu;
    const below = top + (tall + 2 * room) * ppu - innerHeight;
    scrollBy(0, Math.min(top, Math.max(0, below)));
  }
  const plan = () => arrange(lens.inner, lens.high, lens.lead, lens.apart);
  const suits = ({ inner, bays }: Plan) => inner === lens.inner && Math.max(...bays.map(({ from, to }) => to - from)) === lens.high;
  // A phone gets its own pixel density. A large screen is capped sooner.
  const pixels = (width: number) => Math.min(devicePixelRatio || 1, width < 760 ? 2 : 1.75);
  async function size() {
    const now = measureView(), density = pixels(now[0]);
    // Behind the photograph it has no size. It is measured again on its return.
    if (!now[0]) return;
    if (drawn && now[0] === lens.w && now[1] === lens.h && drawn === density) return;
    lens.resize(...now);
    if (!stage) return;
    drawn = density;
    await stage.resize(density);
    if (!suits(stage.plan)) await rebuild();
    else overlay(stage.plan);
    kick();
  }
  async function rebuild(): Promise<void> {
    if (!stage) return;
    const next = plan();
    await stage.build(next);
    // The window can change shape again while the jackets load.
    if (!suits(next)) return rebuild();
    overlay(next);
    kick();
  }
  async function start() {
    lens.resize(...measureView());
    const { createStage } = await import('./stage');
    view.prepend(canvas);
    stage = await createStage(canvas, lens, pixels(lens.w), plan, looks);
    if (!suits(stage.plan)) await stage.build(plan());
    await size();
    let timer = 0;
    addEventListener('resize', () => {
      clearTimeout(timer);
      timer = window.setTimeout(size, 60);
    });
    canvas.addEventListener('webglcontextlost', () => {
      // A book on its way out would open by itself on the return.
      pull(null);
      dropped();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      stage!.lampShadow();
      kick();
      dropped();
    });
    await stage.rehearse(pose());
    return stage;
  }
  const measureView = () => {
    const { width, height } = view.getBoundingClientRect();
    return [Math.round(width), Math.round(height)] as const;
  };

  return {
    lens, aim, tween, cancel, kick, pull, start, size,
    running: (key: string) => tweens.has(key),
    get stage() { return stage; },
    find: (slug: string) => stage?.books.find(({ item }) => item.book.slug === slug),
    set visible(on: boolean) {
      visible = on;
      if (on) kick();
    },
  };
}
