import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import chapter from './chapter.glsl?raw';
import vertexShader from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';
import { bindLeaves, bookmarks, height, width } from './geometry';
import type { Leaves } from './load-leaves';
import { loadPaperLight } from './paper-light';
import { makeSpreads } from './spread';
import { createLeafMotion } from './leaf-motion';
import paper from './paper.glsl?raw';
import riffle from './riffle.vert?raw';
import pull from './pull.glsl?raw';
import { paperUniforms } from './paper-spring';
import { sheetInteraction } from './sheet-interaction';
import { createArrival, type PaperEntry } from './arrival';
import assembly from './assembly.vert?raw';
import cascadeShader from './cascade.glsl?raw';
import cascadePrint from './cascade-print.glsl?raw';
import { cascadeUniforms, createCascade } from './cascade';

gsap.registerPlugin(ScrollTrigger);

// Reproduce the live camera and the exact crease on the destination.
// Only numbers cross the document boundary. No pixels are transferred.
export interface PaperPose {
  index: number;
  box: number[];
  open: number[];
  light: number[];
  model: number[];
  scroll: number;
  lift: number;
  markers: number;
  compact: boolean;
}

export interface Sculpture {
  pose: (index: number) => PaperPose | undefined;
  select: (index: number, expand?: boolean) => void;
  visible: (value: boolean) => void;
  destroy: () => void;
}

