import type { Texture } from 'three';
import { printLeaf, printTexture, tridentPage, utakPage } from './falling-leaf';

// The figures on the page that show these two sheets out of the brain.
const figures = new Map([
  [utakPage, '.leaf'],
  [tridentPage, '.trident'],
]);
// Pixels across a sheet. It can fill most of a phone.
const across = 1024;

/** The pencil on a sheet in the hand. It is copied from the figure further
 *  down the page, the first time somebody presses on that sheet. */
export function pencilDrawings(data: { uPencil: { value: Texture | null }; uDrawn: { value: number } }, request: () => void) {
  const texture = (data.uPencil.value = printTexture());
  const prints = new Map<number, HTMLCanvasElement>();
  const asked = new Set<number>();
  let held = -1;
  let shown = -1;

  function show() {
    const print = prints.get(held);
    data.uDrawn.value = +!!print;
    if (!print || shown === held) return;
    shown = held;
    // The two canvases differ in size, and a texture keeps its first.
    texture.dispose();
    texture.image = print;
    texture.needsUpdate = true;
  }
  async function fetch(id: number) {
    const figure = document.querySelector<HTMLElement>(figures.get(id) ?? '');
    if (!figure || asked.has(id)) return;
    asked.add(id);
    try {
      await Promise.all([
        document.fonts.ready,
        ...Array.from(figure.querySelectorAll('img'), (image) => {
          image.loading = 'eager';
          return image.decode();
        }),
      ]);
      if (!figure.offsetWidth) throw Error('The figure is not laid out');
      prints.set(id, printLeaf(figure, across / figure.offsetWidth));
    } catch {
      // The sheet stays blank. Try again at the next press.
      asked.delete(id);
      return;
    }
    if (held !== id) return;
    show();
    request();
  }
  return {
    fetch(id: number) {
      if (figures.has(id)) void fetch(id);
    },
    /** The sheet in the hand, or -1. */
    hold(id: number) {
      held = id;
      show();
      this.fetch(id);
    },
    dispose() {
      held = -1;
      texture.dispose();
    },
  };
}
