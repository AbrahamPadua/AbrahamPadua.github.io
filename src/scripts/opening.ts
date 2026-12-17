import { subjects } from '../content/profile';

export function setupOpening(opening: HTMLElement) {
  const names = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-name')];
  const links = [...opening.querySelectorAll<HTMLAnchorElement>('.subject-link')];
  const footnote = opening.querySelector<HTMLButtonElement>('.note-mark')!;
  const note = opening.querySelector<HTMLElement>('.note')!;
  const compact = matchMedia('(max-width:760px)');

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
