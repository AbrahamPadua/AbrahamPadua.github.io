// A book with notes, opened in front of the room.
import type { Book } from '../../content/books';
import { covers } from '../../content/covers';
import { element, still } from './drive';
import { colors } from './paper';

/** Takes the book from its place in the window and opens it at the notes.
    Resolves once it is shut again. It only flies back while its button is
    still on the shelf. */
export async function read(book: Book, from: DOMRect, button: HTMLElement) {
  const { title, author, notes = [] } = book, file = covers[book.slug], [stock, ink] = colors(book);
  const page = element('div', { class: 'page', tabindex: '0', autofocus: '' },
    element('h2', { id: 'open-title' }, title), element('p', { class: 'by' }, author),
    ...notes.map((note) => element('p', {}, note)));
  const board = element('div', { class: 'board', 'aria-hidden': 'true' },
    file ? element('img', { src: file.src, alt: '', decoding: 'sync' }) : element('b', { style: `background:${stock};color:${ink}` }, title));
  const volume = element('div', { class: 'volume', style: `--proportion:${file ? file.width / file.height : 0.655}` }, page, board);
  const close = element('button', { type: 'button' }, 'Close');
  const dialog = element('dialog', { class: 'open-book', 'aria-labelledby': 'open-title' }, volume, close);
  document.body.append(dialog);
  dialog.showModal();

  // It leaves the shelf as it stood there, and the cover swings open on the way.
  const own = volume.getBoundingClientRect(), timing = { duration: 1300, fill: 'both' } as const;
  const shelved = `translate(${from.left - own.left}px,${from.top - own.top}px) scale(${from.width / own.width},${from.height / own.height})`;
  const swing = (degrees: number) => `perspective(${own.height * 3}px) rotateY(${degrees}deg)`;
  const moves = [
    dialog.animate({ backgroundColor: ['#0000', '#000c'] }, timing),
    close.animate({ opacity: [0, 0, 1] }, timing),
    volume.animate({ transform: [shelved, 'none', 'none'], offset: [0, 0.6, 1], easing: 'cubic-bezier(.45,0,.2,1)' }, timing),
    board.animate({ transform: [swing(0), swing(0), swing(-180)], offset: [0, 0.3, 1], easing: 'cubic-bezier(.45,0,.2,1)' }, timing),
  ];
  let shutting = false;
  async function shut() {
    // A second press does not wait for the cover.
    if (!shutting && button.isConnected && !still.matches) {
      shutting = true;
      for (const move of moves) move.reverse();
      await Promise.all(moves.map((move) => move.finished));
    }
    dialog.close();
  }
  close.addEventListener('click', shut);
  dialog.addEventListener('click', ({ target }) => { if (target === dialog) void shut(); });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void shut();
  });
  await new Promise((done) => dialog.addEventListener('close', done, { once: true }));
  dialog.remove();
}
