import { type Matrix4, Vector3, Vector4 } from 'three';
import type { PaperSheet } from './geometry';

// Damped second-order angular modes of a thin sheet. The near corner
// takes up the load first. The far corner keeps its angular velocity when
// the hand changes direction or lets go. Use fixed small integration steps
// so the stiffness does not depend on display refresh rate.
class Mode {
  x = 0;
  velocity = 0;
  step(dt: number, target: number, rate: number, damping: number) {
    this.velocity += dt * (rate * rate * (target - this.x) - 2 * rate * damping * this.velocity);
    this.x += dt * this.velocity;
  }
  get still() {
    return Math.abs(this.velocity) < 0.6;
  }
}

export function paperUniforms() {
  return {
    uGrip: { value: new Vector4() },
    uPull: { value: new Vector4(0, 0, 0, -1) },
    uBend: { value: new Vector4() },
    uCurl: { value: new Vector4() },
    uHeading: { value: 0 },
    uSize: { value: new Vector3() },
    uRim: { value: new Float32Array(65 * 3) },
    uProbe: { value: false },
  };
}

export type Pin = { x: number; y: number; u: number; v: number; sheet: PaperSheet };
const clamp = (t: number, a: number, b: number) => Math.min(b, Math.max(a, t));

// Read the projected fore-edge and the return at the grab, once. The
// long chord averages out little notches in the cut. On the fan it runs
// left to right, so its local across axis points up the screen.
function sheetFrame({ sheet, v }: Pin, modelView?: Matrix4) {
  const { base, segments, ribs, geometry } = sheet;
  const stride = ribs + 1;
  const point = (i: number) => {
    const p = new Vector3().fromBufferAttribute(geometry.attributes.position, i);
    return modelView ? p.applyMatrix4(modelView) : p;
  };
  const edge = point(base + segments * stride).sub(point(base));
  const heading = Math.atan2(edge.x, -edge.y);
  const c = Math.cos(heading),
    s = Math.sin(heading);
  const row = base + Math.round(clamp(v, 0.15, 0.85) * segments) * stride;
  const back = point(row + ribs).sub(point(row));
  const tilt = Math.atan2(back.x * c + back.y * s, -back.z);
  return { heading, c, s, tilt };
}

