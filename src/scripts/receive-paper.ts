import type { PaperPose } from './sculpture/scene';

interface Arrival {
  transition: ViewTransition;
  pose: PaperPose;
  timeout: number;
  controller: AbortController;
}

export async function receivePaper() {
  const arrival = await (window as Window & { paperArrival?: Promise<Arrival | undefined> }).paperArrival;
  if (!arrival) return;
  const { controller, transition, timeout, pose } = arrival;
  const { signal } = controller;
  if (signal.aborted) return;
  const close = () => controller.abort();
  const root = document.documentElement;
  const print = document.querySelector<HTMLElement>('.bookmark-ink');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (!print || motion.matches) { clearTimeout(timeout); close(); return; }
  const canvas = document.createElement('canvas');
  canvas.className = 'unfolding';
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
    const scene = await unfold(canvas, pose, print, close);
    dispose = scene.dispose;
    if (signal.aborted) return dispose();
    clearTimeout(timeout);
    root.dataset.unfolding = 'paper';
    transition.skipTransition();
    scene.play();
  } catch (error) {
    if (import.meta.env.DEV) console.warn('Reading without the unfolding', error);
    close();
  }
}
