import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { bookmarks, count } from './geometry.ts';

const rows = 97;
const columns = count + 1;
const spans = [51,219,249];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Keep the hook at the head of the Audiosweep leaf and leave room
// across its middle and foot as the adjoining pages taper away.
function audiosweep(t: number) {
  const wave = .858 + .159 * Math.sin(13.2*t + .7) + .122 * Math.sin(34*t);
  const shoulder = .222 * Math.exp(-(((t-.166)/.048)**2));
  const body = .289 * Math.exp(-(((t-.52)/.081)**2));
  const foot = .212 * Math.exp(-(((t-.826)/.093)**2));
  return (1-smooth(.72,1,t)) * (wave + body + foot + shoulder);
}

// A bookmark opens along a measured binding, not along a screen column.
// Both the CPU picker and the vertex shaders read the same displacements.
// Precompute the three deformations once, then blend them during a turn.
export function makeSpreads() {
  const values = new Float32Array(columns * rows * bookmarks.length * 4);
  for (const [layer, mark] of bookmarks.entries()) {
    for (let i=0; i<columns; i++) {
      const side = +(i >= mark);
      const distance = Math.abs(i - mark + .5) - .5;
      const edge = 1 - smooth(0,9,distance);
      for (let row=0; row<rows; row++) {
        const t = row / (rows - 1);
        let pull, bend;
        if (layer===0) {
          bend = audiosweep(t);
          pull = (side-.5) * Math.exp(-distance*.034);
        } else {
          bend = (1-smooth(.16,.86,t)) * (.94+.095*Math.sin(t*17-2)+.023*Math.sin(t*49));
          const curved = .13+.87*Math.exp(-distance*.035);
          pull = (side-.24)*curved + side*curved*(.021*Math.sin(23*t)+.12*Math.sin(6*t)*t);
          if (side) bend += (.72-bend)*smooth(8,36,distance);
        }
        const movement = spans[layer] * bend;
        const index = 4*((layer*rows+row)*columns+i);
        values[index] = movement*pull;
        values[index+1] = movement*(side*.045-edge*(layer===1 ? .082 : .01));
        values[index+2] = movement*edge*.135;
        values[index+3] = layer===0 ? 2.65*(1-smooth(.25,.9,t)) : 0;
      }
    }
  }

  const halves = new Uint16Array(values.length);
  for (let j=0;j<values.length;j++) {
    halves[j] = DataUtils.toHalfFloat(values[j]);
    values[j] = DataUtils.fromHalfFloat(halves[j]);
  }
  const texture = new DataTexture(halves,columns,rows*bookmarks.length,RGBAFormat,HalfFloatType);
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;

  // Bake the transform for each small cut. A cut immediately before the
  // open marker stays on the near side. All other cuts share the span
  // between successive binding profiles, just as in the paper shader.
  function measure(out: Float32Array, k: number, page: number, t: number) {
    const i = Math.floor(page);
    const row = t*(rows-1);
    const j = Math.min(Math.floor(row),rows-2);
    const f = row-j;
    for(let layer=0;layer<3;layer++) {
      const u = i+1===bookmarks[layer] ? 0 : page-i;
      let p = ((layer*rows+j)*columns+i)*4;
      for(let dim=0;dim<(layer===0?4:3);dim++,p++) {
        const below = p+columns*4;
        const left = values[p]*(1-f)+values[below]*f;
        const right = values[p+4]*(1-f)+values[below+4]*f;
        out[k*10+(dim===3 ? 9 : layer*3+dim)] = left+(right-left)*u;
      }
    }
  }
  return { texture, measure };
}
export type Measure = ReturnType<typeof makeSpreads>['measure'];
