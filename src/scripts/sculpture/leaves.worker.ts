import { unpackRelief } from './relief.ts';
import { cutLeaves } from './sections.ts';

onmessage = ({ data: { packed, compact } }: MessageEvent<{ packed: ArrayBuffer; compact: boolean }>) => {
  unpackRelief(packed)
    .then((table) => {
      const cuts = cutLeaves(table, compact);
      const { compact: _, sheets, inserts, ...grids } = cuts;
      const arrays = [...Object.values(grids), inserts.data, ...sheets.flatMap((s) => [s.faces, s.folded, s.airborne])];
      // The bookmarks use one list for all three, and a buffer can only move once.
      postMessage(cuts, { transfer: [...new Set(arrays.map((a) => a.buffer))] });
    })
    // A rejection stays inside the worker. An error reaches the page, which keeps the still.
    .catch(reportError);
};
