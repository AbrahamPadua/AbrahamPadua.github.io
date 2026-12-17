import { subjects } from '../content/profile';
import type { Sculpture } from './sculpture/scene';

export function setupOpening(opening: HTMLElement) {
  const names = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-name')];
  const links = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-link')];
  const footnote = opening.querySelector<HTMLButtonElement>('.note-mark')!;
  const note = opening.querySelector<HTMLElement>('.note')!;
  const compact = matchMedia('(max-width:760px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const still = opening.querySelector<HTMLImageElement>('.sculpture img')!;
  const canvas = opening.querySelector('canvas')!;
  let indexNow = 0;
  let sculpture: Sculpture | undefined;
  let inView = false, failed = false, loading = false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  function poster() {
    const id = subjects[indexNow].id;
    const small = opening.querySelector('source')!;
    const url = '/art/' + id + '.webp';
    if (still.getAttribute('src') !== url) {
      small.srcset = id === 'speech' ? '/art/speech-small.webp' : url;
      still.src = url;
    }
  }
  function fallback() {
    sculpture?.destroy();
    sculpture = undefined;
    opening.dataset.renderer = 'still';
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
    loading = true;
    try {
      await still.decode().catch(() => {});
      if (!eligible()) return;
      const gl = canvas.getContext('webgl2', {
        alpha: false, antialias: !compact.matches, powerPreference: 'low-power',
      });
      if (!gl) { unavailable(); return; }
      const { mount } = await import('./sculpture/scene');
      if (!eligible()) return;
      const atStart = indexNow;
      sculpture = await mount(opening, atStart, gl, unavailable);
      if (reduced.matches || failed) { fallback(); return; }
      sculpture.visible(inView);
      if (indexNow !== atStart) sculpture.select(indexNow);
    } catch (error) {
      if (import.meta.env.DEV) console.warn('Using still artwork', error);
      unavailable();
    } finally {
      loading = false;
    }
  }
  opening.dataset.renderer = 'still';
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sculpture?.visible(inView);
    if (inView) {
      if ('requestIdleCallback' in window) requestIdleCallback(enhance, { timeout: 1600 });
      else setTimeout(enhance, 200);
    }
  }).observe(opening);
  reduced.addEventListener('change', () => reduced.matches ? fallback() : enhance());
  window.addEventListener('pagehide', e => { if (!e.persisted) fallback(); });

  function showNote(visible: boolean) {
    note.hidden = !visible;
    footnote.setAttribute('aria-expanded', String(visible));
  }
  showNote(!compact.matches);
  compact.addEventListener('change', () => showNote(!compact.matches));
  footnote.addEventListener('click', () => showNote(note.hidden));

  function choose(index: number, update = true) {
    const id = subjects[index].id;
    opening.dataset.subject = id;
    if (index !== indexNow) sculpture?.select(index);
    indexNow = index;
    if (!sculpture) poster();
    names.forEach((name, i) => {
      if (index === i) name.setAttribute('aria-current', 'true');
      else name.removeAttribute('aria-current');
      links[i].hidden = i !== index;
    });
    if (update) {
      const url = new URL(location.href);
      if (index === 0) url.searchParams.delete('subject');
      else url.searchParams.set('subject', id);
      history.replaceState(history.state, '', url);
    }
  }
  function restore() {
    const id = new URL(location.href).searchParams.get('subject');
    choose(Math.max(0, subjects.findIndex((subject) => subject.id === id)), false);
  }
  restore();
  window.addEventListener('pageshow', restore);
  window.addEventListener('popstate', restore);
  names.forEach((name, i) => {
    name.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || i === links.findIndex(link => !link.hidden)) return;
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
