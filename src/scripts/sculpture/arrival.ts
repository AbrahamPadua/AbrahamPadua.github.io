import { Vector4, type WebGLRenderer } from 'three';
import { gsap } from 'gsap';
import { bookmarks } from './geometry';
import type { PaperStack } from './geometry';
import { makeAssembly } from './assembly';

// The page creates this before first paint and watches for loading progress.
export interface PaperEntry extends AbortController {
  compact: boolean;
  step: () => void;
}

export function createArrival(
  entry: PaperEntry,
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  geometry: PaperStack,
  request: () => void,
  settle: () => void
) {
  const root = document.documentElement;
  const portrait = matchMedia('(orientation: portrait)');
  const parts = makeAssembly(geometry, bookmarks[0]);
  const note = host.querySelector<HTMLElement>('.entry-note')!;
  const tip = host.querySelector<HTMLElement>('.arrival-tip')!;
  let travel = 0;
  const stage = new Vector4(0, 0, 0, 0);
  const landing = new Vector4();
  const uniforms = {
    uSheets: { value: parts.texture },
    uStage: { value: stage },
    uLanding: { value: landing },
  };

  const copy = [
    document.querySelector<HTMLElement>('.masthead')!,
    host.querySelector<HTMLElement>('.introduction')!,
    host.querySelector<HTMLElement>('.subjects')!,
  ];
  const name = host.querySelector<HTMLElement>('.display-name')!;
  // Lay out what is left of the page while the driver links the shaders.
  // Neither the flight nor the landing should stop for it.
  delete root.dataset.later;
  // Start at full speed. Each flight supplies its own deceleration.
  const clock = { time: 0 };
  const timeline = gsap.timeline({ paused: true, onComplete: () => entry.abort() });
  timeline
    .addLabel('paper', 0)
    .to(clock, { time: 1, duration: 3.32, ease: 'none', onUpdate: request }, 'paper')
    .addLabel('ink', 2.46)
    .to(name, { opacity: 1, duration: 0.56, ease: 'sine.inOut' }, 'ink')
    .to(name, { '--inked': 12, duration: 0.8, ease: 'sine.inOut' }, 'ink')
    .to(copy, { opacity: 1, stagger: 0.12, duration: 0.56, ease: 'sine.inOut' }, 'ink')
    .set(copy, { pointerEvents: 'auto', stagger: 0.12 }, 'ink+=.18');

  // Keep the flight on local elapsed time. Global lag smoothing can
  // otherwise turn a long software-rendered frame into a near pause.
  let last = 0;
  function advance() {
    const now = performance.now();
    timeline.totalTime(timeline.totalTime() + Math.min(220, now - last) / 1000);
    last = now;
  }

  entry.signal.addEventListener(
    'abort',
    () => {
      gsap.ticker.remove(advance);
      timeline.kill();
      for (const el of [name, ...copy]) {
        el.style.removeProperty('opacity');
        el.style.removeProperty('pointer-events');
      }
      for (const axis of ['x', 'y', 'w', 'h']) canvas.style.removeProperty('--stage-' + axis);
      parts.settle();
      stage.w = 1;
      settle();
    },
    { once: true }
  );

  return {
    uniforms,
    get active() {
      return !entry.signal.aborted;
    },
    size(renderer: WebGLRenderer, box: DOMRect, compact: boolean) {
      const width = document.documentElement.clientWidth;
      // The hero is held in place while the page scrolls. Measure from its
      // resting place under the header.
      const header = host.parentElement!.offsetTop;
      const height = header + host.offsetHeight;
      const scale = Math.min(width / (portrait.matches ? 1160 : 1690), height / 1180);
      stage.set(width, height, scale, clock.time);
      landing.set(box.left, box.top - host.getBoundingClientRect().top + header, box.width, box.height);
      const style = canvas.style;
      style.setProperty('--stage-x', -landing.x + 'px');
      style.setProperty('--stage-y', -landing.y + 'px');
      style.setProperty('--stage-w', width + 'px');
      style.setProperty('--stage-h', height + 'px');
      const budget = compact ? 1_300_000 : 2_680_000;
      const ratio = Math.min(
        Math.max(compact ? 1.42 : 1, devicePixelRatio),
        compact ? 1.5 : 1.75,
        Math.sqrt(budget / (width * height))
      );
      const w = Math.round(width * ratio),
        h = Math.round(height * ratio);
      if (canvas.width === w && canvas.height === h) return false;
      renderer.setSize(w, h, false);
      return true;
    },
    update() {
      stage.w = clock.time;
      if (canvas.hidden) travel = Math.max(0, tip.getBoundingClientRect().bottom / stage.z);
      parts.advance(clock.time, stage.x / stage.z, stage.y / stage.z, travel);
    },
    async depart() {
      // Wait for the writing, but never for the continuous hover.
      const quote = note.querySelector('.note-air > .note-sheet .handwritten-quote')!;
      await Promise.all(quote.getAnimations({ subtree: true }).map(a => a.finished));
      if (entry.signal.aborted) return;
      note.setAttribute('data-leaving', '');
      note.dispatchEvent(new Event('depart'));
      await note.getAnimations()[0]?.finished;
    },
    start() {
      root.dataset.assembly = 'flying';
      name.style.setProperty('--inked', '0');
      gsap.ticker.tick();
      last = performance.now();
      gsap.ticker.add(advance);
    },
    stop: () => entry.abort(),
    dispose() {
      entry.abort();
      parts.texture.dispose();
    },
  };
}
