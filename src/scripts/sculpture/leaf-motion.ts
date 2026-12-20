import {
  DataTexture,
  FloatType,
  RGBAFormat,
  Vector2,
  Vector4,
  type IUniform,
  type Matrix4,
} from 'three';
import { gsap } from 'gsap';
import { height, width, type PaperStack } from './geometry';
import type { Measure } from './spread';

const contactRadius = 16;

export function createLeafMotion(
  book: PaperStack,
  shared: Record<string, IUniform>,
  request: () => void,
  measure: Measure
) {
  const samples = new Float32Array(book.sheets.length * 4);
  const contacts = new DataTexture(samples, book.sheets.length, 1, RGBAFormat, FloatType);
  contacts.needsUpdate = true;
  const { position, page } = book.model.attributes;
  const edges = book.sheets
    .filter((s) => !s.kind)
    .map((s) => {
      const shifts = new Float32Array((s.segments + 1) * 10);
      for (let j = 0; j <= s.segments; j++) {
        const k = s.base + j * (s.ribs + 1);
        measure(shifts, j, page.getX(k), page.getY(k));
      }
      return { s, shifts };
    });
  // Project the actual edge of every leaf with the current tilt and
  // binding. A riffle moves the parent page in the very same draw call.
  function find(x: number, y: number, camera: Matrix4) {
    const m = camera.elements;
    const { x: first, y: music, z: attention } = shared.uOpen.value;
    const expand = shared.uLift.value;
    let best = 115 * 115,
      stack = 0,
      nx = 1,
      ny = 0;
    for (const { s, shifts } of edges) {
      const stride = s.ribs + 1;
      let near = 115 * 115;
      const idx = s.id * 4;
      samples[idx + 3] = 0;
      for (let j = 0; j <= s.segments; j++) {
        const k = s.base + j * stride;
        const a = j * 10;
        const f = first * (1 + expand * shifts[a + 9]);
        const t = Math.max(0, Math.min(1, (page.getY(k) - 0.55) / 0.45));
        const w = s.stack === 'main' ? 1 : t * t * (3 - 2 * t);
        const xx =
          position.getX(k) + w * (f * shifts[a] + music * shifts[a + 3] + attention * shifts[a + 6]);
        const yy =
          position.getY(k) +
          w * (f * shifts[a + 1] + music * shifts[a + 4] + attention * shifts[a + 7]);
        const zz =
          position.getZ(k) +
          w * (f * shifts[a + 2] + music * shifts[a + 5] + attention * shifts[a + 8]);
        const px = width / 2 + m[0] * xx + m[4] * yy + m[8] * zz + m[12];
        const py = height / 2 - m[1] * xx - m[5] * yy - m[9] * zz - m[13];
        const d2 = (px - x) ** 2 + (py - y) ** 2;
        if (d2 >= near) continue;
        near = d2;
        samples[idx] = px;
        samples[idx + 1] = py;
        samples[idx + 3] = 1;
        if (d2 >= best) continue;
        best = d2;
        stack = page.getW(k);
        const start = k - Math.min(2, j) * stride,
          end = k + Math.min(2, s.segments - j) * stride;
        const dx = position.getX(end) - position.getX(start);
        const dy = position.getY(end) - position.getY(start);
        const len = Math.max(0.001, Math.hypot(dx, dy));
        nx = -dy / len;
        ny = -dx / len;
      }
    }
    if (best < contactRadius ** 2) contacts.needsUpdate = true;
    return { distance: Math.sqrt(best), stack, nx, ny };
  }
  const hand = new Vector4(-100, -100, 0, 0),
    run = new Vector2();
  const axis = new Vector2(1, 0);
  const state = { x: 0, y: 0, down: 0, lead: 0, flick: 0 };
  let stack = 0,
    inside = false;
  let release: gsap.core.Tween | undefined;
  const move = (axis: 'x' | 'y') =>
    gsap.quickTo(state, axis, { duration: 0.19, ease: 'power2.out', onUpdate: request });
  const toX = move('x'),
    toY = move('y');
  const turnX = gsap.quickTo(axis, 'x', { duration: 0.18, ease: 'power2.out', onUpdate: request });
  const turnY = gsap.quickTo(axis, 'y', { duration: 0.18, ease: 'power2.out', onUpdate: request });
  function stop() {
    release?.kill();
    gsap.killTweensOf(state, 'down,lead,flick');
    state.down = 0;
    inside = false;
    hand.w = 0;
  }
  function close() {
    if (!inside) return;
    release?.kill();
    inside = false;
    gsap.to(state, {
      down: 0,
      duration: 0.43,
      ease: 'power2.out',
      overwrite: 'auto',
      onUpdate: request,
    });
  }
  function hover(x: number, y: number, dx: number, dy: number, camera: Matrix4) {
    const pick = find(x, y, camera);
    if (!pick || pick.distance >= contactRadius) {
      close();
      return pick?.distance ?? Infinity;
    }
    release?.kill();
    const dist = Math.hypot(x - state.x, y - state.y);
    const polarity = stack === pick.stack && axis.x * pick.nx + axis.y * pick.ny < 0 ? -1 : 1;
    const newArea = !inside || stack !== pick.stack || dist > 135;
    if (newArea) axis.set(polarity * pick.nx, polarity * pick.ny);
    turnX(polarity * pick.nx, axis.x);
    turnY(polarity * pick.ny, axis.y);
    stack = pick.stack;
    if (newArea) {
      inside = true;
      if (dist > 135 || stack !== hand.z) state.down = 0;
      state.x = x;
      state.y = y;
      const dir = Math.sign(dx * axis.x + dy * axis.y);
      gsap.killTweensOf(state, 'lead,flick');
      state.lead = -32 * dir;
      state.flick = dir;
      gsap.to(state, {
        down: book.sheets[0].segments < 100 ? 0.86 : 1,
        duration: 0.24,
        ease: 'power2.out',
        overwrite: 'auto',
        onUpdate: request,
      });
      if (dir) {
        gsap.to(state, {
          lead: 0,
          flick: 0,
          duration: 0.62,
          ease: 'sine.inOut',
          onUpdate: request,
        });
      }
    }
    toX(x, state.x);
    toY(y, state.y);
    return pick.distance;
  }
  function update(scroll: number) {
    const gain = 1 - Math.min(1, Math.max(0, scroll * 16));
    const down = state.down * gain;

    hand.set(state.x, state.y, stack, down);
    run.set(state.lead, state.flick);
  }
  return {
    uniforms: {
      uContacts: { value: contacts },
      uHand: { value: hand },
      uRun: { value: run },
      uAxis: { value: axis },
    },
    hover,
    close,
    update,
    stop,
    release() {
      release?.kill();
      if (inside) release = gsap.delayedCall(0.62, close);
    },
    dispose() {
      release?.kill();
      gsap.killTweensOf(state);
      gsap.killTweensOf(axis);
      contacts.dispose();
    },
  };
}
