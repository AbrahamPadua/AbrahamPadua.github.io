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
  let expanded = false;
  let previewing = false, hoverTimer = 0;
  let sculpture: Sculpture | undefined;
  let inView = false, failed = false, loading = false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  function poster() {
    const id = subjects[indexNow].id;
    const small = opening.querySelector('source')!;
    const url = '/art/' + id + '.webp';
    if (still.getAttribute('src') !== url) {
      small.srcset = id === 'audiosweep' ? '/art/audiosweep-small.webp' : url;
      still.src = url;
    }
  }
  function fallback() {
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
      if (indexNow !== atStart || expanded) sculpture.select(indexNow,expanded);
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
  footnote.hidden = false;
  showNote(!compact.matches);
  compact.addEventListener('change', () => showNote(!compact.matches));
  footnote.addEventListener('click', () => showNote(note.hidden));

  function choose(index: number, update = true, lift = false) {
    clearTimeout(hoverTimer);
    previewing = !update && lift;
    const id = subjects[index].id;
    opening.dataset.subject = id;
    const liftFirst = lift && index===0 && !!sculpture;
    if (index !== indexNow || expanded!==liftFirst) sculpture?.select(index,lift);
    expanded = liftFirst;
    opening.toggleAttribute('data-expanded',expanded);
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
  // The URL remembers deliberate selections. A hover only borrows the
  // spread until the pointer returns to ordinary paper or leaves the book.
  function closePreview() {
    clearTimeout(hoverTimer);
    if (previewing) restore();
  }
  restore();
  window.addEventListener('pageshow', restore);
  window.addEventListener('popstate', restore);
  window.addEventListener('blur', closePreview);
  opening.addEventListener('pointerleave', closePreview);
  opening.addEventListener('pointercancel', closePreview);
  opening.addEventListener('keydown', e => {
    if (e.key === 'Escape') closePreview();
  });
  // These are ordinary links over the real paper openings. A passing
  // pointer doesn't flip chapters. Holding on a bookmark brings it forward.
  const plates = [...opening.querySelectorAll<HTMLAnchorElement>('[data-plate]')];
  plates.forEach((plate,i) => {
    let touch=false;
    plate.addEventListener('pointerenter',e=>{
      touch=e.pointerType==='touch';
      if(touch || reduced.matches || e.buttons) return;
      clearTimeout(hoverTimer);
      hoverTimer=window.setTimeout(()=>{
        if (plate.matches(':hover')) choose(i,false,true);
      },135);
    });
    plate.addEventListener('pointerleave',()=>{
      clearTimeout(hoverTimer);
      // Allow a direct handoff across the narrow gap between bookmarks.
      if (previewing) hoverTimer=window.setTimeout(closePreview,105);
    });
    plate.addEventListener('pointerdown',e=>{touch=e.pointerType==='touch';});
    plate.addEventListener('click',event=>{
      clearTimeout(hoverTimer);
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if(touch && indexNow!==i) {
        event.preventDefault();
        choose(i,true,true);
        return;
      }
      // Remember this subject on Back without adding a preview to history.
      choose(i,true,true);
    });
  });
  let active = true;
  function updateArea() {
    const ready = window.scrollY < 28;
    if(ready===active) return;
    closePreview();
    active=ready;
    opening.toggleAttribute('data-departed',!ready);
  }
  window.addEventListener('scroll',updateArea,{passive:true});
  updateArea();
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
