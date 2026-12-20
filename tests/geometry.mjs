import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { bookmarks, count, makeLeaves } from '../src/scripts/sculpture/geometry.ts';
import { fitSheets } from '../src/scripts/sculpture/folds.ts';
import { makeAssembly } from '../src/scripts/sculpture/assembly.ts';
import { makePoses } from '../src/scripts/sculpture/pieces.ts';

const data = await readFile(new URL('../public/art/relief.bin', import.meta.url));
const table = data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
const fields = await readFile(new URL('../public/art/folds.bin', import.meta.url));
const folds = fields.buffer.slice(fields.byteOffset,fields.byteOffset+fields.byteLength);
// Page boundaries and side walls can have separate vertices for their UVs.
// Weld identical positions within one sheet for this connectivity test only.
function checkContinuity(position,sheet) {
  const vertices=new Map(),parent=new Map();
  function root(v) {
    if (!parent.has(v)) {
      const key=[position.getX(v),position.getY(v),position.getZ(v)].join(',');
      if (!vertices.has(key)) vertices.set(key,v);
      parent.set(v,vertices.get(key));
    }
    while(parent.get(v)!==v) {
      parent.set(v,parent.get(parent.get(v)));
      v=parent.get(v);
    }
    return v;
  }
  for(const face of [sheet.front,sheet.back]) {
    for(let k=0;k<face.length;k+=3) {
      const a=root(face[k]);
      parent.set(root(face[k+1]),a);
      parent.set(root(face[k+2]),a);
    }
  }
  const start=root(sheet.front[0]);
  for(const v of parent.keys()) assert.equal(root(v),start,'Detached fragment on sheet '+sheet.id);
}

