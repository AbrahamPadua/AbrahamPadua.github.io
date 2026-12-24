import {
  DoubleSide,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import { gsap } from 'gsap';
import type { Print } from '../receive-paper';
import { paperContext } from './context';
import type { PaperPose } from './scene';
import { bindLeaves, bookmarks } from './geometry';
import { loadLeaves } from './load-leaves';
import { loadPaperLight } from './paper-light';
import { makeSpreads } from './spread';
import { makePoses } from './pieces';
import paper from './paper.glsl?raw';
import chapter from './chapter.glsl?raw';
import deformation from './unfold.vert?raw';
import leaves from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';

export async function unfold(
  canvas: HTMLCanvasElement,
  pose: PaperPose,
  print: Print,
  finish: () => void,
  reverse = false
) {
  const loader = new TextureLoader();
  const { index, box, compact } = pose;
  const [cuts, film, stock] = await Promise.all([
    loadLeaves(compact).cuts,
    loader.loadAsync('/art/leap.webp'),
    loadPaperLight(loader),
  ]);
  const frame = canvas.getBoundingClientRect();
  const { left, top, width, height, first, count, aspect } = print;
  if (!frame.width || !width || top > frame.bottom) throw Error('Offscreen print');
  const target = new Vector4(left, top - frame.top, width, height);
  const plate = new Vector4(box[0], box[1] - frame.top, box[2], box[3]);
  const cut = bookmarks[index];
  const context = paperContext(canvas, false);
  if (!context) throw Error('WebGL2 unavailable');
  const book = bindLeaves(cuts, cut);
  const { model, sheets: pieces, frontCount } = book;
  const poses = makePoses(pieces, cut);
  const { texture: spreads } = makeSpreads();
  const renderer = new WebGLRenderer({ canvas, context, alpha: false });
  const ratio = Math.min(
    Math.max(devicePixelRatio, compact ? 1.35 : 1),
    2,
    (compact ? 1250 : 2180) / Math.max(frame.width, frame.height)
  );
  const fullWidth = Math.round(frame.width * ratio);
  const fullHeight = Math.round(frame.height * ratio);
  renderer.setSize(fullWidth, fullHeight, false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2400);
  camera.position.z = 1300;
  const uniforms = {
    uSpreads: { value: spreads },
    uInserts: { value: book.inserts },
    uFilm: { value: film },
    ...stock.uniforms,
    uOpen: { value: new Vector3().fromArray(pose.open) },
    uChapters: { value: new Vector3(...bookmarks) },
    uLight: { value: new Vector2().fromArray(pose.light) },
    uScroll: { value: pose.scroll },
    uMarkers: { value: pose.markers },
    uLift: { value: pose.lift },
    uCut: { value: cut },
    uPoses: { value: poses.texture },
    uViewport: { value: new Vector2(frame.width, frame.height) },
    uPlate: { value: plate },
    uTarget: { value: target },
    uFilmGrid: { value: new Vector2(first, count) },
    uFilmAspect: { value: aspect },
    uPageColor: {
      value:
        index === 1
          ? new Vector3(238, 237, 240).divideScalar(255)
          : new Vector3(245, 244, 240).divideScalar(255),
    },
    uUnroll: { value: 0 },
    uWhite: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    defines: { UNFOLD: 1 },
    side: DoubleSide,
    vertexShader: [chapter, paper, deformation, leaves].join('\n'),
    fragmentShader,
  });
  const brain = new Mesh(model, material);
  brain.matrixAutoUpdate = false;
  brain.matrix.fromArray(pose.model);
  brain.frustumCulled = false;
  scene.add(brain);
  const boundCount = model.drawRange.count;
  const phase = { open: +reverse, unroll: +reverse, white: +reverse };
  const start = uniforms.uOpen.value.clone();
  const end = new Vector3(+(index === 0), +(index === 1), +(index === 2));
  // Avoid a queue of obsolete frames on slower GPUs. Always submit the
  // exact ink and paper endpoints, even if intermediate frames are busy.
  const gl = context;
  let fence: WebGLSync | null = null;
  let previous = -1;
  let slowFrames = 0;
  let scaled = false;
  function draw() {
    const step = phase.unroll + phase.white;
    if (fence) {
      if (
        step !== 0 &&
        step !== 1 &&
        step !== 2 &&
        Math.abs(step - previous) < 0.075 &&
        gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED
      )
        return;
      gl.deleteSync(fence);
    }
    previous = step;
    // Reduce fill cost only after measuring consecutive slow frames.
    // The complete 3D geometry stays intact. Both the seam and the
    // registered print must land at the original pixel density.
    const moving = phase.unroll > 0 && phase.unroll < 1;
    const downsample = moving && slowFrames >= 2 && fullWidth * fullHeight > 800_000;
    if (scaled !== downsample) {
      scaled = downsample;
      const scale = scaled ? Math.max(0.62, Math.sqrt(650_000 / (fullWidth * fullHeight))) : 1;
      renderer.setSize(Math.round(fullWidth * scale), Math.round(fullHeight * scale), false);
    }
    uniforms.uOpen.value.lerpVectors(start, end, phase.open);
    uniforms.uLift.value = pose.lift + (end.x - pose.lift) * phase.open;
    uniforms.uMarkers.value = pose.markers * (1 - phase.open);
    uniforms.uUnroll.value = phase.unroll;
    uniforms.uWhite.value = phase.white;
    // A flat print uses only the marked leaf. Restore its neighbours on
    // the first inward bend, before the background can become visible.
    model.setDrawRange(0, phase.unroll < 1 ? boundCount : frontCount);
    if (phase.unroll < 1) poses.advance(0.28 * Math.sin(Math.PI * phase.unroll));
    renderer.render(scene, camera);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }
  const root = document.documentElement;
  const motion = gsap.timeline({ paused: true, onComplete: finish });
  if (reverse) {
    // Keep the registered ink on the same paper while it returns to
    // orange, rolls into the binding and reveals the homepage lettering.
    motion
      .to(phase, { white: 0, duration: 0.26, ease: 'sine.inOut', onUpdate: draw })
      .addLabel('bind')
      .to(phase, { open: 0, duration: 0.24, ease: 'power2.inOut' }, 'bind+=.84')
      .to(phase, { unroll: 0, duration: 1.08, ease: 'none', onUpdate: draw }, 'bind')
      .to(canvas, { opacity: 0, duration: 0.38, ease: 'sine.inOut' }, '-=.04');
  } else {
    // First free the bookmark and unwind the print. Hold the final geometry
    // still through the stock change. Only then expose the live article.
    motion
      .to(phase, { open: 1, duration: 0.23, ease: 'power2.out' }, 0)
      .to(phase, { unroll: 1, duration: 1.48, ease: 'none', onUpdate: draw }, 0)
      .call(() => {
        root.dataset.unfolding = 'white';
      })
      .to(phase, { white: 1, duration: 0.36, ease: 'sine.inOut', onUpdate: draw })
      .call(() => {
        root.dataset.unfolding = 'read';
      })
      .to(canvas, { opacity: 0, duration: 0.56, ease: 'sine.inOut' });
  }
  // A very slow frame can span the entire ink fade. Advance this one
  // timeline from elapsed time so it always shows intermediate colours,
  // without changing GSAP's global lag smoothing or slowing other tweens.
  let lastTick = 0;
  function advance() {
    const now = performance.now();
    const delta = now - lastTick;
    lastTick = now;
    if (slowFrames < 2) slowFrames = delta > 100 ? slowFrames + 1 : 0;
    motion.totalTime(motion.totalTime() + Math.min(delta, 220) / 1000, false);
  }
  function dispose() {
    gsap.ticker.remove(advance);
    motion.kill();
    if (fence) gl.deleteSync(fence);
    book.dispose();
    material.dispose();
    for (const t of [poses.texture, film, spreads, ...stock.textures]) t.dispose();
    renderer.dispose();
  }
  try {
    let failed = false;
    renderer.debug.onShaderError = (gl, _program, vs, fs) => {
      failed = true;
      console.warn('Paper shader', gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
    };
    draw();
    if (failed || renderer.getContext().isContextLost()) throw Error('Paper scene unavailable');
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    play() {
      lastTick = performance.now();
      gsap.ticker.add(advance);
    },
    dispose,
  };
}
