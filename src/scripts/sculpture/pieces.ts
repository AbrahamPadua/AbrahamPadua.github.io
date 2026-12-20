import { DataTexture, Euler, FloatType, Matrix4, RGBAFormat, Vector3 } from 'three';
import type { makeLeaves } from './geometry';

type Pieces = ReturnType<typeof makeLeaves>['sheets'];

function smooth(a: number, b: number, x: number) {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u*u*(3-2*u);
}

// One column-major transform per independent leaf. The typed array keeps
// the complete stack in one draw call, even when every leaf has its own pose.
export function makePoses(pieces: Pieces, cut: number) {
  const data = new Float32Array(16 * pieces.length);
  const texture = new DataTexture(data, 4, pieces.length, RGBAFormat, FloatType);
  const matrix = new Matrix4(), origin = new Vector3(), at = new Vector3(), angles = new Euler();
  const sheets = pieces.map(({page, kind, pivot}, id) => {
    const side = page < cut ? -1 : 1;
    const distance = Math.abs(page - cut + .5);
    const delay = Math.min(.24, distance * .0036) + .011 * Math.max(0, kind - 1);
    const fan = 1 - Math.exp(-distance/23);
    const loose = kind > 1 ? (kind-1) : 0;
    const phase = Math.sin(id*.28);
    return { side, delay, fan, loose, phase, pivot };
  });
  function advance(progress: number) {
    for (let i=0; i<sheets.length; i++) {
      const { side, delay, fan, loose, phase, pivot } = sheets[i];
      const t = smooth(delay, .72 + delay, progress);
      const lift = Math.sin(Math.PI*t);
      const turn = side * (.125 + .115*fan + .005*loose + .006*phase) * t;
      // Rotate around a spine behind the fore-edge. The near edges sweep
      // a much larger arc than the back. The crown leads the lower hinge.
      origin.set(pivot, -238, -144);
      angles.set((.01*phase + .025*fan)*lift, turn, -side*(.065 + .04*fan)*t);
      matrix.makeRotationFromEuler(angles);
      at.copy(origin).applyMatrix4(matrix);
      at.set(
        origin.x - at.x + side*t*(15 + fan*45 + loose*6),
        origin.y - at.y + (4*phase + 12*fan - loose*3)*lift,
        origin.z - at.z - (72 + 65*fan)*t,
      );
      matrix.setPosition(at);
      matrix.toArray(data, 16*i);
    }
    texture.needsUpdate = true;
  }
  advance(0);
  return { texture, advance };
}
