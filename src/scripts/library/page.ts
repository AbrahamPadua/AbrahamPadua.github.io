// The whole library, at its own address. Spines and covers are the same case
// with the books turned round. The covers and the list also stand on their
// own as ordinary pages of links.
import { bookPath } from '../../content/books';
import { capable, cover, createDrive, ease, element, linear, still } from './drive';
import { returnTo } from './history';
import { CAT, catSize, roomHeight, rowScroll } from './layout';
import type { Mover } from './stage';

type View = 'spines' | 'covers' | 'list';
interface Door { release: () => void; scroll?: number }

export function setupLibrary(page: HTMLElement) {
  const root = document.documentElement;
  root.dataset.started = '';
  const view = page.querySelector<HTMLElement>('.night-view')!, head = page.querySelector<HTMLElement>('.library-head')!;
  const room = page.querySelector<HTMLElement>('.room')!;
  const buttons = [...page.querySelectorAll<HTMLButtonElement>('[data-show]')];
  // The homepage may be holding its last frame until this page has drawn it.
  // This script can run before the browser reveals the page and sets the door.
  const door = () => (window as Window & { libraryDoor?: Door }).libraryDoor;
  const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const returning = visit?.type === 'back_forward';
  let current: View = 'spines', leap: HTMLButtonElement | undefined, leaping = false, landed = false, starting = false, failed = false;

  const top = () => head.getBoundingClientRect().bottom + scrollY;
  const drive = createDrive(view, {
    pose: () => drive.lens.shelf(scrollY, top()),
    looks: [[1, 0, 1]],
    href: ({ item }) => bookPath(item.book),
    extras(overlay) {
      // The nightstand is out of view here, and so are its links.
      overlay.querySelectorAll(':scope > a').forEach((a) => a.remove());
      const { gap, rowY, inner } = drive.stage!.plan, size = catSize(inner);
      if (!gap) return;
      leap = cover(element('button', { type: 'button', 'aria-label': 'Make the cat jump' }), [0, rowY[gap.row] + size * 0.36, size * CAT.long, size * 0.36]);
      leap.addEventListener('click', jump);
      leap.addEventListener('focus', () => {
        if (leap!.matches(':focus-visible')) reveal(gap.row, true);
      });
      follow();
      overlay.append(leap);
    },
    focused: (book) => reveal(book.row, true),
  });
  const reveal = (row: number, smooth: boolean) =>
    scrollTo({ top: rowScroll(drive.lens, drive.stage!.plan, row, top()), behavior: smooth ? 'smooth' : 'instant' });

  /* The cat has the emptiest shelf, wherever that is. */
  function follow() {
    const { gap, inner } = drive.stage!.plan;
    if (leap && gap) leap.style.left = ((landed ? gap.to : gap.x) - catSize(inner) * CAT.long * 0.52) * 100 + 'px';
  }
  async function jump() {
    if (leaping || !drive.stage) return;
    const { state } = drive.stage;
    if (landed) {
      landed = false;
      state.hop = 0;
    } else {
      leaping = true;
      await drive.tween('cat', 1, 820, () => 0, (v) => { state.hop = v; }, linear);
      leaping = false;
      landed = true;
    }
    follow();
    drive.kick();
  }

  /* Views. The address remembers the one that was chosen. */
  const house = (to: number, ms: number, curve = ease, delay = 0) =>
    drive.tween('house', to, ms, () => drive.stage!.state.house, (v) => { drive.stage!.state.house = v; }, curve, delay);
  const wanted = (): View => {
    const name = new URL(location.href).searchParams.get('view');
    return name === 'covers' || name === 'list' ? name : root.dataset.stage === 'on' ? 'spines' : 'covers';
  };
  const length = () => { room.style.height = roomHeight(drive.lens, drive.stage?.plan ?? drive.plan()) + 'px'; };
  async function show(next: View) {
    const before = current;
    current = next;
    root.dataset.view = next;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.show === next));
    drive.visible = root.dataset.stage === 'on' && next !== 'list';
    if (root.dataset.stage !== 'on' || next === 'list') return;
    const faced = next === 'covers';
    drive.faced = faced;
    if (!drive.stage || drive.stage.plan.faced === faced) return length();
    drive.pull(null);
    // The lights dip. When they come back, every book has turned round.
    const dip = before !== 'list';
    if (dip && !(await house(0, 240, linear))) return;
    await drive.rebuild();
    length();
    if (dip) scrollTo({ top: Math.min(scrollY, top()), behavior: 'instant' });
    await house(1, dip ? 520 : 0, linear, 60);
  }
  for (const button of buttons)
    button.addEventListener('click', () => {
      const next = button.dataset.show as View;
      if (next === current) return;
      const url = new URL(location.href);
      url.hash = '';
      if (next === 'spines') url.searchParams.delete('view');
      else url.searchParams.set('view', next);
      history.pushState({}, '', url);
      void show(next);
    });
  addEventListener('popstate', () => void show(wanted()));

  returnTo(page.querySelector<HTMLAnchorElement>('.back')!, '/');
  // Remember which book was opened, for the way back to the shelf.
  view.addEventListener('click', (event) => {
    if (drive.pulled && !event.defaultPrevented)
      history.replaceState({ ...history.state, book: drive.pulled.item.book.slug }, '');
  });

  // An address, or the way back, can point at one book.
  function named() {
    const slug = returning ? history.state?.book : location.hash.slice(1);
    return slug ? drive.find(slug) : undefined;
  }
  function present(book: Mover) {
    drive.choose(drive.index(book), false);
    drive.pull(book);
  }
  addEventListener('hashchange', () => {
    const book = drive.find(location.hash.slice(1));
    if (!book) return;
    reveal(book.row, true);
    present(book);
  });

  function fallback() {
    root.dataset.stage = 'off';
    door()?.release();
    void show(wanted());
  }
  async function start() {
    if (failed || !capable()) return fallback();
    root.dataset.stage = 'on';
    // Give the page its length first, so the browser can restore the scroll.
    await show(wanted());
    if (starting) return;
    starting = true;
    await drive.size();
    length();
    try {
      const { state } = await drive.start();
      state.open = state.lamp = state.rise = 1;
      state.house = door() ? 1 : 0;
      length();
      const book = named();
      const at = door()?.scroll;
      if (book && !returning) reveal(book.row, false);
      else if (at && !returning) scrollTo({ top: at, behavior: 'instant' });
      drive.draw();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        root.dataset.ready = '';
        door()?.release();
        if (!door()) void house(1, 800);
        if (book) present(book);
      }));
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Using the plain covers', error);
      failed = true;
      fallback();
    }
  }
  addEventListener('scroll', () => drive.kick(), { passive: true });
  addEventListener('resize', () => {
    if (root.dataset.stage === 'on' && current !== 'list') length();
  });
  addEventListener('pagehide', ({ persisted }) => { if (!persisted) drive.stage?.destroy(); });
  still.addEventListener('change', () => void start());
  void start();
}
