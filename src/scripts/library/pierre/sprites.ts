// Pierre as he was filmed: eight sheets of pictures, and one flat plane for
// each. A tick says which picture is up and where it stands.
import * as THREE from 'three';
import { BOX, clamp } from '../layout';
import sheets from './sheets.json';

export type Film = 'dash' | 'out' | 'turn' | 'off' | 'land' | 'idle' | 'peek' | 'watch';
export interface Tick {
  film: Film | null; // Null while nobody can see him.
  f: number; // The frame of the film.
  x: number; // The left edge of the film. His head in the box needs no place.
  y: number;
  z: number;
  floor?: number; // Nothing of him shows below this height, as in the carton.
  drop?: number; // How far he is down behind the front of his box.
  slide?: number; // Where the view is, while he leads it.
  bump?: number; // He lands on the carton, or pushes off from it.
}
/** For each picture its frame and how far it was moved over in its cell. */
export const pictures = sheets as unknown as Record<Film, [frame: number, over: number][]>;
/** The picture that is up at frame f. */
export function picture(film: Film, f: number) {
  const list = pictures[film];
  let n = 0;
  while (n + 1 < list.length && list[n + 1][0] <= f + 1e-6) n++;
  return n;
}
/** One film pixel in the room, in his size on a desktop. */
export const UNIT = { dash: 0.09 / 1.121 * 4.6 / 80, out: 0.004, head: 0.002125 };
/** The size of a film picture, its columns, and how far his feet are above its edge. */
const BODY = { wide: 1000, tall: 600, columns: 7, foot: 23, unit: UNIT.out };
const HEAD = { wide: 480, tall: 652, columns: 16, foot: 0, unit: UNIT.head };
export const CELLS: Record<Film, typeof BODY> = {
  dash: { ...BODY, wide: 920, tall: 560, foot: 55, unit: UNIT.dash },
  out: BODY, turn: BODY, off: BODY,
  land: { ...BODY, wide: 1080 },
  idle: { ...BODY, wide: 760, columns: 10 },
  peek: HEAD, watch: HEAD,
};
const films = Object.keys(CELLS) as Film[];

/** upload hands a sheet to the graphics card and waits for it. */
export async function loadSprites(shade: THREE.Texture, upload: (map: THREE.Texture) => Promise<void>) {
  const files = await Promise.all(films.map(async (film) => {
    const answer = await fetch(`/art/pierre-${film}.webp`);
    if (!answer.ok) throw Error(`Pierre's ${film} did not load`);
    return answer.blob();
  }));
  const group = new THREE.Group(), maps: THREE.Texture[] = [];
  // Unpacked, the sheets take about 370 MB. So they go to the graphics card one
  // at a time, and the page keeps no copy.
  for (const file of files) {
    const bitmap = await createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), map = new THREE.Texture(bitmap);
    map.needsUpdate = true;
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    // He is never drawn at less than half of this size, so it needs no smaller copies.
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    await upload(map);
    bitmap.close();
    maps.push(map);
  }
  const sprites = Object.fromEntries(films.map((film, i) => {
    const { wide, tall, columns, foot, unit } = CELLS[film], rows = Math.ceil(pictures[film].length / columns);
    const map = maps[i], head = film === 'peek' || film === 'watch';
    // A bitmap counts its rows from the top. His head fills its cell to the
    // foot, so the top few rows are left out: the cell above would show there.
    map.repeat.set(1 / columns, (head ? -326 / 332 : -1) / rows);
    const low = { value: -99 }, den = { value: new THREE.Vector4() }; // The hole: middle, radius, and whether he is in it.
    const fur = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.08, roughness: 1, dithering: true });
    const dark = new THREE.MeshDepthMaterial({ map, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking });
    // Left of the middle of the hole he is behind the front of the box, and only the hole shows him.
    for (const material of [fur, dark])
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { low, den });
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform vec4 den; uniform float low;')
          .replace('#include <map_fragment>', `#include <map_fragment>
            if (vAt.y < low) discard;
            vec2 at = ${material === fur ? 'cameraPosition.xy + (vAt.xy - cameraPosition.xy) * ((-0.06 - cameraPosition.z) / (vAt.z - cameraPosition.z))' : 'vAt.xy'} - den.xy;
            if (den.w > 0.5 && at.x < 0.0) {
              diffuseColor.a *= 1.0 - smoothstep(den.z - 0.012, den.z, length(at));
              diffuseColor.rgb *= mix(1.0, 0.12, smoothstep(0.0, den.z, -at.x));
            }`);
      };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide * unit, tall * unit), fur);
    mesh.customDepthMaterial = dark;
    mesh.castShadow = !head;
    mesh.renderOrder = 1;
    mesh.frustumCulled = false; // So the stage can link his shadow out of sight.
    mesh.visible = false;
    mesh.geometry.translate(0, (tall / 2 - foot) * unit, 0);
    group.add(mesh);
    return [film, { map, fur, mesh, low, den, rows }];
  })) as unknown as Record<Film, { map: THREE.Texture; fur: THREE.MeshStandardMaterial; mesh: THREE.Mesh; low: { value: number }; den: { value: THREE.Vector4 }; rows: number }>;
  // The dark under his feet, which a shadow map is too coarse for.
  const soft = new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(527 * UNIT.out, 38 * UNIT.out), soft);
  group.add(under);

  return {
    group,
    show(tick: Tick, tint: THREE.Color, nook: { x: number; y: number }) {
      for (const film of films) sprites[film].mesh.visible = film === tick.film;
      under.visible = false;
      if (!tick.film) return;
      const { film, f, x, y, z, floor, drop = 0 } = tick, { map, fur, mesh, low, den, rows } = sprites[film];
      const { wide, columns, unit } = CELLS[film], n = picture(film, f);
      map.offset.set((n % columns) / columns, (Math.floor(n / columns) + 1) / rows);
      fur.color.copy(tint);
      if (film === 'peek' || film === 'watch') {
        low.value = nook.y + 0.06;
        mesh.position.set(nook.x, nook.y + 0.27 - drop, -0.3);
        return;
      }
      low.value = floor ?? -99;
      const inside = film === 'dash' ? f > 86 : film === 'out' && x < nook.x + 0.84;
      den.value.set(nook.x, nook.y + BOX / 2, BOX * 0.345 - 0.008, Number(inside));
      mesh.position.set(x + (pictures[film][n][1] + wide / 2) * unit, y, z);
      // On his feet only: it fades as he leaves the sill and comes back as he lands.
      soft.opacity = floor !== undefined ? 0 : 0.8 * (film === 'dash' ? clamp((86 - f) / 14, 0, 1) : film === 'out' ? clamp((f - 97) / 10, 0, 1) : 1);
      under.visible = soft.opacity > 0;
      under.position.set(mesh.position.x, y, z - 0.01);
    },
  };
}
