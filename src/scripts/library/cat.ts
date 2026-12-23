// One white cat, from the eight frames of the attention film. A frame holds a
// pose. Bending its grid keeps the tail, the head and an ear alive between
// frames.
import * as THREE from 'three';
import { clamp } from './layout';
import { sheet } from './paper';
import { frames, smooth, type CatPose, type Frame, type Point } from './pose';

export function createCat(film: CanvasImageSource, glint: THREE.Texture) {
  // Cut each frame out of its black background.
  const [canvas, ink] = sheet(1600, 800, true);
  ink.drawImage(film, 0, 0);
  const cut = ink.getImageData(0, 0, 1600, 800);
  for (let i = 0; i < 1600 * 800; i++) {
    const x = i % 400, y = Math.floor(i / 1600) % 400;
    const border = x < 5 || x > 394 || y < 5;
    cut.data[i * 4 + 3] = border ? 0 : clamp((cut.data[i * 4] - 16) / 46, 0, 1) * 255;
  }
  ink.putImageData(cut, 0, 0);
  const strip = new THREE.CanvasTexture(canvas);
  strip.colorSpace = THREE.SRGBColorSpace;
  strip.anisotropy = 8;
  strip.repeat.set(0.25, 0.5);
  const fur = new THREE.MeshStandardMaterial({ map: strip, transparent: true, alphaTest: 0.35, roughness: 1, dithering: true });
  // One unit to the frame. Its feet are on y = 0.
  const cells = 44, grid = new THREE.PlaneGeometry(1, 1, cells, cells), points = grid.attributes.position;
  const mesh = new THREE.Mesh(grid, fur);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const gleam = new THREE.SpriteMaterial({ map: glint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 });
  const eye = new THREE.Sprite(gleam), group = new THREE.Group();
  eye.scale.setScalar(0.038);
  group.add(mesh, eye);
  let shaped = '';

  const spin = (p: Point, [cx, cy]: Point, a: number, k = 1) => {
    const x = p[0] - cx, y = p[1] - cy, c = Math.cos(a), s = Math.sin(a);
    p[0] += (cx + x * c + y * s - p[0]) * k;
    p[1] += (cy - x * s + y * c - p[1]) * k;
  };
  function bend(p: Point, { eye: [ex, ey], base, tip }: Frame, pose: CatPose) {
    const [x, y] = p, long = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
    const ax = (tip[0] - base[0]) / long, ay = (tip[1] - base[1]) / long;
    const along = (x - base[0]) * ax + (y - base[1]) * ay, off = Math.abs((x - base[0]) * -ay + (y - base[1]) * ax);
    const t = clamp(along / long, 0, 1.15), hold = smooth(0, 0.3, t) * (1 - smooth(52, 78, off));
    if (hold && (pose.tail || pose.curl || pose.tuck)) {
      const pull = 1 - pose.tuck * 0.86 * hold;
      p[0] = base[0] + (x - base[0]) * pull;
      p[1] = base[1] + (y - base[1]) * pull;
      // The root swings a little. The tip follows late and swings more.
      spin(p, base, -(pose.tail * t + pose.curl * t * t * t), hold);
    }
    const near = 1 - smooth(40, 74, Math.hypot(x - ex + 14, y - ey - 4));
    if (near && pose.nod) spin(p, [ex - 38, ey + 16], pose.nod, near);
    if (pose.ear) spin(p, [ex - 16, ey - 11], pose.ear, 1 - smooth(9, 19, Math.hypot(x - ex + 12, y - ey + 25)));
    if (pose.sway) p[0] += pose.sway * 9 * (1 - smooth(30, 95, Math.hypot(x - base[0] - 45, y - base[1] - 8)));
    return p;
  }
  function show(pose: CatPose, size: number, tint: THREE.Color, glow: number) {
    const f = frames[pose.frame];
    const key = [pose.frame, pose.tail, pose.curl, pose.nod, pose.ear, pose.sway, pose.tuck].map((v) => v.toFixed(3)).join();
    if (key !== shaped) {
      shaped = key;
      for (let j = 0, n = 0; j <= cells; j++)
        for (let i = 0; i <= cells; i++, n++) {
          const [x, y] = bend([(i / cells) * 400, (j / cells) * 400], f, pose);
          points.setXY(n, x / 400 - 0.5, (f.ground - y) / 400);
        }
      points.needsUpdate = true;
      strip.offset.set((pose.frame % 4) * 0.25, pose.frame < 4 ? 0.5 : 0);
      const [x, y] = bend([...f.eye], f, pose);
      eye.position.set(x / 400 - 0.5, (f.ground - y) / 400, 0.012);
    }
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.z = pose.roll * pose.way;
    group.scale.set(size * pose.way * (1 + pose.squash * 0.6), size * (1 - pose.squash), size);
    eye.scale.set(0.038, 0.038 * (1 - pose.blink), 1);
    fur.color.copy(tint);
    gleam.opacity = glow * (1 - pose.blink);
  }
  return {
    group, show,
    // Where it is looking from.
    eyeAt(pose: CatPose, size: number): Point {
      const { eye: [x, y], ground } = frames[pose.frame];
      return [pose.x + (x / 400 - 0.5) * size * pose.way, pose.y + ((ground - y) / 400) * size];
    },
  };
}