// Compare each original binding cell in parameter space. The two triangles
// in a whole cell cover exactly one unit, including at the fan and stem.
function checkCoverage(model,sheets,segments) {
  const {page,position,piece,sheetUV}=model.attributes;
  const geometries=new Set();
  const coverage=new Float64Array(count*segments);
  for (const sheet of sheets) {
    checkContinuity(position,sheet);
    assert.ok(sheet.geometry.isBufferGeometry && !geometries.has(sheet.geometry));
    geometries.add(sheet.geometry);
    const faces=sheet.geometry.index.array;
    assert.equal(faces.length,sheet.front.length+sheet.back.length);
    const grid=new Map();
    for(const v of new Set(faces)) {
      assert.equal(piece.getX(v),sheet.id,'Independent surface has a foreign vertex');
      const u=sheetUV.getX(v), t=sheetUV.getY(v);
      assert.ok(u>=0 && u<=1 && t>=0 && t<=1,'Outside sheet '+sheet.id);
      if(sheet.kind || page.getW(v) < -1) {
        if(!grid.has(t)) grid.set(t,[]);
        grid.get(t).push(v);
      }
    }
    assert.ok(grid.has(0) && grid.has(1) && grid.size>=25,'Paper must have independent corners and interior rows');
    if (sheet.kind) continue;
    assert.ok(sheet.back.length>0,'Missing back of leaf '+sheet.id);
    const a=sheet.front;
    for (let k=0;k<a.length;k+=3) {
      const u=a[k],v=a[k+1],w=a[k+2];
      const r=page.getX(u), t=page.getY(u);
      const row=Math.floor(segments*(t+page.getY(v)+page.getY(w))/3);
      const area=segments*((page.getZ(v)-page.getZ(u))*(page.getY(w)-t)-(page.getZ(w)-page.getZ(u))*(page.getY(v)-t));
      assert.ok(area<.00001,'Folded surface flipped inside out');
      coverage[r*segments+row]-=area;
      assert.equal(piece.getX(u),sheet.id);
    }
    for(const row of grid.values()) {
      row.sort((a,b)=>sheetUV.getX(a)-sheetUV.getX(b));
      const a=row[0], b=row.at(-1);
      assert.ok(row.length>=14 && sheetUV.getX(a)<.12 && sheetUV.getX(b)===1,
        'Missing the full width of sheet '+sheet.id);
      const extent=position.getZ(a)-position.getZ(b);
      assert.ok(extent>sheet.breadth*.86 && extent>25, 'Tapered or flat paper panel '+sheet.id);
    }
  }
  let worst=0;
  for (const area of coverage) worst=Math.max(worst,Math.abs(1-area));
  console.log('Largest cell coverage error',worst);
  assert.ok(worst<.0001,'Split paper must cover every cell exactly once');
}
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
  const leaves = fitSheets(makeLeaves(table,compact),folds);
  const {model,sheets:pieces} = leaves;
  assert.equal(pieces.filter(p=>p.stack==='stem').length,27);
  assert.equal(pieces.filter(p=>p.stack==='fan').length,28);
  checkCoverage(model,pieces,leaves.segments);
  const resting = model.index.array.slice();
  const visible = model.drawRange.count;
  const assembly = makeAssembly(leaves,bookmarks[0]);
  const poses = assembly.texture.image.data;
  const first = poses.slice();
  const identity = new Matrix4();
  const seen = new Set(), moving = new Matrix4();
  const ids = model.attributes.piece.array;
  const triangles = model.index.array;
  const approaches=new Set();
  const travel=new Vector3();
  const firstSpot=new Map(),curved=new Set();
  let peak = 0;
  for (let frame=0;frame<=120;frame++) {
    assembly.advance(frame/120);
    const submitted = model.drawRange.count;
    peak = Math.max(peak,submitted/3);
    assert.ok(submitted>0 && submitted<=triangles.length && submitted%3===0);
    const distinct = new Set();
    let inFlight = 0;
    for (const [id] of pieces.entries()) {
      const offset=id*24;
      moving.fromArray(poses,offset);
      const f=poses[offset+20];
      assert.ok(Number.isFinite(f) && f>=0 && f<=1);
      assert.ok(moving.elements.every(Number.isFinite));
      if (frame===0) assert.equal(f,1,'An arrival began in mid-flight');
      if (f>0 && f<1) {
        inFlight++;
        assert.ok(Math.abs(moving.determinant()-1)<.00001);
        distinct.add(moving.elements.join(','));
        const {pivot,center,depth}=pieces[id];
        travel.set(pivot,center,depth*.52).applyMatrix4(moving);
        const x=travel.x-pivot,y=travel.y-center;
        const radius=Math.hypot(x,y);
        if (radius>300) {
          if (!firstSpot.has(id)) {
            assert.ok(y>=0,'Sheet '+id+' was launched from below at y='+y);
            approaches.add(y>Math.abs(x) ? 'top' : x<0 ? 'left' : 'right');
            firstSpot.set(id,[x/radius,y/radius]);
          }
          const [dx,dy]=firstSpot.get(id);
          if(Math.abs(dx*y-dy*x)>.16*radius) curved.add(id);
        }
      }
      if (frame===120) {
        assert.equal(f,0);
        assert.ok(moving.equals(identity),'Sheet missed its original position');
      }
    }
    assert.equal(distinct.size,inFlight,'Moving sheets must not share a pose');
    for (let k=0;k<submitted;k+=3) {
      const id=ids[triangles[k]];
      assert.equal(id,ids[triangles[k+1]],'A flying face spans multiple sheets');
      assert.equal(id,ids[triangles[k+2]]);
      if (poses[id*24+20]>0 && poses[id*24+20]<1) seen.add(id);
    }
  }
  assert.equal(seen.size,pieces.length,'Every independent sheet must fly on screen');
  assert.deepEqual(approaches,new Set(['left','right','top']));
  assert.equal(firstSpot.size,pieces.length);
  assert.ok(curved.size>pieces.length*.8,'A gust must bend the path of the paper');
  assembly.advance(0);
  assert.deepEqual(first,poses,'First pose must match on every visit');
  assembly.advance(.44);
  assembly.settle();
  assert.equal(model.drawRange.count,visible);
  assert.deepEqual(model.index.array,resting,'An interrupted arrival restores every index, including hidden backs');
  // A pulled sheet is removed from the bound batch in its entirety.
  const originalCount=new Uint32Array(pieces.length);
  for(const v of resting.subarray(0,visible)) originalCount[ids[v]]++;
  for(const s of pieces) {
    leaves.detach(s);
    const submitted=model.index.array.subarray(0,model.drawRange.count);
    assert.ok(!submitted.some(i=>ids[i]===s.id),'The original cut is still visible behind sheet '+s.id);
    assert.equal(submitted.length,visible-originalCount[s.id]);
  }
  leaves.detach();
  assert.deepEqual(model.index.array,resting);
  console.log(compact?'Phone':'Desktop','arrival',seen.size,'independent sheets, peak triangles',peak);
  assembly.texture.dispose();
  model.dispose();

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
