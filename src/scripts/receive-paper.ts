import { subjects } from '../content/profile';
import type { PaperPose } from './sculpture/scene';

interface Journey {
  transition: ViewTransition;
  timeout: number;
  controller: AbortController;
}

export interface Print {
  left: number; top: number; width: number; height: number;
  first: number; count: number; aspect: number;
}

interface Return extends Journey {
  index: number;
  print: Print;
}

function measure(print: HTMLElement): Print {
  const { left, top, width, height } = print.getBoundingClientRect();
  const frame = print.querySelector('span')?.getBoundingClientRect();
  return {
    left, top, width, height,
    first: frame ? -Number(getComputedStyle(print).getPropertyValue('--first')) % 8 : 0,
    count: frame ? Math.round(width/frame.width) : 1,
    aspect: frame ? frame.height/frame.width : 1,
  };
}

export async function receivePaper() {
  const print = document.querySelector<HTMLElement>('.bookmark-ink');
  if (!print) return;
  const root = document.documentElement;
  const index = subjects.findIndex(s => s.id === root.dataset.chapter);
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  window.addEventListener('pageswap', event => {
    const url = event.activation?.entry?.url;
    const transition = event.viewTransition;
    if (index < 0 || root.dataset.unfolding || !transition || !url || connection?.saveData ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = new URL(url);
    if (to.origin !== location.origin || to.pathname !== '/' || (to.hash && to.hash !== '#top')) return;
    const ink = measure(print);
    if (!ink.width || ink.top >= innerHeight || ink.top + ink.height <= 0) return;
    try {
      sessionStorage.setItem('paper-return', JSON.stringify({
        url, from: event.activation?.from?.id, at: Date.now(), index, print: ink,
        width: innerWidth, height: innerHeight,
      }));
    } catch { return; }
    print.style.viewTransitionName = 'returning-ink';
    const clear = () => print.style.removeProperty('view-transition-name');
    transition.finished.then(clear, clear);
  });

  type Arrival = Journey & { pose: PaperPose };
  const arrival = await (window as Window & { paperArrival?: Promise<Arrival | undefined> }).paperArrival;
  if (arrival) await showPaper(arrival, () => arrival.pose, () => measure(print), false);
}

// The responsive links and camera share a crop. Use the former during a
// cold return and the live camera when the browser restored its context.
function restingPose(opening: HTMLElement, index: number): PaperPose {
  const area = opening.querySelector<HTMLElement>('.sculpture')!;
  const { left, top, width, height } = area.getBoundingClientRect();
  const shift = (area.querySelector('.plate-links')!.getBoundingClientRect().left - left) * 1586 / width;
  return {
    index, box: [left, top, width, height],
    open: subjects.map(s => +(s.id === opening.dataset.subject)),
    light: [0, 0], model: [1,0,0,0, 0,1,0,0, 0,0,1,0, shift,0,0,1],
    scroll: 0, lift: 0, markers: 0, compact: innerWidth < 768 || (navigator.hardwareConcurrency || 4) < 5,
  };
}

export function receiveReturn(opening: HTMLElement, pose: (index: number) => PaperPose | undefined) {
  function receive() {
    const visit = (window as Window & { paperReturn?: Return }).paperReturn;
    if (!visit) return;
    void showPaper(visit, () => pose(visit.index) ?? restingPose(opening,visit.index), () => visit.print, true);
  }
  window.addEventListener('paper-return', receive);
  receive();
}

async function showPaper(
  arrival: Journey, getPose: () => PaperPose, getPrint: () => Print, reverse: boolean,
) {
  const { controller, transition, timeout } = arrival;
  const { signal } = controller;
  if (signal.aborted) return;
  const close = () => controller.abort();
  const root = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || (reverse && scrollY > 28)) { clearTimeout(timeout); close(); return; }
  const canvas = document.createElement('canvas');
  canvas.className = reverse ? 'refolding' : 'unfolding';
  canvas.setAttribute('aria-hidden','true');
  document.body.append(canvas);
  let dispose: (() => void) | undefined;
  signal.addEventListener('abort', () => {
    clearTimeout(timeout);
    canvas.remove();
    dispose?.();
  }, { once: true });
  // Navigation is complete. Input should always reach the live document.
  for (const type of ['wheel', 'touchstart', 'keydown', 'pointerdown', 'pagehide', 'scroll']) {
    window.addEventListener(type, close, { signal, passive: true });
  }
  // Chrome can send a resize for initial layout on a new document. Only
  // abandon the measured print when its viewport has actually changed.
  const width = innerWidth, height = innerHeight;
  window.addEventListener('resize', () => {
    if (innerWidth !== width || innerHeight !== height) close();
  }, { signal });
  motion.addEventListener('change', close, { signal });
  canvas.addEventListener('webglcontextlost', close, { signal });
  try {
    const [{ unfold }] = await Promise.all([
      import('./sculpture/unfold'), document.fonts.ready, transition.ready,
    ]);
    if (signal.aborted) return;
    const scene = await unfold(canvas, getPose(), getPrint(), close, reverse);
    dispose = scene.dispose;
    if (signal.aborted) return dispose();
    if (reverse) {
      // Finish the native article fade before substituting the identical
      // first WebGL frame. Usually it finishes while the material compiles.
      const fade = document.getAnimations().find(a => a instanceof CSSAnimation && a.animationName === 'leave-article');
      await fade?.finished;
      if (signal.aborted) return;
      root.dataset.refolding = 'paper';
      window.dispatchEvent(new Event('paper-binding'));
    } else root.dataset.unfolding = 'paper';
    clearTimeout(timeout);
    transition.skipTransition();
    scene.play();
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Continuing without the paper transition', error);
    close();
  }
}
