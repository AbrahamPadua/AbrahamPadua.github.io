import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4 } from 'three';
import { bookmarks, count, makeLeaves } from '../src/scripts/sculpture/geometry.ts';
import { makePoses } from '../src/scripts/sculpture/pieces.ts';

const data = await readFile(new URL('../public/art/relief.bin', import.meta.url));
const table = data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
for (const compact of [false,true]) {
  const hero = makeLeaves(table,compact).model;
  const edges = mesh => {
    const { position, page } = mesh.attributes;
    const visible = [];
    for (let i=0;i<page.count;i++) {
      if (page.getW(i)===0 && page.getZ(i)<0) {
        visible.push(position.getX(i), position.getY(i), position.getZ(i));
      }
    }
    return visible;
  };
  const reference = edges(hero);
  assert.equal(new Set(hero.attributes.piece.array).size,count+3+8);
  assert.ok(hero.drawRange.count < hero.index.count, 'At rest, backs exist outside the visible draw range');
  for (const cut of bookmarks) {
    const { model, pieces, frontCount } = makeLeaves(table,compact,cut);
    const { piece, position } = model.attributes;
    const indices = model.index.array;
    assert.deepEqual(edges(model), reference, 'Every gathered fore-edge matches the homepage in 3D');
    assert.equal(pieces.length, count+3+8);
    const depths = pieces.map(() => [Infinity,-Infinity]);
    for (let k=0;k<indices.length;k+=3) {
      const a = indices[k], b = indices[k+1], c = indices[k+2];
      const id = piece.getX(a);
      assert.equal(id, piece.getX(b), 'A triangle bridges two sheets');
      assert.equal(id, piece.getX(c), 'A triangle bridges two sheets');
      const [lo,hi]=depths[id];
      const z=position.getZ(a);
      depths[id][0]=Math.min(lo,z);
      depths[id][1]=Math.max(hi,z);
      if (k<frontCount) {
        assert.equal(pieces[id].page, cut);
        assert.equal(pieces[id].kind, 1);
      }
    }
    assert.ok(depths.every(([lo,hi])=>hi-lo>20),'All paper parts have depth');
    const poses=makePoses(pieces,cut);
    const matrices=poses.texture.image.data;
    const start=matrices.slice();
    poses.advance(.5);
    const distinct=new Set();
    for (const [i] of pieces.entries()) {
      const m=new Matrix4().fromArray(matrices,i*16);
      assert.ok(Math.abs(m.determinant()-1)<.00001,'Sheet rotation preserves volume');
      distinct.add(m.toArray().join(','));
    }
    assert.equal(distinct.size,pieces.length,'Each sheet can move independently');
    poses.advance(0);
    assert.deepEqual(matrices,start);
    console.log(compact?'Phone':'Desktop','cut',cut,'independent parts',distinct.size,
      'triangles',indices.length/3,'submitted',model.drawRange.count/3);
    poses.texture.dispose();
    model.dispose();
  }
  hero.dispose();
}
