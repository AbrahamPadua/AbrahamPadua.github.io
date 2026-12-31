// The bedroom: the bed, the nightstand and the bookcases along the wall.
import * as THREE from 'three';
import { paperContext } from '../sculpture/context';
import { createCat } from './cat';
import { scaleOf } from './pierre/phone';
import { BOARD, DEPTH, FOV, PITCH, catSize, clamp, hash, mix, type Bedside, type Lens, type Placed, type Plan, type Pose, type Rect } from './layout';
import type { Tick } from './pierre/films';
import { grain, lettering, printJackets, printSpines, sheet, type Prints, type Sheet } from './paper';
import { sitting, type Perch } from './pose';
import { furnish, nook, type Piece } from './props';
import { bed, discs, hood as pleats, slip, volume } from './shapes';

const FIRE = '#ff4d00', IVORY = '#e9dfcd', FUR = new THREE.Color('#e6dccb'), MOONLIT = new THREE.Color('#d9dde2');
interface Stand { p: THREE.Vector3; q: THREE.Quaternion }
export interface Mover {
  mesh: THREE.Mesh;
  item: Placed | Bedside;
  row: number; // -1 on the nightstand.
  rect: Rect;
  rest: Stand;
  shown: Stand;
  out: number; // 0 in the row, 1 with its jacket to the room.
  goal: number;
  tip: number; // Knocked over a little, in radians.
}
export type Stage = Awaited<ReturnType<typeof createStage>>;
/** How far the lamp and the torch are on, from 0 to 1, and how far along the
    wall the view is. */
export type Look = [lamp: number, torch: number, slide?: number];

const turn = (y: number, x = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
function texture(canvas: HTMLCanvasElement, repeat?: [number, number]) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  if (repeat) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(...repeat);
  }
  return map;
}
function radial(size: number, stops: [number, string][]) {
  const [canvas, g] = sheet(size, size), half = size / 2;
  const fade = g.createRadialGradient(half, half, 0, half, half, half);
  for (const [at, color] of stops) fade.addColorStop(at, color);
  g.fillStyle = fade;
  g.fillRect(0, 0, size, size);
  return texture(canvas);
}
function glow() {
  const [canvas, g] = sheet(64, 256), down = g.createLinearGradient(0, 0, 0, 256);
  for (const [at, color] of [[0, '#d2a274'], [0.3, '#fbdcb4'], [0.62, '#fff3df'], [1, '#ecc193']] as const)
    down.addColorStop(at, color);
  g.fillStyle = down;
  g.fillRect(0, 0, 64, 256);
  // Across, from the valley of a pleat to its ridge.
  const across = g.createLinearGradient(0, 0, 64, 0);
  for (const [at, color] of [[0, '#5b361cc8'], [0.35, '#8a5a3450'], [1, '#fff0']] as const)
    across.addColorStop(at, color);
  g.fillStyle = across;
  g.fillRect(0, 0, 64, 256);
  return texture(canvas);
}
function picture(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => image.decode().then(() => resolve(image), () => resolve(image));
    image.onerror = () => reject(Error('Missing ' + url));
    image.src = url;
  });
}
// The first printing leaves room for a scroll or a tap between books.
async function finish<T>(job: Generator<void, T>, patient: boolean) {
  for (let until = performance.now() + 7; ; ) {
    const step = job.next();
    if (step.done) return step.value;
    if (patient && performance.now() > until) {
      await new Promise((resolve) => setTimeout(resolve));
      until = performance.now() + 7;
    }
  }
}

