// What stands on the wall between the cases, for the cat to use.
import * as THREE from 'three';
import { BOX } from './layout';
import { dice, sheet } from './paper';
import { RIM, type Perch } from './pose';

type Solid = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x?: number, y?: number, z?: number) => THREE.Mesh;
export interface Tools {
  solid: Solid;
  ivory: THREE.Material;
  card: THREE.Material;
  halo: THREE.Texture;
}
export interface Piece {
  kind: 'window' | 'box' | 'steps';
  group: THREE.Group;
  perches: Perch[]; // On the group's own coordinates.
  moth?: { group: THREE.Group; wings: THREE.Mesh[]; home: number };
  box?: THREE.Group;
  yarn?: THREE.Group;
  images: THREE.Texture[]; // Its own. The rest belong to the stage.
}
const box = (tools: Tools, w: number, h: number, d: number, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) =>
  tools.solid(new THREE.BoxGeometry(w, h, d), material, parent, x, y, z);
const picture = (canvas: HTMLCanvasElement) => {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
};

/* A window with the moon in it, folded from paper like the lamp. */
function sky(w: number, h: number) {
  const [canvas, g] = sheet(512, Math.round((512 * h) / w)), random = dice(11), tall = canvas.height;
  const down = g.createLinearGradient(0, 0, 0, tall);
  down.addColorStop(0, '#07080b');
  down.addColorStop(0.55, '#12141a');
  down.addColorStop(1, '#262730');
  g.fillStyle = down;
  g.fillRect(0, 0, 512, tall);
  for (let i = 0; i < 120; i++) {
    const size = 0.5 + random() ** 4 * 1.9;
    g.fillStyle = `rgba(236,230,214,${0.25 + random() * 0.6})`;
    g.beginPath();
    g.arc(random() * 512, random() * tall, size, 0, 7);
    g.fill();
  }
  return picture(canvas);
}
function moonface() {
  const [canvas, g] = sheet(512, 512), folds = 44;
  g.translate(256, 256);
  g.beginPath();
  g.arc(0, 0, 254, 0, 7);
  g.clip();
  g.fillStyle = '#f3ead6';
  g.fillRect(-256, -256, 512, 512);
  // A pleated rosette. Each fold has a lit side and a side in shade.
  for (let i = 0; i < folds; i++) {
    const a = (i / folds) * Math.PI * 2, b = ((i + 0.5) / folds) * Math.PI * 2, c = ((i + 1) / folds) * Math.PI * 2;
    for (const [from, to, tone] of [[a, b, '#fff8e8'], [b, c, '#b9ad95']] as const) {
      const shade = g.createRadialGradient(0, 0, 20, 0, 0, 256);
      shade.addColorStop(0, tone + '10');
      shade.addColorStop(1, tone + 'c8');
      g.fillStyle = shade;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, 256, from, to);
      g.fill();
    }
  }
  const round = g.createRadialGradient(-60, -70, 30, 0, 0, 270);
  round.addColorStop(0, '#fff6');
  round.addColorStop(1, '#4a42342e');
  g.fillStyle = round;
  g.fillRect(-256, -256, 512, 512);
  return picture(canvas);
}
// Later in the night the moon has crossed to the other pane.
function windowPiece(tools: Tools, sill: number, h: number, late: boolean): Piece {
  const group = new THREE.Group(), w = 4.3, bar = sill + h * 0.515, middle = sill + h / 2, back = -0.95;
  const images = [sky(w, h), moonface()];
  const pane = new THREE.MeshBasicMaterial({ map: images[0] }), face = new THREE.MeshBasicMaterial({ map: images[1], transparent: true });
  const air = new THREE.SpriteMaterial({ map: tools.halo, color: '#cfc6b2', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.62 });
  const night = new THREE.Mesh(new THREE.PlaneGeometry(w, h), pane), moon = new THREE.Mesh(new THREE.CircleGeometry(h * 0.153, 48), face);
  night.position.set(0, middle, back);
  moon.position.set(late ? -1.02 : 0.98, bar + (h * 0.485) / 2 - (late ? 0.12 : 0), back + 0.02);
  const halo = new THREE.Sprite(air);
  halo.scale.setScalar(5.4);
  halo.position.copy(moon.position).setZ(back + 0.01);
  group.add(night, halo, moon);
  const { ivory } = tools;
  for (const s of [-1, 1]) {
    box(tools, 0.2, h + 0.36, 0.5, ivory, group, s * (w / 2 + 0.1), middle, back + 0.2);
    box(tools, w + 0.4, 0.2, 0.5, ivory, group, 0, middle + s * (h / 2 + 0.08), back + 0.2);
  }
  box(tools, 0.09, h, 0.12, ivory, group, 0, middle, back + 0.1);
  box(tools, w, 0.09, 0.12, ivory, group, 0, bar, back + 0.1);
  box(tools, w + 1, 0.17, 1.9, ivory, group, 0, sill - 0.085, -0.1);
  // A paper moth, folded once.
  const moth = new THREE.Group(), wing = new THREE.Shape();
  wing.moveTo(0, -0.1);
  wing.bezierCurveTo(0.04, 0.05, 0.12, 0.17, 0.24, 0.17);
  wing.bezierCurveTo(0.26, 0.06, 0.2, -0.01, 0.13, -0.03);
  wing.bezierCurveTo(0.2, -0.07, 0.16, -0.17, 0.1, -0.17);
  wing.bezierCurveTo(0.05, -0.17, 0.02, -0.14, 0, -0.1);
  const paper = new THREE.MeshStandardMaterial({ color: '#efe5d0', side: THREE.DoubleSide, roughness: 0.95, emissive: '#efe5d0', emissiveIntensity: 0.16 });
  const wings = [1, -1].map((s) => {
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(wing, 8), paper);
    mesh.scale.x = s;
    mesh.castShadow = true;
    moth.add(mesh);
    return mesh;
  });
  moth.position.set(0, bar + 0.22, back + 0.34);
  group.add(moth);
  return {
    kind: 'window', group, images, moth: { group: moth, wings, home: bar + 0.22 },
    perches: [{ x: -0.1, y: sill, z: 0.05, turns: true }],
  };
}

