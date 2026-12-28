import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { across, bookmarks, count, height, makeLeaves, midline, width } from '../src/scripts/sculpture/geometry.ts';
import { stations, resting, turns } from '../src/scripts/sculpture/insert.ts';
import { makeAssembly } from '../src/scripts/sculpture/assembly.ts';
import { makePoses } from '../src/scripts/sculpture/pieces.ts';
import { paperUniforms, takeSheet } from '../src/scripts/sculpture/paper-spring.ts';
import { unpackRelief } from '../src/scripts/sculpture/relief.ts';
import { cutLeaves } from '../src/scripts/sculpture/sections.ts';
import { packRelief } from '../scripts/relief.mjs';
import { outlines } from '../scripts/loose-pages.mjs';

const table = await unpackRelief(await readFile(new URL('../assets/sculpture/relief.bin', import.meta.url)));
assert.deepEqual(new Uint8Array(await unpackRelief(await packRelief(table))), new Uint8Array(table), 'The outlines change when they are packed');
for (const [name, compact] of [['relief', false], ['relief-small', true]]) {
  const sent = await unpackRelief(await readFile(new URL('../public/art/' + name + '.bin', import.meta.url)));
  assert.deepEqual(cutLeaves(sent, compact), cutLeaves(table.slice(0), compact), name + '.bin draws different paper. Run scripts/relief.mjs');
}
const written = await readFile(new URL('../src/styles/outlines.css', import.meta.url), 'utf8');
assert.equal(written.replaceAll('\r', ''), await outlines(), 'The loose sheets no longer match the brain. Run scripts/loose-pages.mjs');
const profiles = new Int16Array(table);
const rows = profiles[1];
assert.throws(() => makeLeaves(table.slice(0, 100), false), /Invalid paper/);

// Seven numbers for each point of the crown, the base and the far side
// follow the near cuts and the inserts.
const points = 2 * across.length + rows + 1;
const outline = 4 + 8 * (rows + 1) * (count + 27 + 28 + bookmarks.length);

// The sculpture has to read as a brain from every side. Check the solid
// itself: two full hemispheres, a cleft, folds on all four faces and a
// cerebellum that reaches both ways.
function checkForm({ sheets, model }) {
  const { position } = model.attributes;
  const cortex = sheets.filter((s) => !s.kind && s.stack === 'main');
  const row = (s, j) => Array.from({ length: s.ribs + 1 }, (_, k) => s.base + j * (s.ribs + 1) + k);
  const side = (s, k) => Array.from({ length: s.segments + 1 }, (_, j) => s.base + j * (s.ribs + 1) + k);
  const get = (axis, list) => list.map((n) => position['get' + axis](n));
  const lengthwise = cortex.flatMap((s) => get('X', side(s, 0)));
  const length = Math.max(...lengthwise) - Math.min(...lengthwise);
  const near = Math.max(...cortex.flatMap((s) => get('Z', side(s, 0)))) - midline;
  const far = midline - Math.min(...cortex.flatMap((s) => get('Z', side(s, s.ribs))));
  assert.ok(Math.abs(near - far) < 30, 'One hemisphere is larger than the other');
  assert.ok((near + far) / length > 0.66 && (near + far) / length < 0.8, 'Wrong width for a brain');
  let cleft = 0;
  for (const s of cortex) {
    const crown = get('Y', row(s, 0));
    const middle = crown[s.ribs / 2];
    if (Math.max(...crown) - middle > 70) cleft++;
  }
  assert.ok(cleft > count * 0.85, 'The hemispheres have merged at ' + cleft);
  // Count the turns of each cut. A smooth shell would have next to none.
  const turns = (values) => {
    let n = 0, way = 0, last = values[0];
    for (const v of values) {
      if (Math.abs(v - last) < 5) continue;
      const next = Math.sign(v - last);
      if (way && next !== way) n++;
      way = next;
      last = v;
    }
    return n;
  };
  const folds = { near: 0, far: 0 };
  for (const s of cortex.slice(20, 110)) {
    folds.near += turns(get('Z', side(s, 0)));
    folds.far += turns(get('Z', side(s, s.ribs)));
  }
  assert.ok(folds.near > 270 && folds.far > 270, 'Flat side ' + JSON.stringify(folds));
  const fan = sheets.filter((s) => s.stack === 'fan').flatMap((s) => [...get('Z', side(s, 0)), ...get('Z', side(s, s.ribs))]);
  assert.ok(Math.max(...fan) - midline > 200 && midline - Math.min(...fan) > 200);
  console.log('Whole brain', Math.round(length), 'long', Math.round(near + far), 'wide, cleft on', cleft, 'sheets, folds', folds);
}