export async function mount(
  host: HTMLElement,
  initial: number,
  context: WebGL2RenderingContext,
  onFailure: () => void,
  leaves: Promise<Leaves>,
  entry?: PaperEntry
): Promise<Sculpture> {
  const canvas = host.querySelector('canvas')!;
  const area = canvas.parentElement!;
  const loader = new TextureLoader();
  const renderer = new WebGLRenderer({ canvas, context, alpha: true });
  // Cutting the paper takes longer than fetching the pictures. Let the
  // outlines have the connection first, then load and upload the pictures
  // during the cut, so the first draw does not wait for either.
  async function pictures() {
    await (await leaves).relief;
    const [film, stock] = await Promise.all([loader.loadAsync('/art/leap.webp'), loadPaperLight(loader)]);
    for (const texture of [film, ...stock.textures]) renderer.initTexture(texture);
    return { film, stock };
  }
  const assets = Promise.all([leaves.then(({ cuts }) => cuts), pictures()]);
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 2400);
  camera.position.z = 1300;
  const scene = new Scene();
  const flying = () => !!entry && !entry.signal.aborted && !scrollY && initial === 0;
  const look = (flies: boolean) => ({
    defines: flies ? { HOME: 1, ASSEMBLY: 1 } : { HOME: 1 },
    vertexShader: [chapter, paper, pull, riffle, assembly, cascadeShader, vertexShader].join('\n'),
    fragmentShader: [cascadePrint, fragmentShader].join('\n'),
    side: DoubleSide,
  });
  // The driver links the shaders on its own threads while the outlines
  // arrive. The real material below has the same source and joins it.
  const speck = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3));
  const early = new Mesh(speck, new ShaderMaterial(look(flying())));
  scene.add(early);
  renderer.compile(scene, camera);
  scene.remove(early);
  const [cuts, { film, stock }] = await assets;
  entry?.step();
  const { compact } = cuts;
  const motion = {
    x: 0,
    y: 0,
    scroll: 0,
    spread: 0,
    markers: 0,
    first: +(initial === 0),
    music: +(initial === 1),
    attention: +(initial === 2),
  };
  const open = new Vector3();
  const light = new Vector2();
  const { texture: spreads, measure } = makeSpreads();
  const uniforms = {
    uSpreads: { value: spreads },
    uOpen: { value: open },
    uChapters: { value: new Vector3(...bookmarks) },
    uScroll: { value: 0 },
    uLight: { value: light },
    uFilm: { value: film },
    ...stock.uniforms,
    uLift: { value: 0 },
    uMarkers: { value: 0 },
  };
  // The settled sculpture must have the same cuts whether it was flown
  // in, restored from a chapter or opened directly at a bookmark.
  const sheets = bindLeaves(cuts);
  const geometry = sheets.model;
  const pages = createLeafMotion(sheets, uniforms, request, measure);
  const arrival =
    entry && flying()
      ? createArrival(entry, host, canvas, sheets, request, settle)
      : undefined;
  if (!arrival) entry?.abort();
  let queue: WebGLSync | null = null;
  let primed = false,
    departing = false,
    cleared = false,
    linked = false,
    warmed = false;
  const data = paperUniforms();
  const flights = cascadeUniforms(sheets.sheets);
  const material = new ShaderMaterial({
    uniforms: { ...uniforms, ...pages.uniforms, ...data, ...flights, ...arrival?.uniforms, uInserts: { value: sheets.inserts } },
    ...look(!!arrival),
  });
  const volume = new Mesh(geometry, material);
  scene.add(volume);
  // Drawing before the link is done would hold up the whole page.
  void renderer.compileAsync(scene, camera).then(() => {
    early.material.dispose();
    linked = true;
    entry?.step();
    request();
  });
  let active = true,
    disposed = false,
    failed = false,
    dirty = false,
    frame = 0;
  let paperPoint: { x: number; y: number } | undefined;
  let shiftMusic = 0,
    shiftAttention = 0;
  const abort = new AbortController();
  const signal = abort.signal;
  const hand = sheetInteraction({
    host,
    area,
    book: sheets,
    renderer,
    camera,
    scene,
    volume,
    data,
    signal,
    request,
    ready: () =>
      !disposed &&
      active &&
      !arrival?.active &&
      !canvas.hidden &&
      !context.isContextLost() &&
      motion.scroll < 0.04,
    onChange: () => {
      if (disposed) return;
      pages.stop();
      paperPoint = undefined;
      resize();
    },
  });
  const cascade = createCascade({
    host,
    area,
    book: sheets,
    renderer,
    camera,
    scene,
    volume,
    data: flights,
    request,
    redraw: settle,
    sleep: () => (active = false),
    signal,
  });
  renderer.debug.onShaderError = (gl, _program, vert, frag) => {
    failed = true;
    console.warn('Sculpture material', gl.getShaderInfoLog(vert), gl.getShaderInfoLog(frag));
  };

  // GSAP updates can arrive just before a queued paint. Keep the next
  // callback available so the following tick can use that frame too.
  // Once the motion stops, the last check does no work on the GPU.
  function paintIfNeeded() {
    if (dirty) render();
    else frame = 0;
  }
  function render() {
    frame = 0;
    dirty = false;
    if (disposed || !linked || !active || document.hidden || context.isContextLost()) return;
    frame = requestAnimationFrame(paintIfNeeded);
    if (queue) {
      // On a slow device let the submitted frame finish instead of
      // accumulating stale positions behind the animation clock.
      if (context.clientWaitSync(queue, 0, 0) === context.TIMEOUT_EXPIRED) {
        request();
        return;
      }
      context.deleteSync(queue);
      queue = null;
    }
    // The GPU has finished its hidden frame. Let the note leave before
    // uncovering the canvas, without drawing while we wait for CSS.
    if (arrival?.active && primed && !cleared) {
      if (!departing) {
        departing = true;
        entry?.step();
        const resume = () => {
          cleared = true;
          if (arrival.active) request();
        };
        void arrival.depart().then(resume, resume);
      }
      return;
    }
    hand.update();
    open.set(motion.first, motion.music, motion.attention);
    if (hand.bookmark) open.multiplyScalar(1 - 0.96 * data.uPull.value.z);
    light.set(motion.x, motion.y);
    uniforms.uScroll.value = motion.scroll;
    uniforms.uLift.value = motion.spread;
    uniforms.uMarkers.value = motion.markers * (1 - Math.min(1, motion.scroll * 8));
    if (arrival?.active) arrival.update();
    else pages.update(motion.scroll);
    // The paper projects toward the viewer. Move the binding with the
    // tilt so the near edges travel further than the back of the book. The
    // outline lies on the midline of the brain, some way behind the pivot.
    volume.rotation.set(motion.y * 0.047 + motion.scroll * 0.08, motion.x * 0.088, 0);
    volume.position.x = shiftMusic * motion.music + shiftAttention * motion.attention + motion.x * 28.5;
    volume.position.y = -12 * motion.y - motion.scroll * 18;
    volume.updateMatrixWorld();
    // The last step of a flight fits the canvas and draws again by itself.
    const step = cascade.state;
    cascade.update(performance.now());
    if (step !== cascade.state) return;
    cascade.paint();
    renderer.render(scene, camera);
    if (!canvas.hidden) queue = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (failed) {
      onFailure();
      return;
    }
    if (canvas.hidden) {
      // The first draw only queues shader compilation on some drivers.
      // Keep the note in view until the GPU has finished that frame.
      if (arrival?.active && !primed) {
        primed = true;
        queue = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
        context.flush();
        request();
        return;
      }
      canvas.hidden = false;
      area.querySelector('picture')?.remove();
      host.dataset.renderer = 'three';
      if (arrival?.active) arrival.start();
    }
    if (!warmed && !arrival?.active) {
      warmed = true;
      hand.warm();
    }
  }
  function request() {
    if (!active || disposed || document.hidden) return;
    dirty = true;
    if (!frame) frame = requestAnimationFrame(paintIfNeeded);
  }
  function settle() {
    if (disposed || failed || context.isContextLost()) return;
    // A skip while the driver starts has already shown the static
    // sculpture. Leave it visible until the first draw is ready.
    if (canvas.hidden && (queue || !linked)) {
      resize();
      return;
    }
    if (queue) {
      context.deleteSync(queue);
      queue = null;
    }
    resize();
    // Resizing a WebGL canvas clears it. Redraw the gathered mesh now,
    // before the browser can present a black frame.
    if (frame) cancelAnimationFrame(frame);
    render();
  }
  function resize() {
    const box = area.getBoundingClientRect();
    if (arrival?.active) {
      // A resize discards the previous framebuffer, even mid-flight.
      // Submit its replacement before the browser can paint the new box.
      if (arrival.size(renderer, box, compact) && !canvas.hidden) {
        if (queue) {
          context.deleteSync(queue);
          queue = null;
        }
        if (frame) cancelAnimationFrame(frame);
        render();
      }
      return;
    }
    const dpr = Math.min(
      Math.max(compact ? 1.4 : 1, devicePixelRatio),
      compact ? 1.55 : 2,
      (compact ? 1250 : 2180) / box.width
    );
    const w = Math.round(box.width * dpr),
      h = Math.round(box.height * dpr);
    // While a sheet is loose, extend the same camera into the margins.
    // Align the original drawing buffer to whole device pixels so the
    // bound pages do not jump when the surface leaves the crop.
    const bounds = host.getBoundingClientRect();
    const wide = hand.active || cascade.active;
    const left = wide ? Math.ceil(((box.left - bounds.left) * w) / box.width) : 0;
    const top = wide ? Math.ceil((box.top * h) / box.height) : 0;
    const nx = wide ? Math.ceil((bounds.width * w) / box.width) : w;
    const ny = wide ? Math.ceil((bounds.bottom * h) / box.height) : h;
    camera.left = -width * (0.5 + left / w);
    camera.right = camera.left + (width * nx) / w;
    camera.top = height * (0.5 + top / h);
    camera.bottom = camera.top - (height * ny) / h;
    camera.updateProjectionMatrix();
    if (wide) {
      canvas.style.setProperty('--stage-x', (-left * box.width) / w + 'px');
      canvas.style.setProperty('--stage-y', (-top * box.height) / h + 'px');
      canvas.style.setProperty('--stage-w', (nx * box.width) / w + 'px');
      canvas.style.setProperty('--stage-h', (ny * box.height) / h + 'px');
    } else {
      for (const key of ['x', 'y', 'w', 'h']) canvas.style.removeProperty('--stage-' + key);
    }
    if (canvas.width !== nx || canvas.height !== ny) {
      // A size change invalidates a visible frame. The hidden frame's
      // fence guards shader startup independently of the buffer size.
      if (queue && !canvas.hidden) {
        context.deleteSync(queue);
        queue = null;
      }
      renderer.setSize(nx, ny, false);
    }
    const style = getComputedStyle(area);
    const offset = (property: string) => {
      const center = parseFloat(style.getPropertyValue(property));
      if (!Number.isFinite(center)) return 0;
      return width * ((innerWidth * 0.51 - box.x) / box.width - center / 100);
    };
    shiftMusic = offset('--music-center');
    shiftAttention = offset('--attention-center');
    request();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(area);
  observer.observe(host);
  resize();

  const trigger = ScrollTrigger.create({
    trigger: host,
    // The hero is held in place, so measure from the top of the page.
    start: 0,
    end: () => '+=' + host.offsetHeight * 0.88,
    invalidateOnRefresh: true,
    onRefresh: (e) => {
      motion.scroll = e.progress;
      request();
    },
    onUpdate: (e) => {
      motion.scroll = e.progress;
      if (motion.scroll > 0.04) {
        hand.reset();
        paperPoint = undefined;
        pages.close();
      }
      cascade.follow(motion.scroll);
      request();
    },
  });
  cascade.follow(motion.scroll);
  const moveX = gsap.quickTo(motion, 'x', { duration: 0.62, ease: 'power3.out', onUpdate: request });
  const moveY = gsap.quickTo(motion, 'y', { duration: 0.62, ease: 'power3.out', onUpdate: request });
  let lastX = 0,
    lastY = 0;
  let showing = false;
  function mark(value: boolean) {
    if (value === showing) return;
    showing = value;
    gsap.to(motion, {
      markers: +value,
      duration: 0.23,
      ease: 'power2.out',
      overwrite: 'auto',
      onUpdate: request,
    });
  }
  function point(e: PointerEvent) {
    if (!active || !e.isPrimary || arrival?.active || (hand.captured && e.type !== 'pointerdown'))
      return;
    // A new finger has no incoming velocity. Don't use the vector
    // from the previous tap (or the corner of the window) as a swipe.
    const touch = e.pointerType === 'touch';
    const landing = touch && e.type === 'pointerdown';
    const dx = landing ? 0 : e.clientX - lastX;
    const dy = landing ? 0 : e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const target = e.target as Element;
    let distance = Infinity;
    paperPoint = undefined;
    if (motion.scroll > 0.04 || target.closest('.masthead,.introduction,.subjects')) {
      pages.close();
    } else if (target.closest('[data-plate]')) {
      distance = 0;
      pages.close();
    } else {
      const box = area.getBoundingClientRect();
      const x = ((e.clientX - box.left) * width) / box.width;
      const y = ((e.clientY - box.top) * height) / box.height;
      distance = pages.hover(x, y, dx, dy, volume.matrixWorld);
      if (!touch) paperPoint = { x, y };
    }
    if (touch) return;
    host.toggleAttribute('data-over-sheet', distance < 15 && !target.closest('[data-plate]'));
    mark(distance < 30);
    // Ease out of the broad tilt before the pointer reaches a cut, so
    // a stationary fingertip or cursor can pick out a single leaflet.
    const t = Math.max(0, Math.min(1, (distance - 15) / 80));
    const gain = 0.14 + 0.86 * t * t * (3 - 2 * t);
    moveX(((e.clientX / innerWidth) * 2 - 1) * gain);
    moveY(((e.clientY / innerHeight) * 2 - 1) * gain);
  }
  function leave() {
    host.removeAttribute('data-over-sheet');
    if (hand.captured) return;
    paperPoint = undefined;
    mark(false);
    pages.close();
    moveX(0);
    moveY(0);
  }
  const header = document.querySelector<HTMLElement>('.masthead');
  for (const region of [host, header]) {
    if (!region) continue;
    region.addEventListener('pointermove', point, { passive: true, signal });
    region.addEventListener('pointerdown', point, { passive: true, signal });
    region.addEventListener(
      'pointerleave',
      (e) => {
        const next = e.relatedTarget;
        if (next instanceof Node && (host.contains(next) || header?.contains(next))) return;
        if (e.pointerType !== 'touch') leave();
      },
      { signal }
    );
    region.addEventListener('pointercancel', leave, { signal });
  }
  host.addEventListener(
    'pointerup',
    (e) => {
      if (e.pointerType !== 'mouse') pages.release();
    },
    { passive: true, signal }
  );
  window.addEventListener('blur', leave, { signal });
  canvas.addEventListener('webglcontextlost', onFailure, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        hand.reset();
        pages.stop();
        // A tab hidden before its first draw still owes the visitor a flight.
        if (!canvas.hidden) arrival?.stop();
        cascade.finish();
      } else request();
    },
    { signal }
  );

  return {
    select(index, expand = false) {
      arrival?.stop();
      hand.reset();
      pages.close();
      gsap.to(motion, {
        spread: +(index === 0 && expand),
        first: +(index === 0),
        music: +(index === 1),
        attention: +(index === 2),
        duration: expand ? 0.64 : 0.5,
        ease: 'power1.inOut',
        overwrite: 'auto',
        onUpdate: request,
        onComplete() {
          // A closing spread can put a different fold under a still pointer.
          if (paperPoint && active && motion.scroll < 0.04) {
            pages.hover(paperPoint.x, paperPoint.y, 0, 0, volume.matrixWorld);
          }
        },
      });
    },
    pose(index) {
      if (disposed || !active || canvas.hidden || context.isContextLost()) return;
      const { left, top, width, height } = area.getBoundingClientRect();
      return {
        index,
        box: [left, top, width, height],
        open: open.toArray(),
        light: light.toArray(),
        model: volume.matrixWorld.toArray(),
        scroll: uniforms.uScroll.value,
        compact,
        lift: uniforms.uLift.value,
        markers: uniforms.uMarkers.value,
      };
    },
    visible(value) {
      // A sheet that is already in the air over the page lands first.
      if (cascade.cover(!value)) return;
      if (active && !value) {
        hand.reset();
        pages.stop();
        arrival?.stop();
      }
      active = value;
      if (active) {
        request();
      }
    },
    destroy() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      abort.abort();
      observer.disconnect();
      trigger.kill();
      arrival?.dispose();
      hand.dispose();
      cascade.dispose();
      pages.dispose();
      gsap.killTweensOf(motion);
      sheets.dispose();
      material.dispose();
      [film, spreads, ...stock.textures].forEach((t: Texture) => t.dispose());
      if (queue) context.deleteSync(queue);
      renderer.dispose();
      canvas.hidden = true;
    },
  };
}
