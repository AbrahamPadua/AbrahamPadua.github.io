// Every color of the boards needs a patch of its own on the printed sheet,
// however many books there are. One past the edge would print black.
import assert from 'node:assert/strict';
import { ATLAS, patches } from '../src/scripts/library/atlas.ts';

for (const count of [1, 90, 101, 102, 400]) {
  const colors = Array.from({ length: count }, (_, i) => 'color ' + i);
  const cells = [...patches([...colors, ...colors], 1000).values()];
  assert.equal(cells.length, count, 'One patch to a color');
  for (const [i, [x, y, w, h]] of cells.entries()) {
    assert.ok(x >= 226 && x + w <= ATLAS && y >= 1000, `Patch ${i} of ${count} is off the sheet`);
    assert.ok(cells.slice(0, i).every(([a, b, c, d]) => x >= a + c || x + w <= a || y >= b + d || y + h <= b), `Patch ${i} of ${count} covers another`);
  }
}
console.log('Patches for the boards passed');