export async function createStage(canvas: HTMLCanvasElement, lens: Lens, pixels: number, first: () => Plan, looks: Look[]) {
  const sheets = new Map<string, Promise<HTMLImageElement | null>>();
  const small = () => lens.inner < 8;
  function art() {
    const url = small() ? '/covers/sheet-small.webp' : '/covers/sheet.webp';
    if (!sheets.has(url)) sheets.set(url, picture(url).catch(() => null));
    return sheets.get(url)!;
  }
  // The bed is out of the picture on a phone.
  let linen: Promise<THREE.BufferGeometry> | undefined;
  const sheeted = () => (linen ??= bed('/art/bed.bin').catch(() => new THREE.BufferGeometry()));
  void art();
  const [film] = await Promise.all([
    // As a bitmap it is decoded off the page's own thread.
    new THREE.ImageBitmapLoader().loadAsync('/art/pierre.webp'), lens.tall ? undefined : sheeted(),
    ...lettering.map((font) => document.fonts.load(font)),
  ]);
  const context = paperContext(canvas, false);
  if (!context) throw Error('WebGL is unavailable');
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setClearColor(0x000000, 1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);

  /* Light. The dark room, the lamp, the torch in the visitor’s hand and, from
     the first window on, the moon and its sky. */
  const lights = {
    dim: new THREE.HemisphereLight('#f4f2f0', '#8a8886', 0),
    bulb: new THREE.PointLight('#ffd3a6', 0, 0, 1.6),
    pool: new THREE.SpotLight('#ffe2c4', 0, 11, 0.78, 0.5, 1.5),
    torch: new THREE.SpotLight('#fff8ef', 0, 40, 0.27, 0.75, 1.2),
    bounce: new THREE.PointLight('#ffd6ae', 0, 9, 1.4),
    moon: new THREE.DirectionalLight('#fff8ee', 0),
    sky: new THREE.HemisphereLight('#fffaf4', '#6d6863', 0),
  };
  const cast = (light: THREE.PointLight | THREE.SpotLight | THREE.DirectionalLight, size: number, radius: number, bias: number, normalBias: number, near: number, far: number) => {
    const { shadow } = light;
    light.castShadow = true;
    shadow.mapSize.set(size, size);
    Object.assign(shadow, { radius, bias, normalBias });
    Object.assign(shadow.camera, { near, far });
  };
  cast(lights.bulb, 2048, 3, -0.002, 0.02, 0.3, 16);
  cast(lights.torch, 1024, 4, -0.0012, 0.02, 2, 16);
  cast(lights.moon, 2048, 5, -0.0015, 0.03, 1, 30);
  // The lamp lights six faces. Draw them again only when something moved.
  lights.bulb.shadow.autoUpdate = false;
  const lampShadow = () => { lights.bulb.shadow.needsUpdate = true; };
  // A real torch has a hot center and a faint ring.
  lights.torch.map = radial(256, ([
    [0, 255], [0.28, 240], [0.5, 190], [0.64, 150], [0.71, 156], [0.8, 104], [0.91, 36], [1, 0],
  ] as const).map(([at, v]) => [at, `rgb(${v},${v},${v})`]));
  scene.add(...Object.values(lights), lights.torch.target, lights.moon.target);

  const pulp = grain(512, 512, 226, 26, 2.2);
  const paper = (color: string, repeat: [number, number]) =>
    new THREE.MeshStandardMaterial({ color, map: texture(pulp, repeat), roughness: 0.95, dithering: true });
  const ivory = paper(IVORY, [2, 2]), card = paper('#d8cbb4', [2, 1]), stock = paper(IVORY, [3, 1]);
  const dark = paper('#1b1c1e', [6, 1]), backing = paper('#0f1012', [5, 6]);
  const lit = new THREE.MeshStandardMaterial({
    color: '#f0e4cf', roughness: 0.95, side: THREE.DoubleSide,
    emissive: '#ffffff', emissiveMap: glow(), emissiveIntensity: 0, dithering: true,
  });
  const orange = new THREE.MeshBasicMaterial({ color: FIRE, side: THREE.DoubleSide, vertexColors: true, toneMapped: false });
  function solid(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (w: number, h: number, d: number, material: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number) =>
    solid(new THREE.BoxGeometry(w, h, d), material, parent, x, y, z);

  const glint = radial(32, [[0, '#fff'], [0.25, '#e9ffc0'], [1, '#0000']]);
  const dusk = radial(64, [[0, '#000'], [1, '#0000']]), cat = createCat(film, glint, dusk), pet = sitting({ x: 0, y: 0, z: 0 });
  scene.add(cat.group);
  // Pierre from his films, once they are here. A phone has a smaller set of them.
  let sprites: Awaited<ReturnType<typeof import('./pierre/sprites').loadSprites>> | undefined, tick: Tick | null = null, filming = false, linked = false, restored = 0;
  canvas.addEventListener('webglcontextrestored', () => {
    restored++;
    if (sprites) scene.remove(sprites.group);
    sprites = undefined;
  });
  async function loadFilms(): Promise<void> {
    const { loadSprites } = await import('./pierre/sprites'), before = restored, small = lens.tall;
    // The set for another shape of window goes first, to make room.
    sprites?.dispose();
    sprites = undefined;
    const loaded = await loadSprites(small, dusk, (map) => {
      renderer.initTexture(map);
      return caught();
    });
    if (before !== restored || small !== lens.tall) {
      loaded.dispose();
      return loadFilms();
    }
    scene.add(loaded.group);
    // Link his shaders for every light he is seen in.
    await warm(...looks.slice(2), [0, 1], [0, 1, 1]);
    linked = false;
    sprites = loaded;
  }

  /* Nightstand, lamp and the corner of the bed. Its table top is y = 0. */
  const nightstand = new THREE.Group(), wide = 4.6, deep = 2.5;
  scene.add(nightstand);
  box(wide, 0.13, deep, ivory, nightstand, 0, -0.065, 0);
  box(wide - 0.3, 1.12, deep - 0.3, card, nightstand, 0, -0.69, -0.05);
  box(wide - 0.62, 0.82, 0.06, ivory, nightstand, 0, -0.69, deep / 2 - 0.17);
  solid(new THREE.SphereGeometry(0.1, 20, 14), ivory, nightstand, 0, -0.69, deep / 2 - 0.06);
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      solid(new THREE.CylinderGeometry(0.115, 0.065, 4, 14), ivory, nightstand, x * (wide / 2 - 0.34), -3.2, z * (deep / 2 - 0.36));
  const cloth = new THREE.MeshStandardMaterial({ color: '#e4dccd', roughness: 0.95, side: THREE.DoubleSide, dithering: true });
  const bedding = solid(linen ? await linen : new THREE.BufferGeometry(), cloth, nightstand, -2.72, -0.62, -0.4);

  /* A jointed reading lamp of folded paper. It sleeps with its head down,
     then looks up when someone comes in. */
  const lamp = new THREE.Group();
  lamp.position.set(-1.8, 0, 0.72);
  lamp.rotation.y = -0.42;
  nightstand.add(lamp);
  solid(discs(0.5, 0.3, 7, 0.16), stock, lamp);
  const joint = (parent: THREE.Object3D, radius = 0.125) => {
    solid(discs(radius, 0.24, 5), stock, parent, 0, 0, -0.12).rotation.x = Math.PI / 2;
  };
  const arm = (parent: THREE.Object3D, y: number, length: number) => {
    const group = new THREE.Group();
    group.position.y = y;
    parent.add(group);
    for (const x of [-0.06, 0.06]) box(0.05, length, 0.1, stock, group, x, length / 2, 0);
    joint(group);
    return group;
  };
  const lower = arm(lamp, 0.34, 2.2), upper = arm(lower, 2.2, 1.95), head = new THREE.Group();
  head.position.y = 1.95;
  upper.add(head);
  joint(head, 0.14);
  solid(discs(0.27, 0.3, 6, 0.2), stock, head, 0, -0.2);
  const shade = new THREE.Mesh(pleats(), lit);
  shade.position.y = -0.14;
  const filament = new THREE.MeshBasicMaterial({ color: '#fff6e6' });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), filament);
  bulb.position.y = -0.72;
  // The brightness you see looking up into the hood, and the air around it.
  const bright = new THREE.MeshBasicMaterial({
    map: radial(128, [[0, '#fff3dc'], [0.45, '#ffdfb4b0'], [0.98, '#ffc98a30'], [1, '#ffc98a00']]),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.84, 40), bright);
  mouth.rotation.x = Math.PI / 2;
  mouth.position.y = -1.13;
  const soft = radial(256, Array.from({ length: 11 }, (_, i) => [0.08 + i * 0.092, `rgba(255,176,112,${(0.46 * (1 - i / 10) ** 2.6).toFixed(4)})`]));
  const air = new THREE.SpriteMaterial({
    map: soft, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0,
  });
  const halo = new THREE.Sprite(air);
  halo.scale.setScalar(8);
  halo.position.y = -0.6;
  head.add(shade, bulb, mouth, halo, lights.bulb, lights.pool, lights.pool.target);
  lights.bulb.position.y = -0.8;
  lights.pool.position.y = -0.35;
  lights.pool.target.position.y = -5;
  nightstand.add(lights.bounce);
  lights.bounce.position.set(1, 1.7, 4.2);
  function pose(up: number, x: number, y: number) {
    // Angles from upright. The head keeps its own direction whatever the
    // arms do.
    const a = mix(-0.5, -0.34, up) + y * 0.1, b = mix(1.3, 0.93, up) - y * 0.3 + x * 0.12;
    lower.rotation.z = -a;
    upper.rotation.z = a - b;
    head.rotation.set(mix(0, 0.1, up), 0, b + mix(-0.1, 0.56, up) + x * 1.1);
  }

  /* The cases and their books, and what stands between them. */
  const library = new THREE.Group(), wall = new THREE.Group();
  scene.add(library, wall);
  const cases: THREE.Group[] = [], pieces: Piece[] = [], perches: Perch[][] = [];
  const tools = { solid, ivory, card, halo: soft };
  // The spines, then the jackets. A new printing only changes the pictures.
  const covering = [0, 1].map(() => new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide, dithering: true }));
  const books: Mover[] = [], bedside: Mover[] = [];
  let plan: Plan, spines: Sheet, jackets: Prints;
  function mover(item: Placed | Bedside, row: number, rest: Stand, shown: Stand) {
    const mesh = new THREE.Mesh(volume(item, spines, jackets), covering);
    mesh.castShadow = mesh.receiveShadow = true;
    const book: Mover = { mesh, item, row, rect: item.rect, rest, shown, out: 0, goal: 0, tip: 0 };
    move(book);
    return book;
  }
  // Out of the row first, then round to show the jacket.
  const falling = new THREE.Quaternion(), sideways = new THREE.Vector3(0, 0, 1);
  function move({ mesh, rest, shown, out, tip }: Mover) {
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const slide = smooth(Math.min(1, out * 1.7)), spin = smooth(Math.max(0, (out - 0.28) / 0.72));
    mesh.position.lerpVectors(rest.p, shown.p, spin).setZ(mix(rest.p.z, shown.p.z, slide));
    mesh.quaternion.slerpQuaternions(rest.q, shown.q, spin);
    if (tip) mesh.quaternion.premultiply(falling.setFromAxisAngle(sideways, tip * (1 - spin)));
    // A book that only trembles is not worth six more shadows a frame.
    else lampShadow();
  }
  async function build(next: Plan, patient = false) {
    const items = [...next.shelves.flatMap((shelf) => shelf.items), ...next.bedside], phone = small(), covers = art();
    const printed = await finish(printSpines(items, phone ? 190 : 232), patient);
    const pictures = await finish(printJackets(items, await covers, phone ? 210 : 300), patient);
    // Nothing on the stage changes until the new books are ready.
    for (const { mesh } of [...books, ...bedside]) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    for (const group of [library, wall]) {
      group.traverse((part) => { if (part instanceof THREE.Mesh) part.geometry.dispose(); });
      group.clear();
    }
    for (const { images } of pieces) for (const image of images) image.dispose();
    cases.length = pieces.length = perches.length = 0;
    books.length = bedside.length = 0;
    plan = next;
    spines = printed;
    jackets = pictures;
    [spines, jackets].forEach(({ canvas }, i) => {
      covering[i].map?.dispose();
      covering[i].map = texture(canvas);
    });

    const { inner, rowY, shelves, bays } = plan, T = 0.16, back = DEPTH + 0.05, middle = -DEPTH / 2 + 0.025;
    bays.forEach(({ from, to, x, y: up }, k) => {
      // A case is built from the top down.
      const unit = new THREE.Group(), y = -from * PITCH, tall = (to - from) * PITCH, lid = k ? 0 : T;
      unit.position.set(x, up, 0);
      cases.push(unit);
      library.add(unit);
      box(inner + T * 2, T, back - 0.01, dark, unit, inner / 2, y + T / 2, middle - 0.005);
      for (const x of [-T / 2, inner + T / 2]) box(T, tall + lid, back, dark, unit, x, y - (tall - lid) / 2, middle);
      box(inner, tall, 0.05, backing, unit, inner / 2, y - tall / 2, -DEPTH).castShadow = false;
      // Below the books it goes on to the floor, with shelves still to fill.
      const empty = lens.high - (to - from), base = y - tall - empty * PITCH;
      for (let n = 0; n < empty; n++) {
        const top = y - tall - n * PITCH;
        for (const x of [-T / 2, inner + T / 2]) box(T, PITCH, back, dark, unit, x, top - PITCH / 2, middle);
        box(inner, PITCH, 0.05, backing, unit, inner / 2, top - PITCH / 2, -DEPTH).castShadow = false;
        box(inner, BOARD, back, dark, unit, inner / 2, top - PITCH + BOARD / 2, middle);
      }
      box(inner + T * 2, 5, back - 0.12, dark, unit, inner / 2, base - 2.5, middle - 0.06);
    });
    shelves.forEach(({ items }, row) => {
      const y = rowY[row], unit = cases[bays.findIndex(({ to }) => row < to)];
      box(inner, BOARD, back, dark, unit, inner / 2, y - BOARD / 2, middle);
      for (const it of items) {
        const z = -0.03 - hash(it.book.title + 'z') * 0.09, side = Math.sin(1.2) * it.d, lean = it.lean ?? 0;
        const at = (x: number, up: number, out: number) => new THREE.Vector3(x, y + up, out);
        const rest = it.flat ? { p: at(it.x, it.y + it.w / 2 + 0.004, z), q: turn(0, 0, Math.PI / 2) }
          : it.face ? { p: at(it.x, 0, -0.5), q: turn(-Math.PI / 2).premultiply(turn(0, -0.1)) }
          : { p: at(it.x, (it.w / 2) * Math.sin(lean), z), q: turn(0, 0, lean) };
        const center = it.flat ? it.x - it.h / 2 : it.x;
        const shown = it.face ? { p: at(it.x - 0.02, 0.02, 0.35), q: turn(-1.36) }
          : { p: at(clamp(center - side / 2, 0.12, inner - side - 0.1), 0.05, 1.05), q: turn(-1.2) };
        const book = mover(it, row, rest, shown);
        unit.add(book.mesh);
        books.push(book);
      }
    });
    // Each book he is reading has the orange slip in it.
    plan.bedside.forEach((it, k) => {
      const book = mover(
        it, -1,
        { p: new THREE.Vector3(it.x, 0, it.z), q: turn(-1.52 + (k - 1) * 0.05).premultiply(turn(0, -0.075)) },
        { p: new THREE.Vector3(it.x - 0.04, 0.03, 1.15), q: turn(-1.34) }
      );
      const tab = new THREE.Mesh(slip(0.17, 0.5 - (it.n % 4) * 0.06, it.n * 2.1), orange);
      const basis = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)] as const;
      tab.applyMatrix4(new THREE.Matrix4().makeBasis(...basis).setPosition(0, it.h - 0.08, -it.d * [0.7, 0.28, 0.74][it.n % 3]));
      book.mesh.add(tab);
      nightstand.add(book.mesh);
      bedside.push(book);
    });
    // Where Pierre goes at each case. By the lamp it is his box, then the
    // furniture between the cases. On a phone it is the top of the case.
    const size = catSize(inner), den = nook(tools);
    den.position.set(plan.nook.x, plan.nook.y, -0.06);
    library.add(den);
    bays.forEach(({ x }, k) => {
      if (!k) return perches.push([{ ...plan.nook, z: -0.2, nook: true }]);
      if (lens.tall) return perches.push([{ x: x + inner - size * 0.44, y: T, z: -0.08, turns: true }]);
      const piece = furnish(tools, k - 1, lens.high);
      piece.group.position.x = x - 3.45;
      wall.add(piece.group);
      pieces.push(piece);
      perches.push(piece.perches.map((at) => ({ ...at, x: at.x + x - 3.45 })));
    });
    lampShadow();
  }

  const tint = new THREE.Color();
  const state = {
    lamp: 0, rise: 0, torch: 0, // From 0 to 1.
    x: 0, y: 0, // A small lean of the camera and the lamp toward the pointer.
    beam: new THREE.Vector2(4, -2),
    slide: 0, // How far along the wall, in cases.
  };
  let ratio = 0;
  async function resize(pixels: number) {
    if (canvas.width !== Math.floor(lens.w * pixels) || canvas.height !== Math.floor(lens.h * pixels) || ratio !== pixels) {
      ratio = pixels;
      renderer.setPixelRatio(pixels);
      renderer.setSize(lens.w, lens.h, false);
    }
    camera.aspect = lens.w / lens.h;
    camera.updateProjectionMatrix();
    nightstand.scale.setScalar(lens.tall ? 0.84 : 1);
    bedding.visible = !lens.tall;
    if (lens.tall) nightstand.position.set(lens.inner / 2 - 0.04, -6.62, 1.9);
    else nightstand.position.set(-3, -5.62, 1.05);
    if (!lens.tall) bedding.geometry = await sheeted();
    lampShadow();
  }
  function place({ ppu, x, y }: Pose) {
    lens.ppu = ppu;
    lens.x = x + state.x;
    lens.y = y + state.y;
  }
  // The lights that are on decide which shaders draw the room.
  function shine(...[lamp, torch, slide = 0]: Look) {
    lights.bounce.visible = lights.bulb.visible = lights.pool.visible = lamp > 0.002;
    lights.torch.visible = torch > 0.002;
    lights.moon.visible = slide > 0.002;
  }
  // Link them on the driver's own threads before a light is switched. The
  // first frame under a new light would otherwise hold up the whole page.
  async function warm(...next: Look[]) {
    for (const look of next) {
      shine(...look);
      await renderer.compileAsync(scene, camera);
    }
  }
  // Let the driver catch up without holding up the page.
  async function caught() {
    const fence = context!.fenceSync(context!.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return;
    context!.flush();
    while (context!.clientWaitSync(fence, 0, 0) === context!.TIMEOUT_EXPIRED) await new Promise((resolve) => setTimeout(resolve, 8));
    context!.deleteSync(fence);
  }
  // Shadows link their own shaders on the first draw. Try each of the first
  // looks once while the canvas is still covered.
  async function rehearse(at: Pose) {
    for (const look of looks) {
      [state.lamp, state.torch, state.slide = 0] = look;
      place(at);
      draw();
      await caught();
    }
    state.lamp = state.torch = state.slide = 0;
    lampShadow();
  }
  function draw() {
    const { lamp, torch, beam, slide } = state, far = lens.h / lens.ppu;
    // Moonlight from the first window on.
    const night = clamp(slide, 0, 1), stand = slide * lens.apart + lens.inner / 2;
    camera.position.set(lens.x, lens.y, lens.distance);
    shine(lamp, torch, slide);
    pose(state.rise, state.x, state.y);
    lights.bulb.intensity = lamp * 32;
    lights.pool.intensity = lamp * 21;
    lights.bounce.intensity = lamp * 9;
    lit.emissiveIntensity = lamp * 0.92;
    lit.color.set('#f0e4cf').multiplyScalar(1 - lamp * 0.985);
    stock.color.set(IVORY).multiplyScalar(1 - lamp * 0.45);
    filament.color.set('#fff6e6').multiplyScalar(0.03 + lamp * 0.97);
    bright.opacity = lamp * 0.85;
    air.opacity = lamp;
    const { x, y } = nightstand.position;
    const near = Math.exp(-((beam.x - x - 0.5) ** 2 + (beam.y - y - 1.9) ** 2) / 3) * torch;
    orange.color.set(FIRE).multiplyScalar(Math.min(1, 0.035 + lamp * 0.93 + near * 0.8));

    lights.dim.intensity = 0.17;
    lights.torch.intensity = torch * 84 * (1 - 0.7 * lamp * clamp((0.3 - beam.x) / 1.5, 0, 1));
    // Held by someone standing a little to the right of the middle of the case.
    lights.torch.position.set(beam.x + (stand - beam.x) * 0.3 + 1.6, beam.y + (lens.y - beam.y) * 0.22 + 1.1, 9);
    lights.torch.target.position.set(beam.x, beam.y, -0.1);
    lights.moon.intensity = night * (lens.tall ? 1.4 : 1.02);
    lights.sky.intensity = night * (lens.tall ? 0.28 : 0.2);
    if (lights.moon.visible) {
      const view = lights.moon.shadow.camera, middle = lens.x, half = lens.w / lens.ppu / 2 + 1;
      Object.assign(view, { left: -half, right: half, top: far / 2 + 2.5, bottom: -far / 2 - 2.5 });
      view.updateProjectionMatrix();
      lights.moon.position.set(middle - 2.6, lens.y + 6.2, 13);
      lights.moon.target.position.set(middle, lens.y, 0);
    }
    const size = catSize(plan.inner), [eyeX, eyeY] = cat.eyeAt(pet, size), away = Math.hypot(eyeX - beam.x, eyeY - beam.y);
    cat.show(pet, size, tint.copy(FUR).lerp(MOONLIT, night).multiplyScalar(1 + night * 0.5), mix(0.16 + torch * 0.84 * Math.exp(-(away * away) / 1.6), 1, pet.dark));
    cat.group.visible = !filming;
    if (sprites && filming && !linked) {
      // Only a draw links the shader of his shadow. He is far outside the room for it.
      linked = sprites.group.visible = true;
      sprites.show({ film: 'dash', f: 1, x: -99, y: 0, z: 0 }, tint, plan.nook);
      // The model's sheet can go meanwhile. It is uploaded again if he comes back.
      cat.rest();
      lampShadow();
      renderer.render(scene, camera);
      lampShadow();
    }
    if (sprites) {
      const now = filming && sprites.small === lens.tall ? tick : null;
      sprites.group.visible = !!now;
      // On a phone nothing stands behind him, and his coat is black.
      if (now && lens.tall) tint.multiplyScalar(1 + night * 0.7);
      if (now) sprites.show(now, tint, plan.nook, lens.tall ? scaleOf(plan.inner) : 1);
    }
    renderer.render(scene, camera);
  }
  // A canvas that changes size waits for every upload before it.
  await resize(pixels);
  await build(first(), true);
  // Compile and upload before the first frame is due.
  for (const map of covering) if (map.map) renderer.initTexture(map.map);
  await warm(...looks);
  await caught();

  return {
    state, books, bedside, nightstand, lampAt: lamp.position, cat, pet, pieces, perches,
    build, move, resize, place, draw, lampShadow, warm, rehearse,
    loadFilms,
    get filmed() { return sprites?.small === lens.tall; },
    /** Whether the films play Pierre here, and not the model. */
    set filming(on: boolean) { filming = on; },
    set tick(next: Tick | null) {
      // In the hole of his box he casts no shadow worth drawing again.
      if (next !== tick && state.lamp > 0 && !(next?.drop !== undefined && tick?.drop !== undefined)) lampShadow();
      tick = next;
    },
    get plan() { return plan; },
    get lost() { return context.isContextLost(); },
    // The jacket of a pulled book, as a rectangle on the screen.
    jacket({ mesh, item }: Mover) {
      mesh.updateWorldMatrix(true, false);
      const corners = [[0, 0], [-item.d, 0], [0, item.h], [-item.d, item.h]].map(([z, y]) => {
        const { x, y: up, z: out } = mesh.localToWorld(new THREE.Vector3(item.w / 2, y, z));
        return lens.toScreen(x, up, out);
      });
      const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
      return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    },
    destroy() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
