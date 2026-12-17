export function setupAlignment(figure: HTMLElement) {
  const strip = figure.querySelector<HTMLElement>('.lower')!;
  const controls = figure.querySelector<HTMLElement>('.sync-controls')!;
  const status = figure.querySelector<HTMLElement>('[role=status]')!;
  const start = -2;
  const limit = 4;
  let offset = start;
  let drag: { pointer: number; start: number; offset: number; width: number } | null = null;
  const clamp = (value: number) => Math.min(limit, Math.max(-limit, value));

  function move(value: number) {
    strip.style.setProperty('--offset', String(clamp(value)));
  }
  function commit(value: number, announce = true) {
    offset = Math.round(clamp(value));
    move(offset);
    strip.setAttribute('aria-valuenow', String(offset));
    const text = offset === 0 ? 'Aligned' : Math.abs(offset) + ' frame' +
      (Math.abs(offset) === 1 ? '' : 's') + (offset < 0 ? ' left' : ' right');
    strip.setAttribute('aria-valuetext', text);
    if (announce) status.textContent = text;
    figure.toggleAttribute('data-aligned', offset === 0);
    for (const button of controls.querySelectorAll('button')) {
      const action = button.dataset.action;
      const atBound = (action === 'left' && offset === -limit) || (action === 'right' && offset === limit);
      button.setAttribute('aria-disabled', String(atBound));
    }
  }

  strip.setAttribute('role', 'slider');
  strip.setAttribute('aria-valuemin', String(-limit));
  strip.setAttribute('aria-valuemax', String(limit));
  strip.setAttribute('aria-label', 'Position of lower film strip');
  strip.setAttribute('aria-describedby', 'sync-help');
  strip.tabIndex = 0;
  strip.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    const width = strip.querySelector('span')!.getBoundingClientRect().width;
    drag = { pointer: event.pointerId, start: event.clientX, offset, width };
    strip.setPointerCapture(event.pointerId);
    strip.setAttribute('data-dragging', '');
  });
  strip.addEventListener('pointermove', (event) => {
    if (drag?.pointer === event.pointerId) move(drag.offset + (event.clientX - drag.start) / drag.width);
  });
  strip.addEventListener('pointerup', (event) => {
    if (drag?.pointer !== event.pointerId) return;
    strip.removeAttribute('data-dragging');
    commit(drag.offset + (event.clientX - drag.start) / drag.width);
    drag = null;
  });
  strip.addEventListener('lostpointercapture', () => {
    if (!drag) return;
    strip.removeAttribute('data-dragging');
    commit(drag.offset);
    drag = null;
  });
  strip.addEventListener('keydown', (event) => {
    const steps: Record<string, number> = {
      ArrowLeft: offset - 1, ArrowDown: offset - 1, ArrowRight: offset + 1,
      ArrowUp: offset + 1, Home: -limit, End: limit,
    };
    if (event.key in steps) { event.preventDefault(); commit(steps[event.key], false); }
  });
  controls.addEventListener('click', event => {
    const action = (event.target as Element).closest('button')?.dataset.action;
    if (action === 'align') commit(0);
    if (action === 'reset') commit(start);
    if (action === 'left') commit(offset - 1);
    if (action === 'right') commit(offset + 1);
  });
  strip.setAttribute('data-dragging', '');
  commit(start, false);
  requestAnimationFrame(() => { if (!drag) strip.removeAttribute('data-dragging'); });
  controls.hidden = false;
}
