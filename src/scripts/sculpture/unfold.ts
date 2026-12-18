import {
  DoubleSide, Mesh, OrthographicCamera, Scene, ShaderMaterial, TextureLoader,
  Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { gsap } from 'gsap';
import type { PaperPose } from './scene';
import { bookmarks, makeLeaves } from './geometry';
import { makeSpreads } from './spread';
import { makePoses } from './pieces';
import chapter from './chapter.glsl?raw';
import deformation from './unfold.vert?raw';
import leaves from './leaves.vert?raw';
import fragmentShader from './leaves.frag?raw';

export async function unfold(
  canvas: HTMLCanvasElement, pose: PaperPose, print: HTMLElement, finish: () => void,
) {
  const loader = new TextureLoader();
  const [table, paper, film] = await Promise.all([
    fetch('/art/relief.bin').then(r => r.arrayBuffer()),
    loader.loadAsync('/art/paper.webp'), loader.loadAsync('/art/leap.webp'),
  ]);
  const { index, box, compact } = pose;
  const frame = canvas.getBoundingClientRect();
  const rect = print.getBoundingClientRect();
  if (!frame.width || !rect.width || rect.top > frame.bottom) throw Error('Offscreen print');
  const target = new Vector4(rect.left, rect.top - frame.top, rect.width, rect.height);
  const plate = new Vector4(box[0], box[1] - frame.top, box[2], box[3]);
  const cell = print.querySelector('span')?.getBoundingClientRect();
  const first = cell ? -Number(getComputedStyle(print).getPropertyValue('--first')) % 8 : 0;
  const count = cell ? Math.round(rect.width/cell.width) : 1;
  const cut = bookmarks[index];
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: !compact, powerPreference: 'low-power',
  });
  if (!context) throw Error('WebGL2 unavailable');
  const { model, pieces, frontCount } = makeLeaves(table, compact, cut);
  const poses = makePoses(pieces, cut);
  const { texture: spreads } = makeSpreads();
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: !compact });
  const ratio = Math.min(Math.max(devicePixelRatio, compact ? 1.35 : 1), 2,
    (compact ? 1250 : 2180) / Math.max(frame.width, frame.height));
  renderer.setSize(Math.round(frame.width*ratio), Math.round(frame.height*ratio), false);
  const scene = new Scene();
  const camera = new OrthographicCamera(-1,1,1,-1,1,2400);
  camera.position.z = 1300;
  const uniforms = {
    uSpreads: { value: spreads }, uPaper: { value: paper }, uFilm: { value: film },
    uOpen: { value: new Vector3().fromArray(pose.open) },
    uChapters: { value: new Vector3(...bookmarks) },
    uLight: { value: new Vector2().fromArray(pose.light) },
    uScroll: { value: pose.scroll }, uMarkers: { value: pose.markers }, uLift: { value: pose.lift },
    uCut: { value: cut }, uPoses: { value: poses.texture },
    uViewport: { value: new Vector2(frame.width, frame.height) },
    uPlate: { value: plate }, uTarget: { value: target },
    uFilmGrid: { value: new Vector2(first, count) },
    uFilmAspect: { value: cell ? cell.height/cell.width : 1 },
    uPageColor: { value: index === 1 ? new Vector3(238,237,240).divideScalar(255) :
      new Vector3(245,244,240).divideScalar(255) },
    uUnroll: { value: 0 }, uWhite: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms, defines: { UNFOLD: 1 }, side: DoubleSide,
    vertexShader: [chapter, deformation, leaves].join('\n'), fragmentShader,
  });
  const brain = new Mesh(model, material);
  brain.matrixAutoUpdate = false;
  brain.matrix.fromArray(pose.model);
  brain.frustumCulled = false;
  scene.add(brain);
  const phase = { open: 0, unroll: 0, white: 0 };
  const start = uniforms.uOpen.value.clone();
  const end = new Vector3(+(index===0), +(index===1), +(index===2));
  // Avoid a queue of obsolete frames on slower GPUs. Always submit the
  // exact ink and paper endpoints, even if intermediate frames are busy.
  const gl = context;
  let fence: WebGLSync | null = null;
  let previous = -1;
  function draw() {
    const step = phase.unroll + phase.white;
    if (fence) {
      if (step !== 1 && step !== 2 && step-previous < .075 &&
          gl.clientWaitSync(fence,0,0) === gl.TIMEOUT_EXPIRED) return;
      gl.deleteSync(fence);
    }
    previous = step;
    uniforms.uOpen.value.lerpVectors(start,end,phase.open);
    uniforms.uLift.value = pose.lift + (end.x-pose.lift)*phase.open;
    uniforms.uMarkers.value = pose.markers*(1.-phase.open);
    uniforms.uUnroll.value = phase.unroll;
    uniforms.uWhite.value = phase.white;
    if (phase.unroll < 1) poses.advance(phase.unroll);
    else model.setDrawRange(0, frontCount);
    renderer.render(scene,camera);
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  }
  const root = document.documentElement;
  const motion = gsap.timeline({ paused: true, onComplete: finish });
  // First free the bookmark and unwind the print. Hold the final geometry
  // still through the stock change. Only then expose the live article.
  motion.to(phase, { open: 1, duration: .23, ease: 'power2.out' }, 0)
    .to(phase, { unroll: 1, duration: 1.12, ease: 'none', onUpdate: draw }, 0)
    .call(() => { root.dataset.unfolding = 'white'; })
    .to(phase, { white: 1, duration: .36, ease: 'sine.inOut', onUpdate: draw })
    .call(() => { root.dataset.unfolding = 'read'; })
    .to(canvas, { opacity: 0, duration: .56, ease: 'sine.inOut' });
  function dispose() {
    motion.kill();
    if (fence) gl.deleteSync(fence);
    model.dispose();
    material.dispose();
    for (const t of [poses.texture, paper, film, spreads]) t.dispose();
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
      // Sync after the first shader compilation. Otherwise GSAP can count
      // compilation time as the first part of the leaf's movement.
      gsap.ticker.tick();
      motion.play(0);
    },
    dispose,
  };
}
