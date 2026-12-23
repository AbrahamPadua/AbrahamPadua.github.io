import data from './covers.json';

// Written by scripts/covers.mjs. The jacket on file, where it sits on the
// shared sheet, and the two colors of the spine that belongs to it.
export interface Cover {
  src: string;
  width: number;
  height: number;
  sheet: [x: number, y: number, width: number, height: number];
  spine: string;
  ink: string;
}
export const covers = data as unknown as Partial<Record<string, Cover>>;
