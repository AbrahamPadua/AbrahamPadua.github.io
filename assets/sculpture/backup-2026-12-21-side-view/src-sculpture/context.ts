// A narrow viewport still needs smooth paper edges. Request the same
// sampling on both sides of a navigation. Small devices already have a
// reduced mesh and pixel budget. Skip the extra buffers on limited hardware.
export function paperContext(canvas: HTMLCanvasElement, alpha: boolean) {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  return canvas.getContext('webgl2', {
    alpha,
    antialias: cores >= 4 && (memory === undefined || memory >= 4),
    powerPreference: 'low-power',
  });
}