// Verify the actual 3D surfaces. Each regular lattice reaches all four
// corners in paper space and extends behind its own visible fore-edge.
// No triangle can bridge adjacent sheets. No colour plate is necessary.
function checkSheets(leaves, basis) {
  const { model, sheets } = leaves;
  const { sheetUV, cutUV, page, piece, position, hull } = model.attributes;
  assert.equal(sheets.length, count + 27 + 28 + bookmarks.length);
  assert.equal(sheets.filter((p) => p.stack === 'stem').length, 27);
  assert.equal(sheets.filter((p) => p.stack === 'fan').length, 28);
  assert.equal(sheets.filter((p) => p.kind === 1).length, 3);
  assert.equal(new Set(sheets.map((p) => p.geometry)).size, sheets.length);
  assert.equal(new Set(sheets.map((p) => p.matrix)).size, sheets.length);
  const owners = new Set();
  for (const s of sheets) {
    const { base, ribs, segments, geometry, id } = s;
    assert.ok(geometry.isBufferGeometry && geometry.attributes.position === position);
    assert.ok(ribs >= 12 && segments >= 32);
    const stride = ribs + 1;
    for (const surface of [geometry.index.array, s.folded, s.airborne]) {
      for (const v of surface) assert.equal(piece.getX(v), id, 'Bridged sheet ' + id);
      assert.ok(surface.includes(base) && surface.includes(base + ribs + segments * stride));
    }
    for (let j = 0; j <= segments; j++) {
      const edge = base + stride * j;
      assert.equal(sheetUV.getX(edge), 0);
      assert.equal(sheetUV.getX(edge + ribs), 1);
      assert.equal(sheetUV.getY(edge), j / segments);
      const breadth = position.getZ(edge) - position.getZ(edge + ribs);
      if (!s.kind) {
        // The near and far cuts are the edges Blender saves, unchanged.
        const start = 4 + 8 * (id * (rows + 1) + j * rows / segments);
        const far = outline + 7 * (id * points + 2 * across.length + j * rows / segments);
        for (const [n, at] of [[edge, start], [edge + ribs, far]]) {
          const measured = [width / 2 + basis.getX(n), height / 2 - basis.getY(n), position.getZ(n)];
          for (const [axis, value] of measured.entries())
            assert.equal(Math.round(value * 16), profiles[at + axis],
              'Studio edge moved on sheet ' + id + ' at row ' + j);
        }
        assert.equal(Math.round(breadth * 16), profiles[start + 3]);
        assert.ok(position.getZ(edge) > midline && position.getZ(edge + ribs) < midline,
          'Every section must reach both hemispheres');
      }
      assert.ok(breadth >= 7.99, 'Missing return face ' + id);
      if (j === segments / 2) assert.ok(breadth > 52, 'Flat page ' + id);
      // On an insert this number is a row of the neighbouring page.
      if (!s.kind) assert.ok(hull.getW(edge) > 0);
      const side = s.kind ? -turns[bookmarks.indexOf(s.page)] : 1;
      assert.ok(side * (cutUV.getX(edge + ribs) - cutUV.getX(edge)) > 0.7);
      assert.ok(cutUV.getY(edge) >= 0 && cutUV.getY(edge) <= 1);
      for (let k = 1; k <= ribs; k++) {
        const v = edge + k;
        assert.ok(position.getZ(v) < position.getZ(v - 1), 'Inverted rib ' + id);
        assert.ok(sheetUV.getX(v) > sheetUV.getX(v - 1));
        assert.ok(side * (cutUV.getX(v) - cutUV.getX(v - 1)) > 0);
      }
    }
    // Every cell is covered by two triangles in the same winding.
    const indices = geometry.index.array;
    assert.equal(indices.length, 6 * segments * ribs);
    for (let i = 0; i < indices.length; i += 6) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      assert.equal(b, a + stride);
      assert.equal(c, b + 1);
      assert.equal(indices[i + 3], c);
      assert.equal(indices[i + 4], a + 1);
      assert.equal(indices[i + 5], a);
    }
    owners.add(s.id);
    assert.equal(page.getW(base), s.kind || (s.stack === 'fan' ? -2 : s.stack === 'stem' ? -1 : 0));
  }
  assert.equal(owners.size, sheets.length);

  // Every intermediate bend lives on the same grid. The fore-edge
  // must emerge in depth and turn across the slot. Its rear stays put
  // and only gives a little with the two pages that hold it.
  const { data, width: cols, height: totalRows } = leaves.inserts.image;
  assert.ok(data.every(Number.isFinite));
  for (const s of sheets.filter(s => s.kind)) {
    const { base, ribs, segments } = s;
    const rows = segments + 1;
    const step = 4 * (ribs + 2);
    const start = bookmarks.indexOf(s.page) * 4 * cols * rows;
    assert.equal(totalRows, rows * bookmarks.length);
    assert.equal(cols, stations * (ribs + 2));
    for (let j = 0; j < rows; j++) {
      const index = base + j * (ribs + 1) + ribs;
      const spine = 4 * (j * cols + ribs) + start;
      for (let phase = 0; phase < stations; phase++) {
        const key = spine + phase * step;
        if (j === segments / 2) assert.ok(data[key + 3] < 0.4);
        for (let d = 0; d < 3; d++)
          assert.equal(data[key + d], position.array[3 * index + d], 'The back slipped');
      }
    }
    const row = start + 4 * cols * (segments / 4);
    const raised = row + step * (stations - 1);
    for (let phase = resting; phase < stations - 1; phase++) {
      const front = row + step * phase;
      assert.ok(turns[bookmarks.indexOf(s.page)] * (data[front + step] - data[front]) > 12, 'The free edge must come out progressively');
    }
    const border = raised + 4 * (ribs + 1);
    assert.ok(data[raised+2] > data[row+2] + 80, 'Preview never lifted from the binding');
    assert.ok(data[border+1]-data[border] > 150, 'The face did not open');
    assert.ok(data[raised+2]-data[raised+4*ribs+2] > 340, 'The page lost its depth');
  }
}

