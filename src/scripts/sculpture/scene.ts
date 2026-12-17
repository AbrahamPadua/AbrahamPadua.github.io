import {
  DoubleSide, Mesh, OrthographicCamera, Scene, ShaderMaterial, TextureLoader,
  Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import vertexShader from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';
import { bookmarks, height, width, makeLeaves, makePicker } from './geometry';
import { createLeafMotion } from './leaf-motion';

gsap.registerPlugin(ScrollTrigger);

export interface Sculpture {
  select: (index: number) => void;
  visible: (value: boolean) => void;
  destroy: () => void;
}

export async function mount(
  host: HTMLElement, initial: number, context: WebGL2RenderingContext, onFailure: () => void,
): Promise<Sculpture> {
  const canvas = host.querySelector('canvas')!;
  const area = canvas.parentElement!;
  const still = area.querySelector('picture')!;
  const loader = new TextureLoader();
  const compact = innerWidth < 768 || (navigator.hardwareConcurrency || 4) < 5;
  const [table, paper, film] = await Promise.all([
    fetch('/art/relief.bin').then(res => {
      if (!res.ok) throw Error('Page measurements unavailable');
      return res.arrayBuffer();
    }),
    loader.loadAsync('/art/paper.webp'),
    loader.loadAsync('/art/leap.webp'),
  ]);
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: !compact });
  const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 2400);
  camera.position.z = 1300;
  const scene = new Scene();
  const motion = {
    x: 0, y: 0, scroll: 0,
    speech: +(initial === 0), music: +(initial === 1), attention: +(initial === 2),
  };
  const open = new Vector3();
  const light = new Vector2();
  const pick = makePicker(table);
  const pages = createLeafMotion(request, compact);
  const uniforms = {
    uOpen: { value: open }, uChapters: { value: new Vector3(...bookmarks) },
    uScroll: { value: 0 }, uLight: { value: light },
    uPaper: { value: paper }, uFilm: { value: film },
    uBends: { value: pages.field }, uTouch: { value: .3 },
  };
  const geometry = makeLeaves(table, compact);
  const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, side: DoubleSide });
  const volume = new Mesh(geometry, material);
  scene.add(volume);
  let active = true, disposed = false, failed = false, frame = 0;
  let shiftMusic = 0, shiftAttention = 0;
  const abort = new AbortController();
  const signal = abort.signal;
  renderer.debug.onShaderError = (gl, _program, vert, frag) => {
    failed = true;
    console.warn('Sculpture material', gl.getShaderInfoLog(vert), gl.getShaderInfoLog(frag));
  };

  // After the arrival wave and pointer gestures have settled there is no
  // idle GL loop. Offscreen or background tabs don't draw.
  function render() {
    frame = 0;
    if (disposed || !active || document.hidden || context.isContextLost()) return;
    open.set(motion.speech, motion.music, motion.attention);
    light.set(motion.x, motion.y);
    uniforms.uScroll.value = motion.scroll;
    uniforms.uTouch.value = pages.update(motion.scroll);
    volume.rotation.set(motion.y * .023 + motion.scroll * .08, motion.x * .042, 0);
    volume.position.x = shiftMusic * motion.music + shiftAttention * motion.attention - motion.x * 7;
    volume.position.y = 3 * motion.y - motion.scroll * 18;
    renderer.render(scene, camera);
    if (failed) { onFailure(); return; }
    if (canvas.hidden) {
      canvas.hidden = false;
      still.style.visibility = 'hidden';
      host.dataset.renderer = 'three';
      if (motion.scroll < .03) pages.play();
    }
  }
  function request() {
    if (!frame && active && !disposed && !document.hidden) frame = requestAnimationFrame(render);
  }
  function resize() {
    const box = area.getBoundingClientRect();
    const dpr = Math.min(Math.max(compact ? 1.4 : 1, devicePixelRatio), compact ? 1.55 : 2,
      (compact ? 1250 : 2180) / box.width);
    renderer.setSize(Math.round(box.width * dpr), Math.round(box.height * dpr), false);
    const center = (innerWidth * .51 - box.x) * width / box.width;
    const closeUp = innerWidth / box.width < .78;
    shiftMusic = closeUp ? center - 773 : 0;
    shiftAttention = closeUp ? center - 1062 : 0;
    request();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(area);
  resize();

  const trigger = ScrollTrigger.create({
    trigger: host, start: () => 'top top+=' + host.offsetTop,
    end: () => '+=' + host.offsetHeight * .88, invalidateOnRefresh: true,
    onRefresh: (e) => { motion.scroll = e.progress; request(); },
    onUpdate: (e) => {
      motion.scroll = e.progress;
      if (motion.scroll > .04) pages.close();
      request();
    },
  });
  const moveX = gsap.quickTo(motion, 'x', { duration: .62, ease: 'power3.out', onUpdate: request });
  const moveY = gsap.quickTo(motion, 'y', { duration: .62, ease: 'power3.out', onUpdate: request });
  let lastX = 0;
  function point(e: PointerEvent) {
    if (!active || !e.isPrimary) return;
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      moveX(e.clientX / innerWidth * 2 - 1);
      moveY(e.clientY / innerHeight * 2 - 1);
    }
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    if (motion.scroll > .04 || (e.target as Element).closest('.introduction,.subjects')) {
      pages.close();
      return;
    }
    const box = area.getBoundingClientRect();
    let x = (e.clientX - box.left) * width / box.width - volume.position.x;
    const y = (e.clientY - box.top) * height / box.height + volume.position.y;
    // Allow for the width of an open plate without including the hover
    // displacement itself. There is a little hysteresis along the cut edge.
    x -= motion.speech * 22 * Math.tanh((x - 429) / 46);
    x -= motion.music * (54 + 90 * Math.tanh((x - 775) / 124));
    x -= motion.attention * (58 + 98 * Math.tanh((x - 1062) / 142));
    const hit = pick(x, y, pages.hovering ? 23 : 0);
    if (hit) {
      const sign = dx === 0 ? (x < width / 2 ? 1 : -1) : Math.sign(dx);
      pages.hover(hit, sign);
    } else if (pages.hovering) {
      pages.close();
      pages.play(dx < 0 ? -1 : 1, .76);
    }
  }
  host.addEventListener('pointermove', point, { passive: true, signal });
  host.addEventListener('pointerdown', point, { passive: true, signal });
  host.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') pages.release();
  }, { passive: true, signal });
  function leave() { pages.close(); moveX(0); moveY(0); }
  host.addEventListener('pointerleave', e => {
    if (e.pointerType !== 'touch') leave();
  }, { signal });
  host.addEventListener('pointercancel', leave, { signal });
  window.addEventListener('blur', leave, { signal });
  canvas.addEventListener('webglcontextlost', onFailure, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pages.stop();
    else request();
  }, { signal });

  return {
    select(index) {
      pages.close();
      gsap.to(motion, { speech: +(index === 0), music: +(index === 1), attention: +(index === 2),
        duration: .78, ease: 'power2.inOut', overwrite: 'auto', onUpdate: request,
      });
    },
    visible(value) {
      if (active && !value) pages.stop();
      active = value;
      if (active) {
        if (!canvas.hidden && motion.scroll < .03) pages.play();
        request();
      }
    },
    destroy() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      abort.abort();
      observer.disconnect();
      trigger.kill();
      pages.dispose();
      gsap.killTweensOf(motion);
      geometry.dispose();
      material.dispose();
      [paper, film].forEach((t: Texture) => t.dispose());
      renderer.dispose();
      canvas.hidden = true;
      still.style.visibility = '';
    },
  };
}
