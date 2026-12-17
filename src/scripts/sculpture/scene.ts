import {
  DoubleSide, Mesh, OrthographicCamera, Scene, ShaderMaterial, TextureLoader,
  Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import chapter from './chapter.glsl?raw';
import vertexShader from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';
import { bookmarks, height, width, makeLeaves } from './geometry';
import { createLeafMotion } from './leaf-motion';

gsap.registerPlugin(ScrollTrigger);

export interface Sculpture {
  select: (index: number, expand?: boolean) => void;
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
  const [table, edges, paper, film] = await Promise.all([
    fetch('/art/relief.bin').then(res => {
      if (!res.ok) throw Error('Page measurements unavailable');
      return res.arrayBuffer();
    }),
    fetch('/art/edges.bin').then(res => {
      if (!res.ok) throw Error('Missing paper curves');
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
    x: 0, y: 0, scroll: 0, spread: 0, markers: 0,
    speech: +(initial === 0), music: +(initial === 1), attention: +(initial === 2),
  };
  const open = new Vector3();
  const light = new Vector2();
  const uniforms = {
    uOpen: { value: open }, uChapters: { value: new Vector3(...bookmarks) },
    uScroll: { value: 0 }, uLight: { value: light },
    uPaper: { value: paper }, uFilm: { value: film },
    uSpeech: { value: 0 }, uMarkers: { value: 0 },
  };
  const geometry = makeLeaves(table, compact);
  const material = new ShaderMaterial({ uniforms, vertexShader: chapter+'\n'+vertexShader, fragmentShader, side: DoubleSide });
  const volume = new Mesh(geometry, material);
  scene.add(volume);
  const pages = createLeafMotion(table, edges, compact, uniforms, request);
  volume.add(pages.ribbons);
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
    uniforms.uSpeech.value = motion.spread;
    uniforms.uMarkers.value = motion.markers * (1-Math.min(1,motion.scroll*8));
    pages.update(motion.scroll);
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
    const style = getComputedStyle(area);
    const offset = (property: string) => {
      const center = parseFloat(style.getPropertyValue(property));
      if (!Number.isFinite(center)) return 0;
      return width * ((innerWidth * .51 - box.x) / box.width - center / 100);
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
  let lastX = 0, lastY = 0;
  let showing = false;
  function mark(value: boolean) {
    if (value===showing) return;
    showing=value;
    gsap.to(motion,{markers:+value,duration:.23,ease:'power2.out',overwrite:'auto',onUpdate:request});
  }
  function point(e: PointerEvent) {
    if (!active || !e.isPrimary) return;
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      moveX(e.clientX / innerWidth * 2 - 1);
      moveY(e.clientY / innerHeight * 2 - 1);
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    if (motion.scroll > .04 || (e.target as Element).closest('.introduction,.subjects')) {
      mark(false);
      pages.close();
      return;
    }
    const box = area.getBoundingClientRect();
    const x = (e.clientX - box.left) * width / box.width - volume.position.x - motion.x*9;
    const y = (e.clientY - box.top) * height / box.height + volume.position.y - motion.y*4;
    if (e.pointerType !== 'touch') {
      mark(Math.hypot((x-780)/652,(y-467)/446)<1.03);
    }
    if ((e.target as Element).closest('[data-plate]')) {
      pages.close();
      return;
    }
    // Coarse inverse for the hit grid. The vertex shader tests actual
    // projected distance, including the displacement of each chapter.
    let restX = x - motion.speech * (22+49*motion.spread) * Math.tanh((x - 429) / 54);
    restX -= motion.music * (54 + 85 * Math.tanh((x - 775) / 130));
    restX -= motion.attention * (52 + 93 * Math.tanh((x - 1062) / 156));
    pages.hover(x, y, restX, y, dx, dy);
  }
  host.addEventListener('pointermove', point, { passive: true, signal });
  host.addEventListener('pointerdown', point, { passive: true, signal });
  host.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') pages.release();
  }, { passive: true, signal });
  function leave() { mark(false); pages.close(); moveX(0); moveY(0); }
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
    select(index, expand = false) {
      pages.close();
      gsap.to(motion, { spread: +(index===0 && expand), speech: +(index === 0), music: +(index === 1), attention: +(index === 2),
        duration: expand ? .58 : .72, ease: 'power2.inOut', overwrite: 'auto', onUpdate: request,
      });
    },
    visible(value) {
      if (active && !value) pages.stop();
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
