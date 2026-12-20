import { Vector3, Vector4 } from 'three';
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
    uSize: { value: new Vector3() },
    uProbe: { value: false },
  };
}

export type Pin = { x: number; y: number; u: number; v: number; sheet: PaperSheet };
const clamp = (t: number, a: number, b: number) => Math.min(b, Math.max(a, t));

export function takeSheet(pin: Pin, uniforms: ReturnType<typeof paperUniforms>) {
  const { sheet, x, y, u, v } = pin;
  const fan = sheet.stack === 'fan';
  const ink = sheet.kind === 1;
  const { span, breadth, id } = sheet;
  const grip = uniforms.uGrip.value,
    pull = uniforms.uPull.value;
  const bend = uniforms.uBend.value,
    curl = uniforms.uCurl.value;
  grip.set(x, y, u, v);
  pull.set(0, 0, 0, id);
  uniforms.uSize.value.set(breadth, span, sheet.kind || (fan ? -2 : sheet.stack === 'stem' ? -1 : 0));
  const pinX = new Mode(),
    pinY = new Mode(),
    open = new Mode();
  const nearX = new Mode(),
    nearY = new Mode(),
    farX = new Mode(),
    farY = new Mode();
  let sign = 0,
    held = true,
    dirty = true,
    elapsed = 0;
  const reach = clamp(0.55 * breadth, 86, 275);
  const phase = Math.sin(2.4 * id);
  function move(dx: number, dy: number) {
    if (!sign) {
      const across = fan ? dy : dx;
      const dir = Math.abs(across) < 4 ? (fan ? -1 : x < 0 ? -1 : 1) : Math.sign(across);
      sign = ink ? -1 : dir;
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
      const target = clamp(length / reach, 0, 1);
      open.step(tick, target, 18, 0.79);
      nearX.step(tick, pinX.x, 24, 0.74);
      nearY.step(tick, pinY.x, 24, 0.74);
      farX.step(tick, nearX.x, 15, 0.54);
      farY.step(tick, nearY.x, 15, 0.54);
    }
    const lift = clamp(open.x, 0, 1);
    const across = fan ? pinY.x - farY.x : pinX.x - farX.x;
    const along = fan ? pinX.x - farX.x : farY.x - pinY.x;
    const flick = Math.tanh((across / reach) * 1.44);
    const roll = Math.tanh((along / reach) * 1.28);
    const tip = clamp((farX.velocity + farY.velocity) * 0.00042, -1, 1);
    const torque = Math.tanh((fan ? pinX.x : -pinY.x) / reach);
    const turn = ink ? -0.12 : -1.57 - (sign || -1) * 1.23 * lift;
    const side = sign || -1;
    curl.set(
      turn + 0.43 * flick,
      side * (ink ? 0.84 : 1.29) + 0.21 * phase + 0.75 * flick - 0.31 * tip,
      -0.085 * phase + 0.25 * side * torque + 0.16 * roll,
      +fan
    );
    bend.set(
      0.42 * phase + 0.49 * flick - 0.4 * side * (v - 0.5),
      0.26 * (0.5 - v) + 0.15 * tip,
      -1.74 - 0.48 * phase + 1.6 * roll + 1.05 * tip + 0.68 * flick,
      -0.87 + 1.12 * phase - 1.58 * roll + 0.92 * tip - 0.79 * flick
    );
    if (ink) {
      bend.z *= 0.63;
      bend.w *= 0.67;
    }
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
      held = false;
    },
    get held() {
      return held;
    },
  };
}
