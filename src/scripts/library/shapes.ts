// The meshes: one book, the jointed lamp, the slip and the bed linen.
import {
  BufferAttribute, BufferGeometry, Float32BufferAttribute, LatheGeometry, PlaneGeometry, Vector2,
} from 'three';
import { ATLAS, type Cell } from './atlas';
import { colors, type Prints, type Sheet } from './paper';
import type { Volume } from './layout';

type P3 = [number, number, number];
type P2 = [number, number];
const upright: P2[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

// A shell, a rounded spine and its leaves. The front board has the second
// material, which holds the jackets.
export function volume(it: Volume, sheet: Sheet, prints: Prints) {
  const { w, h, d, book } = it;
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
  let tall = sheet.canvas.height;
  const quad = (points: P3[], n: P3 | P3[], [x, y, cw, ch]: Cell, corners = upright) => {
    const k = position.length / 3;
    points.forEach((point, i) => {
      const [a, b] = corners[i];
      position.push(...point);
      normal.push(...((Array.isArray(n[0]) ? n[i] : n) as P3));
      uv.push((x + a * cw) / ATLAS, 1 - (y + b * ch) / tall);
    });
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  };
  const X = w / 2, round = Math.min(0.075, w * 0.17), t = 0.03, bend = 1.12, steps = 10;
  const stock = sheet.stock.get(colors(book)[0])!, cell = sheet.spines.get(it)!;
  const curve = (s: number) => {
    const a = s * bend;
    return [
      (X * Math.sin(a)) / Math.sin(bend), (round * (Math.cos(a) - Math.cos(bend))) / (1 - Math.cos(bend)),
      Math.sin(a), Math.cos(a),
    ];
  };
  for (let i = 0; i < steps; i++) {
    const [x0, z0, a0, c0] = curve(-1 + (2 * i) / steps), [x1, z1, a1, c1] = curve(-1 + (2 * (i + 1)) / steps);
    const u0 = x0 / w + 0.5, u1 = x1 / w + 0.5, taper = 1 - (t * 2) / w;
    quad(
      [[x0, 0, z0], [x1, 0, z1], [x1, h, z1], [x0, h, z0]],
      [[a0, 0, c0], [a1, 0, c1], [a1, 0, c1], [a0, 0, c0]], cell, [[u0, 1], [u1, 1], [u1, 0], [u0, 0]]
    );
    for (const [Y, s] of [[h, 1], [0, -1]])
      quad([[x0, Y, z0], [x1, Y, z1], [x1 * taper, Y, -t], [x0 * taper, Y, -t]], [0, s, 0], stock);
  }
  for (const s of [-1, 1]) {
    const outside = s * X, inside = s * (X - t);
    if (s < 0) quad([[outside, 0, 0], [outside, 0, -d], [outside, h, -d], [outside, h, 0]], [s, 0, 0], stock);
    quad([[inside, 0, 0], [inside, 0, -d], [inside, h, -d], [inside, h, 0]], [-s, 0, 0], stock);
    for (const [Y, n] of [[h, 1], [0, -1]])
      quad([[outside, Y, 0], [outside, Y, -d], [inside, Y, -d], [inside, Y, 0]], [0, n, 0], stock);
  }
  const back = -d + 0.06;
  for (const [Y, n] of [[h - 0.06, 1], [0.06, -1]])
    quad([[-X + t, Y, -t], [X - t, Y, -t], [X - t, Y, back], [-X + t, Y, back]], [0, n, 0], sheet.leaves);
  quad(
    [[-X + t, 0.06, back], [X - t, 0.06, back], [X - t, h - 0.06, back], [-X + t, h - 0.06, back]],
    [0, 0, -1], sheet.leaves
  );
  const first = index.length;
  tall = prints.canvas.height;
  quad(
    [[X, 0, 0], [X, 0, -d], [X, h, -d], [X, h, 0]], [1, 0, 0], prints.fronts.get(book.slug)!,
    [[0, 1], [1, 1], [1, 0], [0, 0]]
  );
  const g = new BufferGeometry();
  g.addGroup(0, first, 0);
  g.addGroup(first, 6, 1);
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const flutter = (a: number, y: number) =>
  0.5 * Math.sin(a * 3 + y * 2.1) + 0.3 * Math.sin(a * 7 - y * 3.7) + 0.2 * Math.sin(a * 13 + y * 5.3);
// The hood of the lamp. One long strip of paper, pleated, that wavers like
// the edges of the brain.
export function hood() {
  const cols = 120, rows = 16, height = 1.12;
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  const at = (k: number, j: number): P3 => {
    const y = j / rows, a = (k / cols) * Math.PI * 2;
    const r = 0.26 + 0.6 * y ** 0.72 + (k % 2 ? 1 : -1) * (0.012 + 0.03 * y) + flutter(a, y * 1.6) * 0.02 * y;
    const b = a + flutter(a * 2, y * 2.2) * 0.01;
    return [Math.sin(b) * r, -y * height + (j === rows ? flutter(a, 3) * 0.03 : 0), Math.cos(b) * r];
  };
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const k = position.length / 3, e = i % 2, v0 = 1 - j / rows, v1 = 1 - (j + 1) / rows;
      position.push(...at(i, j), ...at(i, j + 1), ...at(i + 1, j + 1), ...at(i + 1, j));
      uv.push(e, v0, e, v1, 1 - e, v1, 1 - e, v0);
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
// Rounds of card, stacked on a rod.
export function discs(radius: number, height: number, n: number, bell = 0) {
  const points = [new Vector2(0, 0)];
  for (let i = 0; i < n; i++) {
    const r = radius * (1 - bell * (i / n) ** 1.7), low = (i / n) * height, high = ((i + 0.7) / n) * height;
    points.push(
      new Vector2(r, low), new Vector2(r, high), new Vector2(r - 0.04, high),
      new Vector2(r - 0.04, ((i + 1) / n) * height)
    );
  }
  points.push(new Vector2(0, height));
  return new LatheGeometry(points, 56);
}
// The orange slip from the brain, in the page he stopped at. It leaves the
// book edge on, then turns to face the room.
export function slip(width: number, length: number, seed: number) {
  const g = new PlaneGeometry(1, 1, 40, 4), p = g.attributes.position, tone: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) + 0.5, edge = p.getY(i) * 2, open = Math.min(1, t / 0.16);
    const cap = t > 0.84 ? Math.sqrt(Math.max(0, 1 - ((t - 0.84) / 0.16) ** 2)) : 1;
    const half = (width / 2) * (0.12 + 0.88 * cap);
    p.setXYZ(
      i, t * length,
      0.03 * Math.sin(t * 6.5 + seed) * t + edge * half + 0.008 * Math.sin(t * 13 + seed + edge) * open,
      0.03 * t * t
    );
    const v = (0.42 + 0.58 * open) * (0.93 + 0.07 * edge) * (0.94 + 0.06 * Math.cos(t * 7 + seed));
    tone.push(v, v, v);
  }
  g.setAttribute('color', new Float32BufferAttribute(tone, 3));
  return g;
}
// A small header, then positions in 16 bits, normals in 8 and the triangles.
export async function bed(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Bed linen ' + response.status);
  const data = await response.arrayBuffer(), size = new DataView(data).getUint32(0, true);
  const { v, t, lo, hi } = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, size)));
  let at = 4 + size;
  const points = new Uint16Array(data, at, v * 4), normals = new Int8Array(data, (at += v * 8), v * 4);
  const triangles = new Uint16Array(data, (at += v * 4), t * 3);
  const position = new Float32Array(v * 3), normal = new Float32Array(v * 3);
  for (let i = 0; i < v; i++)
    for (let k = 0; k < 3; k++) {
      position[i * 3 + k] = lo[k] + (points[i * 4 + k] / 65535) * (hi[k] - lo[k]);
      normal[i * 3 + k] = normals[i * 4 + k] / 127;
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setIndex(new BufferAttribute(triangles, 1));
  return g;
}
