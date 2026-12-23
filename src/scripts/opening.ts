import { subjects } from '../content/profile';
import { receiveReturn } from './receive-paper';
import { paperContext } from './sculpture/context';
import type { Sculpture } from './sculpture/scene';

export function setupOpening(opening: HTMLElement) {
  const entry = (window as Window & { paperEntry?: AbortController }).paperEntry;
  const arriving = () => !!entry && !entry.signal.aborted;
  const names = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-name')];
  const links = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-link')];
  const footnote = opening.querySelector<HTMLButtonElement>('.note-mark')!;
  const note = opening.querySelector<HTMLElement>('.note')!;
  const compact = matchMedia('(max-width:760px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const area = opening.querySelector<HTMLElement>('.sculpture')!;
  const print = area.querySelector('template')!;
  const canvas = opening.querySelector('canvas')!;
  let indexNow = 0;
  let expanded = false;
  let previewing = false,
    hoverTimer = 0;
  let sculpture: Sculpture | undefined;
  let warmed = false;
  let inView = false,
    failed = false,
    loading = false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  function poster() {
    if (!canvas.hidden) return;
    const id = subjects[indexNow].id;
    const picture =
      area.querySelector('picture') ??
      (print.content.querySelector('picture')!.cloneNode(true) as HTMLPictureElement);
    const small = picture.querySelector('source')!;
    const still = picture.querySelector('img')!;
    const url = '/art/' + id + '.webp';
    if (still.getAttribute('src') !== url) {
      small.srcset = id === 'audiosweep' ? '/art/audiosweep-small.webp' : url;
      still.src = url;
    }
    if (!picture.isConnected) area.prepend(picture);
    opening.dataset.renderer = 'still';
  }
  function fallback() {
    entry?.abort();
    closePreview();
    sculpture?.destroy();
    sculpture = undefined;
    opening.dataset.renderer = 'still';
    expanded = false;
    opening.removeAttribute('data-expanded');
    poster();
  }
  function unavailable() {
    failed = true;
    fallback();
  }
  function eligible() {
    return !reduced.matches && !connection?.saveData && !failed && inView;
  }
  async function enhance() {
    if (!eligible() || loading || sculpture) return;
    // Give the returning sheet first use of the GPU. Mount the homepage
    // under that sheet as soon as the first return frame is ready.
    const visit = (window as Window & { paperReturn?: { controller: AbortController } }).paperReturn;
    if (
      visit &&
      !visit.controller.signal.aborted &&
      document.documentElement.dataset.refolding === 'prepare'
    ) {
      window.addEventListener('paper-binding', enhance, {
        once: true,
        signal: visit.controller.signal,
      });
      visit.controller.signal.addEventListener('abort', enhance, { once: true });
      return;
    }
    loading = true;
    let deadline: number | undefined;
    try {
      if (arriving()) {
        // Commit the moving tip to the compositor before creating a context.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
      }
      if (!eligible()) return;
      const gl = paperContext(canvas, true);
      if (!gl) {
        unavailable();
        return;
      }
      // Start the paper requests alongside the Three.js import, only
      // once we know this device is able to render the entrance.
      if (arriving()) {
        // Cold GPU startup can block the main thread. Only time out
        // waiting for the module and the assets it needs to assemble.
        deadline = window.setTimeout(() => entry?.abort(), 1650);
        for (const file of ['relief.bin', 'leap.webp', 'light.webp', 'fibre.webp']) {
          const link = document.createElement('link');
          link.rel = 'preload';
          link.as = file.endsWith('.bin') ? 'fetch' : 'image';
          link.crossOrigin = 'anonymous';
          link.fetchPriority = 'high';
          link.href = '/art/' + file;
          document.head.append(link);
        }
      } else deadline = window.setTimeout(poster, visit ? 1050 : 1650);
      // Cut the paper in a worker while Three.js is still loading.
      const small = innerWidth < 768 || (navigator.hardwareConcurrency || 4) < 5;
      const leaves = import('./sculpture/load-leaves').then(({ loadLeaves }) => loadLeaves(small));
      // The mount below reports a failure, unless this returns before it.
      leaves.catch(() => {});
      const { mount } = await import('./sculpture/scene');
      if (!eligible()) return;
      const atStart = indexNow;
      sculpture = await mount(opening, atStart, gl, unavailable, leaves, entry);
      if (reduced.matches || failed) {
        fallback();
        return;
      }
      sculpture.visible(inView);
      // A pointer may already be resting on the first bookmark when
      // the optional renderer finishes loading over the still.
      if (previewing && indexNow === 0) choose(indexNow, 'preview');
      else if (indexNow !== atStart) sculpture.select(indexNow, previewing);
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Using still artwork', error);
      unavailable();
    } finally {
      clearTimeout(deadline);
      loading = false;
    }
  }
  opening.dataset.renderer = 'starting';
  entry?.signal.addEventListener('abort', poster, { once: true });
  // A first arrival at the top of the page is visible by construction.
  if (arriving() && !window.scrollY) {
    inView = true;
    void enhance();
  }
  new IntersectionObserver((entries) => {
    inView = entries.at(-1)!.isIntersecting;
    sculpture?.visible(inView);
    if (inView) {
      if (arriving()) void enhance();
      else if ('requestIdleCallback' in window) requestIdleCallback(enhance, { timeout: 1600 });
      else setTimeout(enhance, 200);
    }
  }).observe(opening.parentElement?.querySelector('.opening-range') ?? opening);
  reduced.addEventListener('change', () => (reduced.matches ? fallback() : enhance()));
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) sculpture?.destroy();
  });

  function showNote(visible: boolean) {
    note.hidden = !visible;
    footnote.setAttribute('aria-expanded', String(visible));
  }
  footnote.hidden = false;
  showNote(!compact.matches);
  compact.addEventListener('change', () => showNote(!compact.matches));
  footnote.addEventListener('click', () => showNote(note.hidden));

  function choose(index: number, intent: 'select' | 'preview' | 'activate' | 'restore' = 'select') {
    clearTimeout(hoverTimer);
    if (intent !== 'restore') entry?.abort();
    previewing = intent === 'preview';
    const lift = previewing || intent === 'activate';
    const id = subjects[index].id;
    if (!warmed && sculpture && eligible() && intent !== 'restore') {
      warmed = true;
      void import('./sculpture/unfold').catch(() => {
        warmed = false;
      });
    }
    opening.dataset.subject = id;
    const liftFirst = lift && index === 0 && !!sculpture;
    if (index !== indexNow || expanded !== liftFirst) sculpture?.select(index, lift);
    expanded = liftFirst;
    opening.toggleAttribute('data-expanded', expanded);
    indexNow = index;
    if (
      !sculpture &&
      (intent !== 'restore' ||
        reduced.matches ||
        connection?.saveData ||
        failed ||
        opening.dataset.renderer === 'still')
    )
      poster();
    names.forEach((name, i) => {
      if (index === i) name.setAttribute('aria-current', 'true');
      else name.removeAttribute('aria-current');
      links[i].hidden = i !== index;
    });
    if (intent === 'select' || intent === 'activate') {
      const url = new URL(location.href);
      if (index === 0) url.searchParams.delete('subject');
      else url.searchParams.set('subject', id);
      history.replaceState(history.state, '', url);
    }
  }
  function restore() {
    const id = new URL(location.href).searchParams.get('subject');
    choose(
      Math.max(
        0,
        subjects.findIndex((subject) => subject.id === id)
      ),
      'restore'
    );
  }
  // The URL remembers deliberate selections. A hover only borrows the
  // spread until the pointer returns to ordinary paper or leaves the book.
  function closePreview() {
    clearTimeout(hoverTimer);
    if (previewing && !opening.hasAttribute('data-grip') && !opening.hasAttribute('data-pulling'))
      restore();
  }
  restore();
  receiveReturn(opening, (index) => sculpture?.pose(index));
  window.addEventListener('pageshow', restore);
  window.addEventListener('popstate', restore);
  window.addEventListener('blur', closePreview);
  opening.addEventListener('pointerleave', closePreview);
  opening.addEventListener('pointercancel', closePreview);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePreview();
  });
  // These are ordinary links over the real paper openings. A passing
  // pointer doesn't flip chapters. Holding on a bookmark brings it forward.
  const plates = [...opening.querySelectorAll<HTMLAnchorElement>('[data-plate]')];
  // Pass only the live pose to the next page. The browser owns the
  // navigation, including modified clicks, scrolling, reload and Back.
  window.addEventListener('pageswap', (event) => {
    const url = event.activation?.entry?.url;
    if (
      !event.viewTransition ||
      reduced.matches ||
      !inView ||
      !url ||
      event.activation?.navigationType === 'traverse' ||
      opening.hasAttribute('data-departed')
    )
      return;
    const index = plates.findIndex((plate) => plate.href === url);
    if (index < 0) return;
    const pose = sculpture?.pose(index);
    if (!pose) return;
    try {
      sessionStorage.setItem('paper-arrival', JSON.stringify({
        url, pose, from: event.activation?.from?.id, at: Date.now(),
      }));
    } catch {
      return;
    }
    opening.setAttribute('data-turning', subjects[index].id);
    const clearTurn = () => opening.removeAttribute('data-turning');
    event.viewTransition.finished.then(clearTurn, clearTurn);
  });
  opening.addEventListener('paperrest', () => {
    if (!plates[indexNow].matches(':hover')) closePreview();
  });
  plates.forEach((plate, i) => {
    let touch = false;
    plate.addEventListener('pointerenter', (e) => {
      touch = e.pointerType === 'touch';
      if (touch || reduced.matches || e.buttons || arriving() || opening.hasAttribute('data-pulling'))
        return;
      clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => {
        if (plate.matches(':hover') && !opening.hasAttribute('data-grip')) choose(i, 'preview');
      }, 135);
    });
    plate.addEventListener('pointerleave', () => {
      clearTimeout(hoverTimer);
      // Allow a direct handoff across the narrow gap between bookmarks.
      if (previewing) hoverTimer = window.setTimeout(closePreview, 105);
    });
    plate.addEventListener('pointerdown', (e) => {
      touch = e.pointerType === 'touch';
    });
    plate.addEventListener('click', (event) => {
      clearTimeout(hoverTimer);
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (touch && indexNow !== i) event.preventDefault();
      // Remember this subject on Back without adding a preview to history.
      choose(i, 'activate');
    });
  });
  let active = true;
  function updateArea() {
    const ready = window.scrollY < 28;
    if (ready === active) return;
    closePreview();
    active = ready;
    opening.toggleAttribute('data-departed', !ready);
  }
  // The page slides over the introduction, so a link can have the focus
  // underneath it. The browser takes it for visible. Bring it back up.
  const page = opening.parentElement?.querySelector('.archive-intro');
  opening.addEventListener('focusin', ({ target }) => {
    if (!page || !(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
    if (scrollY && target.getBoundingClientRect().bottom > page.getBoundingClientRect().top) scrollTo(0, 0);
  });
  window.addEventListener('scroll', updateArea, { passive: true });
  updateArea();
  names.forEach((name, i) => {
    name.addEventListener('click', (e) => {
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        i === links.findIndex((link) => !link.hidden)
      )
        return;
      e.preventDefault();
      choose(i);
    });
    name.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const next = (i + (event.key === 'ArrowRight' ? 1 : -1) + names.length) % names.length;
        names[next].focus();
        choose(next);
      }
    });
  });
}
