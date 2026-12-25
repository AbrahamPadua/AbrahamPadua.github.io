import {
  DataTexture,
  Euler,
  FloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  RGBAFormat,
  Scene,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three';
import { height, width, type PaperSheet, type PaperStack } from './geometry';
import { fallTime, leafState, mix, placeLeaf, printLeaf, printTexture, utakPage } from './falling-leaf';
import { smooth } from './smooth.ts';

/** Position in the hero's scroll at which the sheets let go. */
export const threshold = 0.55;
// The gathering waits for a deliberate return, clear of that position.
const gatherAt = 0.5;
const gatherTime = 1.15;
// The loose sheet hangs here, just clear of the stack, until its place is in view.
const hover = 0.2 * fallTime;
// Seconds after the last scroll until it stops moving there.
const patience = 3;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));
const lanes = [-620, 420, 880, -260, 640];

export function cascadeUniforms(sheets: PaperSheet[]) {
  const pixels = new Float32Array(sheets.length * 24);
  return {
    uFlight: { value: new DataTexture(pixels, 6, sheets.length, RGBAFormat, FloatType) },
    uCascade: { value: new Vector3(0, -1, 2500) },
    uLeafPose: { value: new Matrix4() },
    uLeafSize: { value: new Vector3(1, 1, 0) },
    uLeafBend: { value: new Vector4() },
    uLeafCurl: { value: new Vector3() },
    uPrint: { value: printTexture() },
  };
}

type State = 'bound' | 'leaving' | 'gone' | 'gathering';

interface Options {
  host: HTMLElement;
  area: HTMLElement;
  book: PaperStack;
  renderer: WebGLRenderer;
  camera: OrthographicCamera;
  scene: Scene;
  volume: Mesh;
  data: ReturnType<typeof cascadeUniforms>;
  request: () => void;
  /** Fit the canvas to its new frame and draw before the next paint. */
  redraw: () => void;
  /** Nothing is left to draw while the page covers the hero. */
  sleep: () => void;
  signal: AbortSignal;
}

