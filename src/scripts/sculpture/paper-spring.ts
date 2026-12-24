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
    uRest: { value: 0 },
    uHeading: { value: 0 },
    uSize: { value: new Vector3() },
    uRim: { value: new Float32Array(65 * 3) },
    uProbe: { value: false },
  };
}

export type Pin = { x: number; y: number; u: number; v: number; sheet: PaperSheet };
const clamp = (t: number, a: number, b: number) => Math.min(b, Math.max(a, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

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
  // The mouth of the slot is the fore-edge, read at even steps along it. The
  // page can slide and turn, so a row does not stay at its own height.
  const { base, segments, ribs, geometry } = sheet;
  const { position, cutUV } = geometry.attributes;
  const rim = Array.from({ length: segments + 1 }, (_, j) =>
    new Vector3().fromBufferAttribute(position, base + j * (ribs + 1))
  );
  const seen = rim.map((p) => (modelView ? p.clone().applyMatrix4(modelView) : p));
  const down = seen.map((p) => s * p.x - c * p.y);
  const top = Math.min(...down),
    low = Math.max(...down);
  for (let j = 0, row = 0; j < 65; j++) {
    const at = top + ((low - top) * j) / 64;
    while (row < segments - 1 && down[row + 1] < at) row++;
    const f = clamp((at - down[row]) / (down[row + 1] - down[row] || 1), 0, 1);
    rim[row].clone().lerp(rim[row + 1], f).toArray(uniforms.uRim.value, 3 * j);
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
  // How far the page has tipped over, positive to the right, and how
  // firmly its slot still guides it.
  const lean = new Mode(),
    slot = new Mode();
  // The print of two bookmarks runs from the far end of the page.
  const reversed = cutUV.getX(base) > 0.5;
  const spare = Math.max(0.2, reversed ? u : 1 - u) * breadth;
  const steepest = insert ? 1.45 : 1.23;
  const mouth = seen[Math.max(0, down.findIndex((b) => b >= s * x - c * y))];
  const drawn = insert ? Math.abs(c * (x - mouth.x) + s * (y - mouth.y)) : 0;
  // A bookmark has one way out. Open, it is part of the way there already.
  const way = reversed ? 1 : -1;
  const tipped = way * steepest * smooth(0, 60, drawn);
  const yaw = (angle: number) => -Math.PI / 2 - (reversed ? -angle : angle);
  uniforms.uRest.value = yaw(tipped);
  lean.x = tipped;
  slot.x = 1;
  let side = 0,
    held = true,
    dirty = true,
    elapsed = 0,
    loose = 0,
    turned = 0,
    lastX = 0,
    lastY = 0;
  const reach = clamp(0.55 * breadth, 86, 275);
  let returnReach = reach;
  const liftAngle = (insert ? 0.31 : 0.38) + 0.12 * Math.min(0.6, Math.abs(tilt));
  const phase = Math.sin(2.4 * id);
  function move(dx: number, dy: number) {
    if (!side) {
      // Keep the printed face legible. For an edge-on sheet pulled
      // along its grain, unfold toward the existing return.
      const across = c * dx + s * dy;
      side = insert ? way : Math.abs(across) < 4 ? (tilt > 0 ? -1 : 1) : Math.sign(across);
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
    else if (dt) {
      // Remember the speed of the hand, for a page that is thrown.
      pinX.velocity += 0.4 * (clamp((pinX.x - lastX) / dt, -2400, 2400) - pinX.velocity);
      pinY.velocity += 0.4 * (clamp((pinY.x - lastY) / dt, -2400, 2400) - pinY.velocity);
    }
    lastX = pinX.x;
    lastY = pinY.x;
    for (let j = 0; j < n; j++) {
      if (!held) {
        pinX.step(tick, 0, 12, 0.9);
        pinY.step(tick, 0, 12, 0.9);
      }
      const over = c * pinX.x + s * pinY.x;
      // Carried back across its slot, a page falls to the other side.
      if (!insert && side * over < -Math.max(2, 60 * (1 - slot.x))) side = -side;
      const out = Math.max(0, drawn + side * over);
      // Pulled along the slot or against its turn, the page has to lift clear.
      const aside = Math.hypot(s * pinX.x - c * pinY.x, Math.min(0, drawn + side * over));
      const clear = Math.max(0, 1.8 * (aside - out)) / spare;
      // Paper does not stretch. It tips at least far enough to reach the hand.
      const least = Math.min(steepest, Math.asin(Math.min(1, (1.15 * out) / spare)));
      const tip = Math.asin(Math.min(1, Math.sqrt(Math.max(out / spare, clear))));
      lean.step(tick, side * clamp(tip, Math.max(least, Math.abs(tipped)), steepest), 18, 0.79);
      slot.step(tick, 1 - smooth(0.1, 0.8, clear), 18, 1);
      if (slot.x > 0.5 && side * lean.x < least) lean.x = side * least;
      loose = smooth(0, 0.8, Math.max(out / spare, clear));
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
    // Yaw opens the face in depth. Screen roll grows as the page comes
    // free, whichever side is showing. The far end lags behind the hand.
    const facing = insert ? -1 : lean.x / steepest;
    // Let go, it only unwinds.
    const turn = (liftAngle - 0.3 * side * Math.tanh(along / reach)) * loose;
    turned = held ? turn : Math.min(turn, turned);
    curl.set(
      yaw(lean.x) + 0.16 * flick * lift,
      (facing * (insert ? 0.84 : 1.29) + 0.21 * phase + 0.48 * flick - 0.24 * tip) * lift,
      turned * lift,
      side * clamp(slot.x, 0, 1)
    );
    bend.set(
      0.42 * phase + 0.49 * flick - 0.4 * facing * (v - 0.5),
      0.26 * (0.5 - v) + 0.15 * tip,
      (-1.74 - 0.48 * phase + 1.6 * roll + 1.05 * tip + 0.68 * flick) * lift,
      (-0.87 + 1.12 * phase - 1.58 * roll + 0.92 * tip - 0.79 * flick) * lift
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
      Math.abs(open.velocity) < 0.004 &&
      Math.abs(lean.velocity) + Math.abs(slot.velocity) < 0.004;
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
