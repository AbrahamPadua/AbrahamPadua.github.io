// Places on the printed sheets, without drawing any of them.
export const ATLAS = 4096;
export type Cell = [x: number, y: number, width: number, height: number];

// One patch to a color, in rows from this height down. The first 226 px of
// a row are kept for the edges of the pages.
export function patches(colors: Iterable<string>, top: number) {
  const cells = new Map<string, Cell>(), first = 226, wide = 38, per = Math.floor((ATLAS - first) / wide);
  for (const color of new Set(colors)) {
    const n = cells.size;
    cells.set(color, [first + (n % per) * wide, top + Math.floor(n / per) * 90, 34, 82]);
  }
  return cells;
}
