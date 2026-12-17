import {
  DoubleSide, Mesh, OrthographicCamera, Scene, ShaderMaterial, TextureLoader,
  Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import vertexShader from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';
import { bookmarks, height, width, makeLeaves } from './geometry';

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
  const uniforms = {
    uOpen: { value: open }, uChapters: { value: new Vector3(...bookmarks) },
    uScroll: { value: 0 }, uLight: { value: light },
    uPaper: { value: paper }, uFilm: { value: film },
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

  // Only schedule frames for change. A reader who pauses pays for no GL loop.
  function render() {
    frame = 0;
    if (disposed || !active || document.hidden || context.isContextLost()) return;
    open.set(motion.speech, motion.music, motion.attention);
    light.set(motion.x, motion.y);
    uniforms.uScroll.value = motion.scroll;
    volume.rotation.set(motion.y * .023 + motion.scroll * .08, motion.x * .042, 0);
    volume.position.x = shiftMusic * motion.music + shiftAttention * motion.attention - motion.x * 7;
    volume.position.y = 3 * motion.y - motion.scroll * 18;
    renderer.render(scene, camera);
    if (failed) { onFailure(); return; }
    if (canvas.hidden) {
      canvas.hidden = false;
      still.style.visibility = 'hidden';
      host.dataset.renderer = 'three';
    }
  }
  function request() {
    if (!frame && active && !disposed && !document.hidden) frame = requestAnimationFrame(render);
  }
  function resize() {
    const box = area.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, compact ? 1.55 : 2, (compact ? 1250 : 2180) / box.width);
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
    onUpdate: (e) => { motion.scroll = e.progress; request(); },
  });
  const moveX = gsap.quickTo(motion, 'x', { duration: .62, ease: 'power3.out', onUpdate: request });
  const moveY = gsap.quickTo(motion, 'y', { duration: .62, ease: 'power3.out', onUpdate: request });
  host.addEventListener('pointermove', (e) => {
    if (!active || e.pointerType !== 'mouse') return;
    moveX(e.clientX / innerWidth * 2 - 1);
    moveY(e.clientY / innerHeight * 2 - 1);
  }, { passive: true, signal });
  host.addEventListener('pointerleave', () => { moveX(0); moveY(0); }, { signal });
  canvas.addEventListener('webglcontextlost', onFailure, { signal });
  document.addEventListener('visibilitychange', request, { signal });

  return {
    select(index) {
      gsap.to(motion, { speech: +(index === 0), music: +(index === 1), attention: +(index === 2),
        duration: .78, ease: 'power2.inOut', overwrite: 'auto', onUpdate: request,
      });
    },
    visible(value) {
      active = value;
      if (active) request();
    },
    destroy() {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      abort.abort();
      observer.disconnect();
      trigger.kill();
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