// Pull each face from an off-centre pin. The free end must keep bending
// with a stationary finger, then settle at all three refresh rates.
function checkPulls(book) {
  const { model, sheets } = book;
  const rest = model.index.array.slice(0, model.drawRange.count);
  const data = paperUniforms();
  for (const sheet of sheets) {
    const { id, folded } = sheet;
    book.detach(sheet);
    assert.equal(model.drawRange.count, rest.length - folded.length);
    const others = model.index.array.subarray(0, model.drawRange.count);
    assert.ok(!others.includes(sheet.base), 'Dragged sheet was drawn twice');
    const pin = { x: sheet.pivot, y: sheet.center, u: 0.037, v: 0.38, sheet };
    const motion = [];
    for (const rate of [30, 60, 120]) {
      const held = takeSheet(pin, data);
      held.move(319, -135);
      held.step(1 / rate);
      const near = data.uBend.value.toArray();
      for (let k = 1; k < rate / 10; k++) held.step(1 / rate);
      const rise = data.uPull.value;
      assert.equal(rise.w, id);
      assert.equal(rise.x, 319);
      assert.equal(rise.y, -135);
      assert.ok(rise.z > 0.4 && rise.z < 0.76);
      assert.notDeepEqual(data.uBend.value.toArray(), near);
      motion.push(rise.z);
      let result;
      for (let k = 0; k < 2 * rate; k++) result = held.step(1 / rate);
      assert.equal(result.moving, false);
      assert.ok(data.uPull.value.z > 0.99);
      assert.ok(data.uBend.value.toArray().every(Number.isFinite));
      held.release();
      held.step(0.065);
      const returning = data.uPull.value.x;
      assert.ok(returning > 0 && returning < 319);
      held.resume();
      held.move(returning + 54, -73);
      assert.ok(held.held);
      held.step(0.005);
      assert.equal(data.uPull.value.x, returning + 54);
      held.release();
      for (let k = 0; k < rate; k++) result = held.step(1 / rate);
      assert.equal(result.resting, true);
      assert.ok(data.uPull.value.z < 0.002);
    }
    assert.ok(Math.max(...motion) - Math.min(...motion) < 0.025);
  }
  book.detach();
  assert.deepEqual(model.index.array.subarray(0, model.drawRange.count), rest);
}
for (const compact of [false, true]) {
  const leaves = makeLeaves(table, compact);
  const source = makeLeaves(table, compact, undefined, false);
  checkSheets(leaves, source.model.attributes.position);
  source.dispose();
  checkForm(leaves);
  checkPulls(leaves);
  const { model, sheets: pieces } = leaves;
  const reference = model.attributes.position.array;
  const resting = model.index.array.slice();
  const visible = model.drawRange.count;
  const assembly = makeAssembly(leaves, bookmarks[0]);
  const poses = assembly.texture.image.data;
  const first = poses.slice();
  const identity = new Matrix4();
  const seen = new Set(),
    moving = new Matrix4();
  const ids = model.attributes.piece.array;
  const triangles = model.index.array;
  const approaches = new Set();
  const travel = new Vector3();
  const firstSpot = new Map(),
    curved = new Set();
  let peak = 0;
  for (let frame = 0; frame <= 120; frame++) {
    assembly.advance(frame / 120);
    const submitted = model.drawRange.count;
    peak = Math.max(peak, submitted / 3);
    assert.ok(submitted > 0 && submitted <= triangles.length && submitted % 3 === 0);
    const distinct = new Set();
    let inFlight = 0;
    for (const [id] of pieces.entries()) {
      const offset = id * 24;
      moving.fromArray(poses, offset);
      const f = poses[offset + 20];
      assert.ok(Number.isFinite(f) && f >= 0 && f <= 1);
      assert.ok(moving.elements.every(Number.isFinite));
      if (frame === 0) assert.equal(f, 1, 'An arrival began in mid-flight');
      if (f > 0 && f < 1) {
        inFlight++;
        assert.ok(Math.abs(moving.determinant() - 1) < 0.00001);
        distinct.add(moving.elements.join(','));
        const { pivot, center, depth } = pieces[id];
        travel.set(pivot, center, depth * 0.52).applyMatrix4(moving);
        const x = travel.x - pivot,
          y = travel.y - center;
        const radius = Math.hypot(x, y);
        if (radius > 300) {
          if (!firstSpot.has(id)) {
            assert.ok(y >= 0, 'Sheet ' + id + ' was launched from below at y=' + y);
            approaches.add(y > Math.abs(x) ? 'top' : x < 0 ? 'left' : 'right');
            firstSpot.set(id, [x / radius, y / radius]);
          }
          const [dx, dy] = firstSpot.get(id);
          if (Math.abs(dx * y - dy * x) > 0.16 * radius) curved.add(id);
        }
      }
      if (frame === 120) {
        assert.equal(f, 0);
        assert.ok(moving.equals(identity), 'Sheet missed its original position');
      }
    }
    assert.equal(distinct.size, inFlight, 'Moving sheets must not share a pose');
    if (frame === 120)
      assert.equal(new Set(Array.from(triangles.subarray(0, submitted), (v) => ids[v])).size, pieces.length, 'A landed sheet vanished until the arrival ended');
    for (let k = 0; k < submitted; k += 3) {
      const id = ids[triangles[k]];
      assert.equal(id, ids[triangles[k + 1]], 'A flying face spans multiple sheets');
      assert.equal(id, ids[triangles[k + 2]]);
      if (poses[id * 24 + 20] > 0 && poses[id * 24 + 20] < 1) seen.add(id);
    }
  }
  assert.equal(seen.size, pieces.length, 'Every independent sheet must fly on screen');
  assert.deepEqual(approaches, new Set(['left', 'right', 'top']));
  assert.equal(firstSpot.size, pieces.length);
  assert.ok(curved.size > pieces.length * 0.8, 'A gust must bend the path of the paper');
  assembly.advance(0);
  assert.deepEqual(first, poses, 'First pose must match on every visit');
  assembly.advance(0.44);
  assembly.settle();
  assert.equal(model.drawRange.count, visible);
  assert.deepEqual(
    model.index.array,
    resting,
    'An interrupted arrival restores every index, including hidden backs'
  );
  // A pulled sheet is removed from the bound batch in its entirety.
  const originalCount = new Uint32Array(pieces.length);
  for (const v of resting.subarray(0, visible)) originalCount[ids[v]]++;
  for (const s of pieces) {
    leaves.detach(s);
    const submitted = model.index.array.subarray(0, model.drawRange.count);
    assert.ok(
      !submitted.some((i) => ids[i] === s.id),
      'The original cut is still visible behind sheet ' + s.id
    );
    assert.equal(submitted.length, visible - originalCount[s.id]);
  }
  leaves.detach();
  assert.deepEqual(model.index.array, resting);
  console.log(
    compact ? 'Phone' : 'Desktop',
    'arrival',
    seen.size,
    'independent sheets, peak triangles',
    peak
  );
  assembly.texture.dispose();
  leaves.dispose();

  for (const cut of bookmarks) {
    const book = makeLeaves(table, compact, cut);
    const { model, sheets: pieces, frontCount } = book;
    const { piece, position } = model.attributes;
    const indices = model.index.array;
    assert.deepEqual(position.array, reference, 'Every gathered fore-edge matches the homepage in 3D');
    assert.equal(pieces.length, count + 27 + 28 + bookmarks.length);
    const depths = pieces.map(() => [Infinity, -Infinity]);
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k],
        b = indices[k + 1],
        c = indices[k + 2];
      const id = piece.getX(a);
      assert.equal(id, piece.getX(b), 'A triangle bridges two sheets');
      assert.equal(id, piece.getX(c), 'A triangle bridges two sheets');
      const [lo, hi] = depths[id];
      const z = position.getZ(a);
      depths[id][0] = Math.min(lo, z);
      depths[id][1] = Math.max(hi, z);
      if (k < frontCount) {
        assert.equal(pieces[id].page, cut);
        assert.equal(pieces[id].kind, 1);
      }
    }
    assert.ok(
      depths.every(([lo, hi]) => hi - lo > 20),
      'All paper parts have depth'
    );
    const poses = makePoses(pieces, cut);
    const matrices = poses.texture.image.data;
    const start = matrices.slice();
    poses.advance(0.5);
    const distinct = new Set();
    for (const [i] of pieces.entries()) {
      const m = new Matrix4().fromArray(matrices, i * 16);
      assert.ok(Math.abs(m.determinant() - 1) < 0.00001, 'Sheet rotation preserves volume');
      distinct.add(m.toArray().join(','));
    }
    assert.equal(distinct.size, pieces.length, 'Each sheet can move independently');
    poses.advance(0);
    assert.deepEqual(matrices, start);
    console.log(
      compact ? 'Phone' : 'Desktop',
      'cut',
      cut,
      'independent parts',
      distinct.size,
      'triangles',
      indices.length / 3,
      'submitted',
      model.drawRange.count / 3
    );
    poses.texture.dispose();
    book.dispose();
  }
}
