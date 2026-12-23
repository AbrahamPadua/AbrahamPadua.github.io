import { BufferAttribute, BufferGeometry, DataTexture, DynamicDrawUsage, FloatType, Matrix4, RGBAFormat } from 'three';
import { cutLeaves, type LeafCuts } from './sections.ts';

export { across, bookmarks, count, height, midline, width } from './sections.ts';

export const makeLeaves = (table: ArrayBuffer, compact: boolean, cut?: number, fitted = true) =>
  bindLeaves(cutLeaves(table, compact, fitted), cut);

export function bindLeaves(cuts: LeafCuts, cut?: number) {
  const model = new BufferGeometry();
  model.setAttribute('position', new BufferAttribute(cuts.xyz, 3));
  model.setAttribute('sheetUV', new BufferAttribute(cuts.uv, 2));
  model.setAttribute('cutUV', new BufferAttribute(cuts.cutUV, 2, true));
  model.setAttribute('page', new BufferAttribute(cuts.plane, 4));
  model.setAttribute('hull', new BufferAttribute(cuts.hull, 4, true));
  model.setAttribute('piece', new BufferAttribute(cuts.ids, 1));
  const { data, width, height } = cuts.inserts;
  const inserts = new DataTexture(data, width, height, RGBAFormat, FloatType);
  inserts.needsUpdate = true;
  const sheets = cuts.sheets.map(({ faces, ...sheet }) => {
    const geometry = new BufferGeometry();
    for (const [name, attribute] of Object.entries(model.attributes))
      geometry.setAttribute(name, attribute);
    geometry.setIndex(new BufferAttribute(faces, 1));
    return { ...sheet, geometry, matrix: new Matrix4() };
  });

  // Keep the individual geometries, including their reverse sides. Combine
  // the submitted triangles for the resting stack in one draw. Only a
  // pulled leaf needs its own mesh and a denser grid around its free end.
  const unbound = sheets.reduce((sum, s) => sum + Math.max(s.folded.length, s.airborne.length), 0);
  const indices = new Uint32Array(unbound);
  const index = new BufferAttribute(indices, 1).setUsage(DynamicDrawUsage);
  model.setIndex(index);
  const target = sheets.find((s) => s.kind === 1 && s.page === cut);
  const frontCount = target?.folded.length ?? 0;
  function detach(sheet?: (typeof sheets)[number]) {
    let n = 0;
    if (target && sheet !== target) {
      indices.set(target.folded);
      n = frontCount;
    }
    for (const s of sheets) {
      if (s === sheet || s === target) continue;
      indices.set(s.folded, n);
      n += s.folded.length;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    model.setDrawRange(0, n);
  }
  detach();
  function dispose() {
    for (const s of sheets) s.geometry.dispose();
    inserts.dispose();
    model.dispose();
  }
  return { model, sheets, frontCount, detach, dispose, inserts };
}

export type PaperStack = ReturnType<typeof bindLeaves>;
export type PaperSheet = PaperStack['sheets'][number];