function bench(tools: Tools, parent: THREE.Object3D, top: number, wide: number) {
  box(tools, wide, 0.13, 2.4, tools.ivory, parent, 0, top - 0.065, 0);
  box(tools, wide - 0.4, 0.3, 2, tools.card, parent, 0, top - 0.28, -0.05);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      tools.solid(new THREE.CylinderGeometry(0.115, 0.065, 5, 14), tools.ivory, parent, x * (wide / 2 - 0.34), top - 2.6, z * 0.86);
}
/* A cardboard box. Nothing else is needed. */
function boxPiece(tools: Tools, top: number): Piece {
  const group = new THREE.Group(), carton = new THREE.Group(), w = 3.6, d = 1.9;
  bench(tools, group, top, 4.8);
  carton.position.y = top;
  group.add(carton);
  const board = new THREE.MeshStandardMaterial({ color: '#a88d6c', map: (tools.card as THREE.MeshStandardMaterial).map, roughness: 0.95, side: THREE.DoubleSide, dithering: true });
  const inside = new THREE.MeshStandardMaterial({ color: '#4f4232', roughness: 1, side: THREE.DoubleSide, dithering: true });
  for (const s of [-1, 1]) {
    box(tools, w, RIM, 0.05, s > 0 ? board : inside, carton, 0, RIM / 2, (s * d) / 2);
    box(tools, 0.05, RIM, d, board, carton, (s * w) / 2, RIM / 2, 0);
  }
  // Four flaps, folded out by different amounts.
  const flap = (wide: number, long: number, fold: number, x: number, z: number, turn: number) => {
    const hinge = new THREE.Group();
    hinge.position.set(x, RIM, z);
    hinge.rotation.y = turn;
    carton.add(hinge);
    const lid = tools.solid(new THREE.BoxGeometry(wide, long, 0.035), board, hinge, 0, Math.cos(fold) * long / 2, Math.sin(fold) * long / 2);
    lid.rotation.x = fold;
  };
  flap(w - 0.06, 0.72, 2.45, 0, d / 2, 0);
  flap(w - 0.06, 0.72, 0.7, 0, -d / 2, Math.PI);
  flap(d - 0.06, 0.78, 1.95, w / 2, 0, Math.PI / 2);
  flap(d - 0.06, 0.78, 1.7, -w / 2, 0, -Math.PI / 2);

  // A ball of yarn on its own thread. It hangs from a point above the view.
  const yarn = new THREE.Group(), long = 7.4, map = strands('#d8430a');
  yarn.position.set(1.28, top + 3.0 + long, 0.1);
  group.add(yarn);
  const wool = new THREE.MeshStandardMaterial({ map, roughness: 1, dithering: true });
  tools.solid(new THREE.CylinderGeometry(0.014, 0.014, long, 5), wool, yarn, 0, -long / 2, 0);
  const ball = tools.solid(new THREE.SphereGeometry(0.4, 28, 20), wool, yarn, 0, -long, 0);
  ball.rotation.set(0.5, 0.3, 0.7);
  return {
    kind: 'box', group, images: [map], box: carton, yarn,
    perches: [{ x: -0.42, y: top, z: 0 }],
  };
}
// Wool wound over itself in a few directions.
function strands(color: string) {
  const [canvas, g] = sheet(512, 256), random = dice(23);
  g.fillStyle = '#7d2606';
  g.fillRect(0, 0, 512, 256);
  for (let patch = 0; patch < 26; patch++) {
    g.save();
    g.translate(random() * 512, random() * 256);
    g.rotate((random() - 0.5) * 2.4);
    for (let i = -7; i <= 7; i++)
      for (const [dy, tone, width] of [[1.6, '#6b1f04', 5], [0, color, 4.2], [-1.1, '#ff7a3c', 1]] as const) {
        g.strokeStyle = tone;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(-110, i * 6 + dy + 9);
        g.quadraticCurveTo(0, i * 6 + dy - 9, 110, i * 6 + dy + 9);
        g.stroke();
      }
    g.restore();
  }
  return picture(canvas);
}

