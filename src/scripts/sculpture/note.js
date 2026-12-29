// Bend the loading page before Three.js arrives. Each strip is a rigid
// cross-section. Integrating the tangent keeps the paper's length constant
// even when a gust rolls one end towards the viewer.
(() => {
  const entry = window.paperEntry;
  if (!entry || !Element.prototype.animate || !CSS.supports('width', '1cqw')) return;
  const note = document.querySelector('.entry-note');
  const updraft = note.querySelector('.note-updraft');
  const air = note.querySelector('.note-air');
  const page = air.firstElementChild;
  const count = 20;
  const width = 100 / count;
  const box = page.querySelector('.handwritten-quote').viewBox.baseVal;
  const step = box.width / count;
  const panels = Array.from({ length: count }, (_, i) => {
    const strip = document.createElement('div');
    strip.className = 'note-panel';
    strip.setAttribute('aria-hidden', 'true');
    strip.style.width = 'calc(' + width + 'cqw + 1px)';
    const face = page.cloneNode(true);
    // Animate only the words that touch this strip, including its seam.
    const left = box.x + i * step;
    for (const word of face.querySelectorAll('g')) {
      if (+word.dataset.to < left - 2 || +word.dataset.from > left + step + 2) word.remove();
    }
    face.style.left = -i * width + 'cqw';
    strip.append(face);
    return strip;
  });

  // Air travels left to right. A fast ripple damps out as the page settles
  // into a shallow bow. Combine two slower modes while it hangs in the air.
  const { sin, cos, PI } = Math;
  const entrance = 2.2, cycle = 6.4;
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  function shape(t, exit) {
    const phase = t * 2 * PI / cycle;
    // The vertical pulse rocks the sheet a little after each lift. Ease
    // out of the pulse wherever the renderer finishes, even mid-cycle.
    const idle = Math.max(0, t - entrance) % cycle;
    const a = idle * 2 * PI / 2.2;
    const p = smooth(idle / .78) * smooth((cycle - idle) / .76) * (1 - smooth(exit / .42));
    const sway = p * (4.3 * sin(.76 * a) + 2.1 * sin(1.72 * a + .6));
    const rise = p * (17 * cos(a) + 4.5 * sin(2 * a - .42) + 3 * cos(.61 * a));
    const depth = p * 18 * sin(a - .65);
    const roll = p * (6.2 * sin(a + .7) + 3 * sin(a * 1.72));
    const pitch = p * (17 * cos(a - .93) + 7 * sin(a * 2.38));
    const yaw = p * 8 * sin(a - 1.24);
    const motion = {
      transform: 'translate3d(' + sway + '%,' + rise + '%,' + depth + 'px) rotate(' + roll +
        'deg) rotateX(' + pitch + 'deg) rotateY(' + yaw + 'deg)',
    };
    const sections = [];
    const incoming = Math.max(0, 1 - t / entrance) ** 1.5;
    let x = 0, z = 0;
    for (let i = 0; i < count; i++) {
      const u = (i + .5) / count;
      const s = u - .5;
      const gust = Math.min(1, Math.max(0, (exit - .21 * u) * 4));
      const ripple = (.26 + .12 * cos(a + .5)) * sin(5.8 * u - a * 2.3)
        + .13 * sin(9 * u - 3.4 * a) + .35 * s * cos(a - .62);
      const angle = p * ripple + .39 * s + .16 * sin(5 * u - 3 * phase) + .07 * sin(8 * u - 5 * phase)
        + incoming * (.94 * sin(6 * u - 6.6 * t) - .24)
        + gust * (.83 * sin(5.4 * u - 9 * exit) + .18);
      sections.push({ x, z, angle });
      x += width * cos(angle);
      z += width * sin(angle);
    }
    return [motion, ...sections.map(part => ({
      transform: 'translate3d(' + (part.x + (100 - x) / 2) + 'cqw,0,' + (part.z - z / 2) + 'cqw) rotateY(' + -part.angle + 'rad)',
      filter: 'brightness(' + (.88 + .13 * cos(part.angle - .38)) + ')',
    }))];
  }
  // The compositor can keep moving all the strips during shader compilation.
  function bend(start, duration, samples, leaving) {
    const frames = Array.from({ length: samples + 1 }, (_, i) => {
      const elapsed = i * duration / samples;
      return shape(start + elapsed, leaving ? elapsed : 0);
    });
    return [updraft, ...panels].map((panel, i) => panel.animate(frames.map(frame => frame[i]), {
      duration: duration * 1000, delay: leaving ? 0 : start * 1000,
      iterations: start && !leaving ? Infinity : 1, fill: leaving ? 'forwards' : 'none',
    }));
  }
  air.append(...panels);
  page.style.opacity = '0';
  const lift = bend(0, entrance, 32, false);
  const drift = bend(entrance, cycle, 96, false);
  let release = [];
  note.addEventListener('depart', () => {
    const t = drift[0].currentTime / 1000;
    for (const a of drift) a.cancel();
    release = bend(t, .8, 20, true);
  }, { once: true, signal: entry.signal });
  entry.signal.addEventListener('abort', () => {
    for (const a of [...lift, ...drift, ...release]) a.cancel();
    for (const panel of panels) panel.remove();
    page.style.removeProperty('opacity');
  }, { once: true });
})();
