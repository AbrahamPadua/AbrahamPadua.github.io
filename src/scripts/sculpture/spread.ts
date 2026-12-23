import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { bookmarks, count } from './geometry.ts';
import { turns } from './insert.ts';

const rows = 97;
const columns = count + 1;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Pressure is concentrated near the selected cut. It dies out as the
// fore-edges meet the crown and the lower binding. There is no lateral
// translation of the far bank.
function pressure(t: number, layer: number) {
  const fall = 1 - smooth(0.23, 0.85, t);
  return (0.92 + 0.08 * Math.cos(10 * t + layer)) * fall;
}

// A bookmark opens along a measured binding, not along a screen column.
// Both the CPU picker and the vertex shaders read the same displacements.
// Precompute the three deformations once, then blend them during a turn.
export function makeSpreads() {
  const values = new Float32Array(columns * rows * bookmarks.length * 4);
  for (const [layer, mark] of bookmarks.entries()) {
    for (let i=0; i<columns; i++) {
      const under = turns[layer] < 0 ? i < mark : i >= mark;
      const distance = Math.abs(i - mark + 0.5) - 0.5;
      const contact = Math.exp(-distance * 0.108) * (1 - smooth(16, 32, distance));
      for (let row = 0; row < rows; row++) {
        const t = row / (rows - 1);
        const bend = pressure(t, layer) * contact;
        const index = 4 * ((layer * rows + row) * columns + i);
        const load = (layer === 0 ? 11 : 30) * bend;
        // The turned sheet presses the near bank aside and back. The
        // first pages behind it follow the pull and overhang the gutter.
        // The pages lean to the right, so only a pull that way can take them
        // along. Behind Audiosweep they would close on the sheet instead.
        const rim =
          under || layer === 0 ? 0 : Math.exp(-distance * 0.53) * (0.9 + 0.1 * Math.sin(12 * t));
        values[index] = turns[layer] * (under ? 1 : layer === 0 ? 0.1 : 0.42 + 0.25 * rim) * load;
        values[index + 1] = (-0.25 + 0.29 * rim) * load;
        values[index + 2] = (under ? -0.87 : -0.09 + 0.915 * rim) * load;
        values[index + 3] = layer === 0 ? 1.65 : 0;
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
