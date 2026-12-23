// From one bookcase to the next, like a slideshow. A sideways swipe or a
// sideways scroll meets some resistance first. Past a threshold the view lets
// go and moves on by exactly one case. Short of it, everything springs back.
// Up and down stay with the page.
export interface SlideOptions {
  free: () => boolean;
  // Is there a case on that side?
  open: (way: 1 | -1) => boolean;
  // How far a pointer travels before the view lets go, in pixels.
  threshold: () => number;
  // Undecided: from 0 at rest to 1 at the threshold.
  lean: (way: 1 | -1, progress: number, pixels: number) => void;
  back: () => void;
  go: (way: 1 | -1) => void;
}

export function watchSwipes(view: HTMLElement, { free, open, threshold, lean, back, go }: SlideOptions) {
  let hand: { id: number; x: number; y: number; from: number; decided: boolean; done: boolean; trail: [number, number][] } | undefined;
  let swiped = false;
  const wayOf = (dx: number): 1 | -1 => (dx < 0 ? 1 : -1);
  function reach(dx: number) {
    const way = wayOf(dx), far = Math.abs(dx) / threshold();
    if (!open(way)) {
      // Nothing further on that side. It gives a little and no more.
      lean(way, 0, dx * 0.16);
      return false;
    }
    if (far < 1) {
      lean(way, far, dx * 0.45);
      return false;
    }
    go(way);
    return true;
  }
  view.addEventListener('pointerdown', (event) => {
    swiped = false;
    if (!event.isPrimary || event.button || !free()) return;
    hand = { id: event.pointerId, x: event.clientX, y: event.clientY, from: event.clientX, decided: false, done: false, trail: [] };
  });
  view.addEventListener('pointermove', (event) => {
    if (!hand || event.pointerId !== hand.id || hand.done) return;
    const dx = event.clientX - hand.x, dy = event.clientY - hand.y;
    if (!hand.decided) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) hand = undefined;
      if (!hand || Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      hand.decided = swiped = true;
      hand.from = event.clientX;
      view.setPointerCapture(event.pointerId);
    }
    hand.trail.push([event.timeStamp, event.clientX]);
    if (hand.trail.length > 6) hand.trail.shift();
    hand.done = reach(event.clientX - hand.from);
  });
  const release = (event: PointerEvent) => {
    const { decided, done, from, trail } = hand ?? {};
    if (!hand || event.pointerId !== hand.id) return;
    hand = undefined;
    if (!decided || done || !trail || from === undefined) return;
    // A quick flick counts, even a short one.
    const [t, x] = trail[0], speed = (event.clientX - x) / Math.max(1, event.timeStamp - t), dx = event.clientX - from;
    const flicked = event.type === 'pointerup' && Math.abs(speed) > 0.55 && Math.abs(dx) > 18 && speed * dx > 0;
    if (flicked && open(wayOf(dx))) go(wayOf(dx));
    else back();
  };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);
  view.addEventListener('dragstart', (event) => event.preventDefault());
  // The end of a swipe is not a click on the book under it.
  view.addEventListener('click', (event) => {
    if (!swiped) return;
    swiped = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true });

  /* A trackpad or a tilting wheel. One gesture moves one case, however long
     its momentum runs on. */
  let sum = 0, last = 0, fired = 0, spent = false, before = 0, quiet = 0;
  view.addEventListener('wheel', (event) => {
    const step = event.deltaMode === 1 ? event.deltaX * 24 : event.deltaX;
    if (Math.abs(step) <= Math.abs(event.deltaY) || !free()) return;
    event.preventDefault();
    const now = event.timeStamp, size = Math.abs(step);
    // A pause, or a push stronger than the fading momentum, is a new gesture.
    if (now - last > 220 || (spent && now - fired > 420 && size > before * 1.5 + 9)) {
      sum = 0;
      spent = false;
    }
    last = now;
    before = size;
    clearTimeout(quiet);
    if (spent) return;
    sum -= step;
    if (reach(sum)) {
      spent = true;
      fired = now;
    } else quiet = window.setTimeout(() => {
      sum = 0;
      back();
    }, 220);
  }, { passive: false });
}
