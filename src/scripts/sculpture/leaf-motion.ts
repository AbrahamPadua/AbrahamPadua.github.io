import { DataTexture, FloatType, RGBAFormat } from 'three';
import { gsap } from 'gsap';
import { count } from './geometry';

const gaussian = (n: number) => Math.exp(-n * n);
const span = 1 + count;
type Pick = { index: number; t: number };

// Bake four changing values per strip once per frame. The short and long
// edges of the same page must agree, including at a chapter divider.
export function createLeafMotion(request: () => void, compact: boolean) {
  const data = new Float32Array(span * 4);
  const field = new DataTexture(data, span, 1, RGBAFormat, FloatType);
  const state = { head: -45, strength: 0, finger: 65, height: .3, open: 0, lead: 0 };
  const finger = gsap.quickTo(state, 'finger', { duration: .44, ease: 'power2.out', onUpdate: request });
  const height = gsap.quickTo(state, 'height', { duration: .38, ease: 'power2.out', onUpdate: request });
  let inside = false, direction = 1, lastWave = -Infinity;
  let wave: gsap.core.Tween | undefined;
  let release: gsap.core.Tween | undefined;
  const flex = Array.from({ length: span }, (_, i) => 1 + .095 * Math.sin(1.37*i) + .056 * Math.cos(.47*i));

  function play(sign = 1, strength = 1) {
    // A finite impulse, then complete stillness. New gestures can send a
    // second wave back through the book once the first has passed.
    if (performance.now() - lastWave < 3750 || wave?.isActive()) return;
    lastWave = performance.now();
    direction = sign;
    state.head = -45;
    state.strength = strength;
    wave = gsap.to(state, {
      head: count + 96, duration: 3.65, ease: 'none', onUpdate: request,
      onComplete() { state.strength = 0; request(); },
    });
  }

  function close() {
    if (!inside) return;
    inside = false;
    release?.kill();
    gsap.to(state, { open: 0, duration: .58, ease: 'power3.out', overwrite: 'auto', onUpdate: request });
  }

  function hover(pick: Pick, sign: number) {
    release?.kill();
    if (!inside) {
      inside = true;
      // On entry the thumb passes through fifteen leaves, even if the
      // pointer subsequently holds perfectly still.
      const from = pick.index - Math.sign(sign) * 15;
      if (state.open < .01) {
        state.finger = pick.index;
        state.height = pick.t;
        state.lead = Math.max(0, Math.min(count, from)) - pick.index;
      }
      gsap.to(state, { open: 1, duration: .32, ease: 'power2.out', overwrite: 'auto', onUpdate: request });
      gsap.to(state, { lead: 0, duration: .94, ease: 'sine.inOut', overwrite: 'auto', onUpdate: request });
    }
    finger(pick.index, state.finger);
    height(pick.t, state.height);
  }

  function update(scroll: number) {
    const gain = 1 - Math.min(1, scroll * 4);
    const center = state.finger + state.lead;
    const fan = state.open * gain * (compact ? .83 : 1);
    const amplitude = state.strength * gain;
    for (let i = 0; i < span; i++) {
      const distance = (direction === 1 ? i : count-i) - state.head;
      const phase = distance * .175 + .11 * Math.sin(i * .72);
      const envelope = amplitude * gaussian(distance / (distance > 0 ? 17 : 43));
      const crest = envelope * Math.sin(phase) * flex[i];
      const turn = envelope * Math.cos(phase);
      const delta = i - center;
      // A narrow, swift release at the thumb and a much wider tail let the
      // stack absorb the displaced leaves without reversing their order.
      const arch = gaussian(delta / 23);
      const arc = Math.tanh(delta / 1.68);
      const curl = gaussian(delta / 4.2) * fan;
      const crown = Math.min(1, Math.max(0, (i-29) / 15), Math.max(0, (119-i) / 24));
      const k = i * 4;
      data[k] = 85 * fan * arc * arch;
      // Pull the adjacent stack down as a finger releases a corner. This
      // preserves headroom above even the tallest leaves at the crown.
      data[k+1] = 50 * curl * flex[i] + 11 * fan * arch + 41 * crest
        - crown * (23 * envelope + 38 * fan * arch);
      data[k+2] = 18 * turn * direction + 5.7 * crest + 24 * curl;
      data[k+3] = curl;
    }
    field.needsUpdate = true;
    return state.height;
  }

  return {
    field, play, hover, close, update,
    get hovering() { return inside; },
    release() {
      release?.kill();
      if (inside) release = gsap.delayedCall(.82, close);
    },
    stop() {
      release?.kill();
      wave?.kill();
      gsap.killTweensOf(state, 'open,lead');
      state.open = state.strength = state.lead = 0;
      inside = false;
    },
    dispose() {
      release?.kill();
      gsap.killTweensOf(state);
      field.dispose();
    },
  };
}