// Past the threshold the sheets leave on their own clock. Scrolling only
// starts them. The first to go falls onto the page, the others follow it
// outward from the gap it leaves.
export function createCascade({ host, area, book, renderer, camera, scene, volume, data, request, redraw, sleep, signal }: Options) {
  const { model, sheets } = book;
  const turn = host.closest<HTMLElement>('.turn');
  const leaf = turn?.querySelector<HTMLElement>('.leaf');
  const canvas = renderer.domElement;
  const stock = Object.assign(new Image(), { src: '/art/stock.webp' });
  const texture = data.uFlight.value;
  const pixels = texture.image.data as Float32Array;
  const angles = new Euler(),
    anchor = new Vector3(),
    rotated = new Vector3(),
    size = new Vector3();
  const drop = leafState();
  let state: State = 'bound';
  let armed = false,
    covered = false,
    place = 0,
    start = NaN,
    time = 0,
    total = 0,
    flown = 0,
    calm = 0,
    breath = 1,
    pushed = -Infinity,
    landed = true;
  // A hard flick can cross the whole hero in one step, just as a link does.
  // Only the flick comes from a hand that is still moving.
  const push = (e: Event) => {
    if (e instanceof KeyboardEvent && !/^(PageDown|ArrowDown| )$/.test(e.key)) return;
    pushed = performance.now();
  };
  for (const type of ['wheel', 'touchmove', 'keydown']) window.addEventListener(type, push, { passive: true, signal });
  // The hero's own progress ends before the page has brought the sheet's place.
  const wake = () => {
    if (landed) return;
    calm = time + patience;
    request();
  };
  window.addEventListener('scroll', wake, { passive: true, signal });
  let fallingSheet: PaperSheet | undefined;
  let origin = { x: 0, y: 0, width: 1, height: 1 };
  let paths: ReturnType<typeof makePaths> = [];
  let print: { width: number; height: number } | undefined;

  // Two meshes share one sheet. The first is drawn among its neighbours,
  // the second alone once it is in front of all of them.
  const held = new Mesh(sheets[0].geometry, volume.material);
  held.frustumCulled = false;
  held.visible = false;
  scene.add(held);
  const loose = new Mesh(sheets[0].geometry, volume.material);
  loose.frustumCulled = false;
  const air = new Scene().add(loose);
  const lens = new OrthographicCamera(-1, 1, 1, -1, 1, 2400);
  lens.position.z = camera.position.z;
  const overlay = document.createElement('canvas');
  overlay.className = 'falling-leaf';
  overlay.setAttribute('aria-hidden', 'true');
  const shade = document.createElement('span');
  shade.className = 'leaf-shade';
  shade.setAttribute('aria-hidden', 'true');
  let paper: CanvasRenderingContext2D | null = null;
  let clearing = 0;

  const lie = (value?: 'waiting' | 'falling' | 'landed') => {
    if (!turn) return;
    if (value) turn.dataset.leaf = value;
    else delete turn.dataset.leaf;
  };

  // The page only gives up its sheet while nobody can see it go.
  function arm() {
    if (armed || !leaf || leaf.getBoundingClientRect().top < document.documentElement.clientHeight) return;
    armed = true;
    clearTimeout(clearing);
    overlay.remove();
    lie('waiting');
    const drawings = [stock, ...leaf.querySelectorAll('img')].map((image) => image.decode().catch(() => {}));
    void Promise.all([document.fonts.ready, ...drawings]).then(() => {
      print = undefined;
      prepare();
    });
  }
  function prepare() {
    if (!leaf || (print?.width === leaf.offsetWidth && print.height === leaf.offsetHeight)) return;
    print = { width: leaf.offsetWidth, height: leaf.offsetHeight };
    data.uPrint.value.dispose();
    data.uPrint.value.image = printLeaf(leaf, Math.min(3, Math.max(2, devicePixelRatio)), stock);
    data.uPrint.value.needsUpdate = true;
  }

  const toScreen = (box: DOMRect, x: number, y: number) => ({
    x: box.left + box.width * (0.5 + x / width),
    y: box.top + box.height * (0.5 - y / height),
  });
  function measure(box: DOMRect, sheet: PaperSheet) {
    const at = new Vector3(sheet.pivot, sheet.center, 0).applyMatrix4(volume.matrixWorld);
    origin = {
      ...toScreen(box, at.x, at.y),
      width: (sheet.breadth * box.width) / width,
      height: (sheet.span * box.height) / height,
    };
  }

  function makePaths(first: PaperSheet | undefined) {
    const from = first?.page ?? 0;
    const reach = Math.max(...sheets.map((s) => Math.abs(s.page - from)));
    return sheets.map((sheet) => {
      const { id, page, stack, pivot, center, span, breadth, kind } = sheet;
      const phase = (id + 0.31) * goldenAngle;
      const rank = Math.abs(page - from) / reach;
      const lower = stack !== 'main';
      const fan = stack === 'fan';
      const delay = 0.1 + 0.98 * rank ** 0.82 + 0.025 * Math.sin(phase);
      const duration = 0.88 + 0.1 * Math.sin(phase * 1.7);
      // Outward from the middle of the brain, spread over the open side.
      const heading = lower
        ? (fan ? -0.32 : -1.25) + 0.3 * Math.sin(phase)
        : Math.PI / 2 - (1.32 * pivot) / 640 + 0.24 * Math.sin(phase);
      const dx = Math.cos(heading),
        dy = Math.sin(heading);
      const margin = 0.62 * Math.hypot(span, breadth) + 90;
      const alongX = ((dx > 0 ? camera.right : -camera.left) + margin - Math.sign(dx) * pivot) / Math.abs(dx || 1e-6);
      const alongY = ((dy > 0 ? camera.top : -camera.bottom) + margin - Math.sign(dy) * center) / Math.abs(dy || 1e-6);
      const base = id * 24;
      pixels[base + 16] = pivot;
      pixels[base + 17] = center;
      pixels[base + 18] = Math.max(24, span);
      pixels[base + 19] = phase;
      pixels[base + 23] = fan ? -breadth : breadth;
      return {
        sheet, base, phase, delay, duration, dx, dy, fan, heading,
        lane: kind ? 900 : lanes[id % lanes.length],
        away: Math.min(alongX, alongY),
      };
    });
  }

  function disperse(t: number) {
    const index = model.index!;
    const indices = index.array as Uint32Array;
    let n = 0;
    for (const { sheet, base, phase, delay, duration, dx, dy, heading, lane, away, fan } of paths) {
      const f = Math.min(1, Math.max(0, (t - delay) / duration));
      pixels[base + 20] = f;
      if (f === 1 || (state === 'leaving' && sheet === fallingSheet)) continue;
      const surface = f > 0 ? sheet.airborne : sheet.folded;
      indices.set(surface, n);
      n += surface.length;
      if (!f) continue;
      const free = smooth(0, 0.5, f);
      const go = away * (0.13 * f + 0.87 * f ** 2.05);
      const eddy = Math.sin(Math.PI * f) * 95 * Math.sin(phase * 1.3);
      const matrix = sheet.matrix;
      const flap = Math.sin(phase + 7 * f) * Math.sin(Math.PI * f);
      angles.set(
        free * (0.42 * Math.sin(phase * 0.8) + 0.3 * flap),
        free * 0.34 * flap,
        free * (fan ? 0.4 * Math.sin(phase) : (heading - Math.PI / 2) * 0.62 + 0.3 * Math.sin(phase * 1.1)),
        'ZXY'
      );
      matrix.makeRotationFromEuler(angles).scale(size.setScalar(1 + ((0.3 * lane) / 900) * f));
      anchor.set(sheet.pivot, sheet.center, 0);
      rotated.copy(anchor).applyMatrix4(matrix);
      matrix.setPosition(
        anchor.x - rotated.x + dx * go - dy * eddy,
        anchor.y - rotated.y + dy * go + dx * eddy,
        anchor.z - rotated.z + lane * smooth(0, 0.3, f)
      );
      matrix.toArray(pixels, base);
      pixels[base + 21] = free;
      pixels[base + 22] = flap;
    }
    texture.needsUpdate = true;
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
    model.setDrawRange(0, n);
  }

  // Steer in screen space. The brain is held still while the page scrolls
  // underneath, so both ends of the path are read again for every frame.
  function steer(u: number) {
    if (!leaf || !turn) return;
    const box = area.getBoundingClientRect();
    const rest = leaf.getBoundingClientRect();
    const to = {
      x: rest.left + rest.width / 2,
      y: rest.top + rest.height / 2,
      width: leaf.offsetWidth,
      height: leaf.offsetHeight,
      lean: parseFloat(getComputedStyle(leaf).rotate) || 0,
    };
    placeLeaf(u, origin, to, { width: turn.clientWidth, height: document.documentElement.clientHeight }, drop);
    const sx = width / box.width,
      sy = height / box.height;
    data.uLeafSize.value.set(drop.width, drop.height, drop.clear);
    data.uLeafBend.value.fromArray(drop.bend);
    data.uLeafCurl.value.set(drop.curl[0], drop.curl[1], drop.print);
    const pose = data.uLeafPose.value.makeScale(sx, sy, sx).multiply(drop.pose);
    pose.setPosition(
      (drop.x - box.left - box.width / 2) * sx,
      -(drop.y - box.top - box.height / 2) * sy,
      760
    );
    const frame = turn.getBoundingClientRect();
    const h = drop.lift;
    const spread = 1 + 0.08 * h;
    // Far from the page the shadow is broad and faint. In contact it is
    // the shadow that the resting sheet has in loose.css.
    shade.style.width = drop.width + 'px';
    shade.style.height = drop.height + 'px';
    shade.style.filter = `blur(${(6 + 30 * h).toFixed(1)}px)`;
    shade.style.setProperty('--fill', (drop.shade * mix(0.2, 0.1, Math.min(1, h * 1.6))).toFixed(3));
    const tilt = Math.cos(0.62 * h);
    shade.style.transform =
      `translate(${drop.x - frame.left - drop.width / 2 + 34 * h}px,${drop.y - frame.top - drop.height / 2 + 9 + 83 * h}px) ` +
      `rotate(${to.lean}deg) scale(${spread},${spread * tilt})`;
  }

  // Draw the loose sheet in a corner of the same buffer and copy it to a
  // small canvas above the page. One context and one shader serve both,
  // so the light and the color carry over without a seam.
  function paint() {
    const alone = state === 'leaving' && !landed && drop.clear === 1;
    held.visible = state === 'leaving' && !landed && !alone;
    volume.visible = state !== 'gone' && !covered;
    if (!alone || !turn) return;
    paper ??= overlay.getContext('2d');
    if (!paper) return;
    const unitX = (camera.right - camera.left) / canvas.width,
      unitY = (camera.top - camera.bottom) / canvas.height;
    const box = area.getBoundingClientRect();
    const pixel = (box.width / width) * unitX;
    const extent = Math.ceil((1.32 * Math.max(Math.hypot(origin.width, origin.height), 0.86 * Math.hypot(leaf!.offsetWidth, leaf!.offsetHeight))) / pixel);
    const w = Math.min(canvas.width, extent),
      h = Math.min(canvas.height, extent);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
      overlay.style.width = w * pixel + 'px';
      overlay.style.height = h * ((box.height / height) * unitY) + 'px';
    }
    const frame = turn.getBoundingClientRect();
    const snap = (x: number) => Math.round(x * devicePixelRatio) / devicePixelRatio;
    const left = snap(drop.x - frame.left - (w * pixel) / 2),
      top = snap(drop.y - frame.top - (h * (box.height / height) * unitY) / 2);
    const x = ((left + frame.left - box.left - box.width / 2) * width) / box.width,
      y = (-(top + frame.top - box.top - box.height / 2) * height) / box.height;
    lens.left = x;
    lens.right = x + w * unitX;
    lens.top = y;
    lens.bottom = y - h * unitY;
    lens.updateProjectionMatrix();
    renderer.setScissorTest(true);
    renderer.setScissor(0, 0, w, h);
    renderer.setViewport(0, 0, w, h);
    renderer.render(air, lens);
    paper.clearRect(0, 0, w, h);
    paper.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvas.width, canvas.height);
    overlay.style.transform = `translate(${left}px,${top}px)`;
    if (!overlay.isConnected) turn.append(shade, overlay);
  }

  function begin() {
    if (!leaf || !turn) return;
    armed = false;
    landed = false;
    flown = 0;
    calm = patience;
    breath = 1;
    prepare();
    const box = area.getBoundingClientRect();
    fallingSheet = sheets[utakPage];
    measure(box, fallingSheet);
    held.geometry = loose.geometry = fallingSheet.geometry;
    data.uCascade.value.set(1, fallingSheet.id, 2500);
    run('leaving');
    lie('falling');
  }
  function run(next: 'leaving' | 'gathering') {
    state = next;
    start = NaN;
    time = 0;
    paths = [];
    host.setAttribute('data-cascade', next);
    redraw();
  }
  function gather() {
    data.uCascade.value.set(1, -1, 2500);
    run('gathering');
  }
  function land() {
    if (landed) return;
    landed = true;
    lie('landed');
    shade.remove();
    clearTimeout(clearing);
    clearing = window.setTimeout(() => overlay.remove(), 260);
  }
  function rest(next: 'bound' | 'gone') {
    const moved = state !== next;
    state = next;
    paths = [];
    held.visible = false;
    data.uCascade.value.set(0, -1, 2500);
    if (next === 'bound') book.detach();
    volume.visible = next === 'bound';
    if (host.hasAttribute('data-cascade')) {
      host.removeAttribute('data-cascade');
      redraw();
    } else if (moved) request();
  }
  // Whatever was in the air is now where it belongs.
  function finish() {
    if (state === 'leaving') {
      land();
      overlay.remove();
    }
    if (state !== 'bound') rest('bound');
  }

  return {
    get active() {
      return state === 'leaving' || state === 'gathering';
    },
    get state() {
      return state;
    },
    /** Called with every change of the scroll position. */
    follow(progress: number) {
      const last = place;
      place = progress;
      if (state === 'bound') {
        if (armed && progress >= threshold) {
          // An anchor or the End key goes past without stopping here.
          if (canvas.hidden || (last < threshold && progress > 0.985 && performance.now() - pushed > 400)) {
            armed = false;
            lie('landed');
          } else begin();
        } else if (progress < 0.04) arm();
      } else if (state === 'gone' && progress < gatherAt) gather();
    },
    update(now: number) {
      if (state !== 'leaving' && state !== 'gathering') return;
      if (!paths.length) {
        paths = makePaths(fallingSheet);
        total = Math.max(fallTime, ...paths.map((p) => p.delay + p.duration));
      }
      // The clock stands still while nothing is drawn.
      if (Number.isNaN(start)) start = now - time * 1000;
      const step = (now - start) / 1000 - time;
      time += step;
      if (state === 'gathering') {
        const t = Math.min(1, time / gatherTime);
        if (t === 1) {
          rest('bound');
          return;
        }
        disperse(total * (1 - t) ** 2.2);
        request();
        return;
      }
      let still = false;
      if (!landed) {
        flown += step;
        const waits = !!leaf && flown > hover && leaf.getBoundingClientRect().top > innerHeight * 0.7;
        if (waits) flown = hover;
        // The reader turned back before the page came: the sheet goes home too.
        if (waits && time >= total && place < gatherAt) {
          landed = true;
          armed = true;
          overlay.remove();
          shade.remove();
          lie('waiting');
          gather();
          return;
        }
        // It breathes while it waits, so it does not look stuck. With nobody
        // scrolling the breath dies away, and nothing is drawn until they do.
        breath = Math.min(1, Math.max(0, breath + (time < calm ? step : -step)));
        still = waits && !breath && time >= calm;
        steer(Math.min(1, flown / fallTime + (waits ? 0.012 * breath * Math.sin(2 * time) : 0)));
        if (flown >= fallTime) land();
      }
      if (landed && (time >= total || covered)) {
        if (covered) {
          sleep();
          rest('bound');
        } else if (place < gatherAt) gather();
        else rest('gone');
        return;
      }
      if (!covered) disperse(time);
      if (still) start = NaN;
      else request();
    },
    paint,
    /** The page has covered the hero, or uncovered it. Returns true while a
     *  sheet above the page still needs the renderer. */
    cover(value: boolean) {
      covered = value;
      if (!value) return false;
      if (state === 'leaving' && !landed && time > 0.25) return true;
      finish();
      return false;
    },
    finish,
    dispose() {
      clearTimeout(clearing);
      overlay.remove();
      shade.remove();
      host.removeAttribute('data-cascade');
      lie();
      texture.dispose();
      data.uPrint.value.dispose();
    },
  };
}
