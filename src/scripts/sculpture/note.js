// Bend the loading page before Three.js arrives. Each strip is a rigid
// cross-section. Integrating the tangent keeps the paper's length constant
// even when a gust rolls one end towards the viewer.
(() => {
  const entry = window.paperEntry;
  if (!entry || !Element.prototype.animate || !CSS.supports('width', '1cqw')) return;
  const note = document.querySelector('.entry-note');
  const air = note.firstElementChild;
  const page = air.firstElementChild;
  const count = 20;
  const width = 100 / count;
  const panels = Array.from({ length: count }, (_, i) => {
    const strip = document.createElement('div');
    strip.className = 'note-panel';
    strip.setAttribute('aria-hidden', 'true');
    strip.style.width = 'calc(' + width + 'cqw + 1px)';
    const face = page.cloneNode(true);
    face.style.left = -i * width + 'cqw';
    strip.append(face);
    return strip;
  });

  // Air travels left to right. A fast ripple damps out as the page settles
  // into a shallow bow. Combine two slower modes while it hangs in the air.
  const { sin, cos, PI } = Math;
  const cycle = 6.4;
  function shape(t, exit) {
    const phase = t * 2 * PI / cycle;
    const sections = [];
    const incoming = Math.max(0, 1 - t / 1.4) ** 1.5;
    let x = 0, z = 0;
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count;
      const s = u - .5;
      const gust = Math.min(1, Math.max(0, (exit - .21 * u) * 4));
      const angle = .39 * s + .16 * sin(5 * u - 3 * phase) + .07 * sin(8 * u - 5 * phase)
        + incoming * (.94 * sin(6 * u - 10 * t) - .24)
        + gust * (.83 * sin(5.4 * u - 9 * exit) + .18);
      sections.push({ x, z, angle });
      x += width * cos(angle);
      z += width * sin(angle);
    }
    return sections.map(p => ({
      transform: 'translate3d(' + (p.x + (100 - x) / 2) + 'cqw,0,' + (p.z - z / 2) + 'cqw) rotateY(' + -p.angle + 'rad)',
      filter: 'brightness(' + (.88 + .13 * cos(p.angle - .38)) + ')',
    }));
  }
  // The compositor can keep moving all the strips during shader compilation.
  function bend(start, duration, samples, leaving) {
    const frames = Array.from({ length: samples + 1 }, (_, i) => {
      const elapsed = i * duration / samples;
      return shape(start + elapsed, leaving ? elapsed : 0);
    });
    return panels.map((panel, i) => panel.animate(frames.map(frame => frame[i]), {
      duration: duration * 1000, delay: leaving ? 0 : start * 1000,
      iterations: start && !leaving ? Infinity : 1, fill: leaving ? 'forwards' : 'none',
    }));
  }
  air.append(...panels);
  page.style.opacity = '0';
  const lift = bend(0, 1.4, 32, false);
  const drift = bend(1.4, cycle, 80, false);
  note.addEventListener('depart', () => {
    const t = drift[0].currentTime / 1000;
    for (const a of drift) a.cancel();
    bend(t, .8, 20, true);
  }, { once: true, signal: entry.signal });
  entry.signal.addEventListener('abort', () => {
    for (const a of [...lift, ...drift]) a.cancel();
    for (const panel of panels) panel.remove();
    page.style.removeProperty('opacity');
  }, { once: true });
})();