export function takeSheet(pin: Pin, uniforms: ReturnType<typeof paperUniforms>, modelView?: Matrix4) {
  const { sheet, x, y, u, v } = pin;
  const fan = sheet.stack === 'fan';
  const insert = sheet.kind > 0;
  const { heading, c, s, tilt } = sheetFrame(pin, modelView);
  uniforms.uHeading.value = heading;
  const { span, breadth, id } = sheet;
  const grip = uniforms.uGrip.value,
    pull = uniforms.uPull.value;
  const bend = uniforms.uBend.value,
    curl = uniforms.uCurl.value;
  grip.set(x, y, u, v);
  pull.set(0, 0, 0, id);
  // The fore-edge the bound part waits behind.
  const { base, segments, ribs, geometry } = sheet;
  const rim = new Vector3(),
    next = new Vector3();
  for (let j = 0; j < 65; j++) {
    const row = (j * segments) / 64,
      from = Math.min(segments - 1, Math.floor(row));
    rim.fromBufferAttribute(geometry.attributes.position, base + from * (ribs + 1));
    next.fromBufferAttribute(geometry.attributes.position, base + (from + 1) * (ribs + 1));
    rim.lerp(next, row - from).toArray(uniforms.uRim.value, 3 * j);
  }
  // In front of the stack the cut is a smooth curve without its notches.
  const edge = uniforms.uRim.value;
  for (let pass = 0; pass < 20; pass++) {
    const before = edge.slice();
    for (let i = 3; i < 192; i++) edge[i] = (before[i - 3] + 2 * before[i] + before[i + 3]) / 4;
  }
  uniforms.uSize.value.set(breadth, span, sheet.kind || (fan ? -2 : sheet.stack === 'stem' ? -1 : 0));
  const pinX = new Mode(),
    pinY = new Mode(),
    open = new Mode();
  const nearX = new Mode(),
    nearY = new Mode(),
    farX = new Mode(),
    farY = new Mode();
  let side = 0,
    held = true,
    dirty = true,
    elapsed = 0;
  const reach = clamp(0.55 * breadth, 86, 275);
  let returnReach = reach;
  const liftAngle = (insert ? 0.31 : 0.38) + 0.12 * Math.min(0.6, Math.abs(tilt));
  const phase = Math.sin(2.4 * id);
  function move(dx: number, dy: number) {
    if (!side) {
      // Keep the printed face legible. For an edge-on sheet pulled
      // along its grain, unfold toward the existing return.
      const across = c * dx + s * dy;
      side = insert ? -1 : Math.abs(across) < 4 ? (tilt > 0 ? -1 : 1) : Math.sign(across);
    }
    pinX.x = dx;
    pinY.x = dy;
    dirty = true;
  }
  function step(seconds: number) {
    const dt = Math.min(0.14, Math.max(0, seconds));
    const n = Math.max(1, Math.ceil(dt * 180)),
      tick = dt / n;
    if (!held) elapsed += dt;
    for (let j = 0; j < n; j++) {
      if (!held) {
        pinX.step(tick, 0, 14, 0.9);
        pinY.step(tick, 0, 14, 0.9);
      }
      const length = Math.hypot(pinX.x, pinY.x);
      const target = clamp(length / (held ? reach : returnReach), 0, 1);
      open.step(tick, target, 18, 0.79);
      nearX.step(tick, pinX.x, 24, 0.74);
      nearY.step(tick, pinY.x, 24, 0.74);
      farX.step(tick, nearX.x, 15, 0.54);
      farY.step(tick, nearY.x, 15, 0.54);
    }
    const lift = clamp(open.x, 0, 1);
    const dx = pinX.x - farX.x,
      dy = pinY.x - farY.x;
    const across = c * dx + s * dy;
    const along = s * dx - c * dy;
    const flick = Math.tanh((across / reach) * 1.44);
    const roll = Math.tanh((along / reach) * 1.28);
    const tip = clamp((farX.velocity + farY.velocity) * 0.00042, -1, 1);
    // Yaw opens the face in depth. Screen roll always increases with
    // lift, independently of which side is showing or how fast we move.
    const start = tilt - Math.PI / 2;
    const end = insert ? -0.12 : -Math.PI / 2 - side * 1.23;
    curl.set(
      start + (end - start) * lift + 0.16 * flick,
      side * (insert ? 0.84 : 1.29) + 0.21 * phase + 0.48 * flick - 0.24 * tip,
      liftAngle * lift,
      +fan
    );
    bend.set(
      0.42 * phase + 0.49 * flick - 0.4 * side * (v - 0.5),
      0.26 * (0.5 - v) + 0.15 * tip,
      -1.74 - 0.48 * phase + 1.6 * roll + 1.05 * tip + 0.68 * flick,
      -0.87 + 1.12 * phase - 1.58 * roll + 0.92 * tip - 0.79 * flick
    );
    if (insert) {
      bend.z *= 0.63;
      bend.w *= 0.67;
    }
    // Limit the winding under a fast flick. If an end curls underneath
    // itself its projected edge can briefly turn against the hand.
    bend.z = 2.8 * Math.tanh(bend.z / 2.8);
    bend.w = 2.8 * Math.tanh(bend.w / 2.8);
    pull.set(pinX.x, pinY.x, lift, id);
    const still =
      nearX.still &&
      nearY.still &&
      farX.still &&
      farY.still &&
      Math.abs(across) + Math.abs(along) < 0.16 &&
      Math.abs(open.velocity) < 0.004;
    const resting =
      !held &&
      (elapsed > 0.94 ||
        (elapsed > 0.24 && lift < 0.001 && Math.abs(pinX.x) + Math.abs(pinY.x) < 0.19));
    const moving = !resting && (dirty || !held || !still);
    dirty = false;
    return { moving, resting };
  }
  return {
    pin,
    move,
    step,
    resume() {
      held = dirty = true;
      elapsed = 0;
    },
    release() {
      // Reverse the turn immediately, even after dragging well past
      // the distance needed to open the page.
      returnReach = Math.max(reach, Math.hypot(pinX.x, pinY.x));
      held = false;
    },
    get held() {
      return held;
    },
  };
}