/* Three boards on the wall, for going up and down. */
function stepsPiece(tools: Tools, low: number, rise: number): Piece {
  const group = new THREE.Group();
  const perches = [-1.25, 1.2, -1.05].map((x, i): Perch => {
    const y = low + i * rise;
    box(tools, 3.3, 0.15, 1.5, tools.ivory, group, x, y - 0.075, -0.2);
    for (const s of [-1, 1]) box(tools, 0.12, 0.42, 0.7, tools.card, group, x + s * 1.1, y - 0.36, -0.5);
    // At the front edge, so the board above never cuts through him.
    return { x, y, z: 0.57, turns: true };
  });
  return { kind: 'steps', group, images: [], perches };
}

/** Pierre’s own box, of black card with a round hole. It stands on a shelf. */
export function nook({ solid, ivory, card }: Tools) {
  const group = new THREE.Group(), half = BOX / 2, hole = BOX * 0.345, deep = 1.4;
  const black = new THREE.MeshStandardMaterial({ color: '#2b2927', map: (ivory as THREE.MeshStandardMaterial).map, roughness: 0.9, dithering: true });
  const front = new THREE.Shape([[-half, 0], [half, 0], [half, BOX], [-half, BOX]].map(([x, y]) => new THREE.Vector2(x, y)));
  front.holes.push(new THREE.Path().absarc(0, half, hole, 0, Math.PI * 2, true));
  const plate = new THREE.ExtrudeGeometry(front, { depth: 0.07, bevelEnabled: false, curveSegments: 48 });
  // The texture counts in units of the shape, so one sheet covers the front.
  solid(plate, black, group, 0, 0, -0.07);
  for (const s of [-1, 1]) solid(new THREE.BoxGeometry(0.05, BOX, deep), black, group, s * (half - 0.025), half, -0.07 - deep / 2);
  for (const y of [0.025, BOX - 0.025]) solid(new THREE.BoxGeometry(BOX - 0.1, 0.05, deep), black, group, 0, y, -0.07 - deep / 2);
  solid(new THREE.PlaneGeometry(BOX, BOX), black, group, 0, half, -deep);
  // The card is pale where it was cut.
  solid(new THREE.TorusGeometry(hole, 0.011, 8, 96), card, group, 0, half, 0);
  return group;
}

/** The piece to the left of a case, counting from the second one. */
export function furnish(tools: Tools, n: number, high: number): Piece {
  const three = high === 3;
  return [
    () => windowPiece(tools, three ? -6.7 : -5.5, three ? 4.7 : 3.9, n > 2),
    () => boxPiece(tools, three ? -7.3 : -5.55),
    () => stepsPiece(tools, three ? -7.4 : -5.7, three ? 2.25 : 1.75),
  ][n % 3]();
}
