// Offline tools for laying out the Bound shape in the orthographic camera.
// The two reference plates are never bundled into the live paper material.
// Only the resulting vertices survive the trip through the Blender file.
import sharp from 'sharp';

const sw = 1586,
  sh = 992;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

async function plate(path, sigma) {
  const input = sharp(path);
  const { width, height } = await input.metadata();
  if (width !== sw || height !== sh) throw Error('Expected 1586 × 992 front view at ' + path);
  if (sigma) input.blur(sigma);
  return input.removeAlpha().extractChannel('green').raw().toBuffer();
}

function measure(buffer, x, y) {
  x = clamp(x, 0, sw - 2);
  y = clamp(y, 0, sh - 2);
  const i = Math.floor(x),
    j = Math.floor(y),
    k = j * sw + i;
  const a = x - i,
    b = y - j;
  return (
    (buffer[k] * (1 - a) + buffer[k + 1] * a) * (1 - b) +
    (buffer[k + sw] * (1 - a) + buffer[k + sw + 1] * a) * b
  );
}

// The three optional passes compare broad lighting in a straight-on proof to
// the original art. Each estimates a small correction in depth along the
// key light. Never use the individual bright edges as a texture or a mask.
function correction(target, proof, step, radius, u, v, gain, local) {
  if (!proof) return () => 0;
  const residual = new Float32Array(sw * sh);
  for (let j = 0; j < residual.length; j++) residual[j] = target[j] - proof[j];
  return (x, y) => {
    let sum = 0;
    for (const sign of [-1, 1])
      for (let j = step; j < radius; j += step) {
        sum += sign * measure(residual, x - sign * j * u, y - sign * j * v) * (1 - (j / radius) ** 2);
      }
    return sum * gain + measure(residual, x, y) * local;
  };
}

export async function readStudy(captures) {
  if (captures.length > 3) throw Error('Supply up to three study renders');
  const target = captures.length ? await plate('assets/plates/brain.webp', 10.8) : null;
  const proofs = await Promise.all(captures.map((p, i) => plate(p, [10.8, 9.2, 8.8][i])));
  const paper = await plate('assets/plates/paper.png');
  const blur = (sigma) =>
    sharp(paper, { raw: { width: sw, height: sh, channels: 1 } })
      .blur(sigma)
      .greyscale()
      .raw()
      .toBuffer();
  const relief = await blur(9.8);
  const mean = await blur(42);
  function contour(x, y) {
    // Integrate slopes towards the key light for a displacement in depth.
    let rel = 0;
    for (const dir of [-1, 1]) {
      let d = 0;
      for (let j = 5; j < 49; j += 6) {
        const a = dir * j * 0.64,
          b = dir * j * 0.768;
        d += (measure(relief, x - a, y - b) - measure(mean, x - a, y - b)) * (1 - (j / 53) ** 2);
      }
      rel += dir * d;
    }
    const s = measure(relief, x, y) - measure(mean, x, y);
    return 0.095 * rel + 0.395 * s;
  }
  // Estimate the dominant local paper direction from the unprinted study.
  const fine = await blur(1.3);
  const flow = new Float32Array(sw * sh);
  for (let y = 6; y < sh - 6; y++) {
    for (let x = 6; x < sw - 6; x++) {
      let xx = 0,
        xy = 0,
        yy = 0;
      for (let i = -5; i <= 5; i += 2)
        for (let j = -5; j <= 5; j += 2) {
          const o = (y + i) * sw + x + j;
          const a = fine[o + 1] - fine[o - 1],
            b = fine[o + sw] - fine[o - sw];
          xx += a * a;
          xy += a * b;
          yy += b * b;
        }
      flow[y * sw + x] = clamp(-xy / (xx + 0.27 * yy + 90), -0.78, 0.78);
    }
  }
  function trace(x, y) {
    let shift = 0;
    for (const d of [-1, 1]) {
      let xx = x;
      for (let j = 4; j <= 96; j += 5) {
        const slope = measure(flow, xx, y + j * d);
        shift -= d * 2.5 * slope * (1 - j / 100);
        xx += d * 5 * slope;
      }
    }
    return shift;
  }
  return {
    contour,
    trace,
    recarve: correction(target, proofs[0], 6, 60, 0.55, 0.836, 0.052, 0.135),
    refine: correction(target, proofs[1], 5, 55, 0.565, 0.824, 0.047, 0.082),
    finish: correction(target, proofs[2], 5, 54, 0.51, 0.86, 0.04, 0.087),
  };
}
