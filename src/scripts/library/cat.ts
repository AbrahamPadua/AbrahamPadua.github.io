// Pierre, from the frames of the model in scripts/cats.py. A frame holds a
// pose. Bending its grid keeps the tail, the head and an ear alive between
// frames.
import * as THREE from 'three';
import { BOX, clamp } from './layout';
import { SIDES, frames, smooth, type CatPose, type Frame, type Point } from './pose';

// The frames of his face are closer up.
const FACE_SIZE = BOX * 0.94;

export function createCat(film: ImageBitmap, glint: THREE.Texture, shade: THREE.Texture) {
  const strip = new THREE.Texture(film);
  strip.needsUpdate = true;
  strip.flipY = false;
  strip.colorSpace = THREE.SRGBColorSpace;
  strip.anisotropy = 8;
  // A bitmap counts its rows from the top.
  strip.repeat.set(0.25, -0.125);
  const fur = new THREE.MeshStandardMaterial({ map: strip, transparent: true, alphaTest: 0.08, roughness: 1, dithering: true });
  // One unit to the frame. Its feet are on y = 0.
  const cells = 44, grid = new THREE.PlaneGeometry(1, 1, cells, cells), points = grid.attributes.position;
  const mesh = new THREE.Mesh(grid, fur);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const gleam = new THREE.SpriteMaterial({ map: glint, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 });
  const eyes = [0, 1].map(() => new THREE.Sprite(gleam)), group = new THREE.Group();
  // The dark under his feet, which a shadow map is too coarse for.
  const under = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.045),
    new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }));
  under.position.z = -0.01;
  group.add(mesh, under, ...eyes);
  let shaped = '';

  const spin = (p: Point, [cx, cy]: Point, a: number, k = 1) => {
    const x = p[0] - cx, y = p[1] - cy, c = Math.cos(a), s = Math.sin(a);
    p[0] += (cx + x * c + y * s - p[0]) * k;
    p[1] += (cy - x * s + y * c - p[1]) * k;
  };
  function bend(p: Point, { eyes: [[ex, ey]], ear: [root, top], base, tip }: Frame, pose: CatPose) {
    const [x, y] = p;
    if (pose.ear) {
      const long = Math.hypot(top[0] - root[0], top[1] - root[1]);
      const off = Math.hypot(x - (root[0] + top[0]) / 2, y - (root[1] + top[1]) / 2);
      spin(p, root, pose.ear, 1 - smooth(long * 0.5, long, off));
    }
    // The face leans while the chest stays where it is.
    if (!base || !tip) {
      p[0] += pose.sway * 26 * (1 - smooth(ey + 20, ey + 170, y));
      return p;
    }
    const long = Math.hypot(tip[0] - base[0], tip[1] - base[1]);
    const ax = (tip[0] - base[0]) / long, ay = (tip[1] - base[1]) / long;
    const along = (x - base[0]) * ax + (y - base[1]) * ay, off = Math.abs((x - base[0]) * -ay + (y - base[1]) * ax);
    // In the air the tail is straight and the hind legs are close to it.
    const wide = pose.frame > 1 && pose.frame < 5 ? 15 : 28;
    const t = clamp(along / long, 0, 1.15), hold = smooth(0, 0.3, t) * (1 - smooth(wide, wide + 13, off));
    // The root swings a little. The tip follows late and swings more.
    if (hold && (pose.tail || pose.curl || pose.tuck)) spin(p, base, -(pose.tail * t + pose.curl * t * t * t + pose.tuck * 1.2 * smooth(0, 1, t)), hold);
    const near = 1 - smooth(44, 80, Math.hypot(x - ex + 14, y - ey - 4));
    if (near && pose.nod) spin(p, [ex - 38, ey + 16], pose.nod, near);
    if (pose.sway) p[0] += pose.sway * 9 * (1 - smooth(30, 95, Math.hypot(x - base[0] - 45, y - base[1] - 8)));
    return p;
  }
  const scale = (pose: CatPose, size: number) => (frames[pose.frame].base ? size : FACE_SIZE);
  function show(pose: CatPose, size: number, tint: THREE.Color, glow: number) {
    const f = frames[pose.frame];
    // Facing left, he is mirrored and wears the coat of his other side.
    const cell = pose.frame + (pose.way < 0 || !f.base ? SIDES : 0);
    const key = [cell, pose.tail, pose.curl, pose.nod, pose.ear, pose.sway, pose.tuck].map((v) => v.toFixed(3)).join();
    if (key !== shaped) {
      shaped = key;
      for (let j = 0, n = 0; j <= cells; j++)
        for (let i = 0; i <= cells; i++, n++) {
          const [x, y] = bend([(i / cells) * 400, (j / cells) * 400], f, pose);
          points.setXY(n, x / 400 - 0.5, (f.ground - y) / 400);
        }
      points.needsUpdate = true;
      strip.offset.set((cell % 4) * 0.25, (Math.floor(cell / 4) + 1) * 0.125);
      eyes.forEach((eye, i) => {
        eye.visible = i < f.eyes.length;
        if (!eye.visible) return;
        const [x, y] = bend([...f.eyes[i]], f, pose);
        eye.position.set(x / 400 - 0.5, (f.ground - y) / 400, 0.012);
      });
    }
    size = scale(pose, size);
    group.position.set(pose.x, pose.y, pose.z);
    group.rotation.z = pose.roll * pose.way;
    group.scale.set(size * pose.way * (1 + pose.squash * 0.6), size * (1 - pose.squash), size);
    const wide = f.base ? 0.024 : 0.022 + pose.dark * 0.05;
    for (const eye of eyes) eye.scale.set(wide, wide * (1 - pose.blink), 1);
    fur.color.copy(tint).multiplyScalar(1 - pose.dark);
    // His lit face already has the light in its eyes.
    gleam.opacity = (f.base ? glow : pose.dark) * (1 - pose.blink);
    under.visible = !!f.base && !pose.up;
  }
  return {
    group, show,
    /** Free his sheet on the graphics card while he is not in the room. */
    rest() { strip.dispose(); },
    // Where it is looking from.
    eyeAt(pose: CatPose, size: number): Point {
      const { eyes: [[x, y]], ground } = frames[pose.frame];
      size = scale(pose, size);
      return [pose.x + (x / 400 - 0.5) * size * pose.way, pose.y + ((ground - y) / 400) * size];
    },
  };
}
