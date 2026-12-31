import { CanvasTexture, Euler, LinearFilter, LinearMipmapLinearFilter, Matrix4 } from 'three';
import { smooth } from './smooth.ts';

/** The page of the brain that Utak is drawn on. Its outline comes from scripts/loose-pages.mjs. */
export const utakPage = 31;
/** The page with the UC San Diego trident, beside the Curriculum title. */
export const tridentPage = 22;
/** Seconds from the binding to rest. */
export const fallTime = 1.9;

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Speed rises as the sheet tips over, holds while it is carried by the
// air, and drains into the thin cushion under it at the end.
const [tip, carried, cushion] = [0.12, 0.3, 0.74];
const ramp = (t: number) => t * t * t * (1 - t / 2);
const distance = (carried - tip) / 2 + (cushion - carried) + (1 - cushion) / 2;
export function fallen(u: number) {
  const part = (a: number, b: number) => Math.min(1, Math.max(0, (u - a) / (b - a)));
  const end = part(cushion, 1);
  return (
    ((carried - tip) * ramp(part(tip, carried)) +
      (cushion - carried) * part(carried, cushion) +
      (1 - cushion) * (end - ramp(end))) /
    distance
  );
}

const swings = 1.55;
const stall = 0.6;
// A sheet slides toward its lower edge, pitches up, stalls and slides back.
// Tilt therefore leads the drift, and it drops fastest between the turns.
export function flutter(u: number) {
  const q = fallen(u);
  const turn = 2 * Math.PI * swings;
  const phase = turn * q;
  const drop = (x: number) => x + (stall * (1 - 0.55 * x) * Math.sin(2 * turn * x)) / (2 * turn);
  const loose = smooth(0.06, 0.3, u);
  const air = (1 - q) ** 0.72;
  return {
    fallen: q,
    drop: drop(q) / drop(1),
    drift: air * Math.sin(phase),
    roll: loose * air * Math.cos(phase + 0.45),
    pitch: loose * air * Math.sin(phase + 0.95),
    yaw: loose * air * Math.cos(phase - 0.3),
    height: (1 - q) ** 1.15,
  };
}

export interface LeafState {
  /** Screen position of the centre, in CSS pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  clear: number;
  print: number;
  bend: number[];
  curl: number[];
  lift: number;
  shade: number;
  pose: Matrix4;
}

const angles = new Euler();
export function placeLeaf(
  u: number,
  from: { x: number; y: number; width: number; height: number },
  to: { x: number; y: number; width: number; height: number; lean: number },
  view: { width: number; height: number },
  state: LeafState
) {
  const air = flutter(u);
  // The first swing crosses the middle, so the sheet stays in the window.
  const side = from.x < view.width / 2 ? 1 : -1;
  const sway = Math.min(view.width * 0.17, 190);
  const lift = Math.min(view.height * 0.13, from.height * 0.42);
  const develop = smooth(0.02, 0.34, u);
  const settle = smooth(0, 0.86, air.fallen);
  // A close crop of the brain has very large pages. Open them to a size
  // that can be read in full before the fall takes them any further.
  const fit = mix(1, Math.min(1, (view.width * 0.5) / from.width), develop);
  const near = 1 + 0.13 * Math.sin(Math.PI * Math.min(1, u * 1.35)) * (1 - air.fallen);
  state.x = mix(from.x, to.x, smooth(0, 1, air.fallen)) + side * sway * air.drift;
  state.y = mix(from.y - lift * smooth(0, 0.24, u), to.y, air.drop);
  state.width = mix(from.width * fit, to.width, settle) * near;
  state.height = mix(from.height * fit, to.height, settle) * near;
  state.clear = smooth(0, 0.17, u);
  state.print = smooth(0.06, 0.3, u);
  state.lift = air.height;
  state.shade = smooth(0.12, 0.7, air.fallen);
  // Both halves give to the wind, and the trailing corner follows late.
  state.bend = [0.42 * side * air.yaw, 0.1 * air.roll, -1.05 * air.pitch - 0.35 * air.height * develop, 1.2 * air.roll];
  state.curl = [-1.6 * (1 - develop) + 0.5 * side * air.yaw * develop, 1.15 * air.pitch * develop];
  angles.set(0.62 * air.pitch, 0, -(to.lean * Math.PI) / 180 * develop - side * 0.46 * air.roll, 'ZXY');
  state.pose.makeRotationFromEuler(angles);
  return state;
}

// Lay the paper, the drawing and the caption on the sheet as the page does.
// They are measured where they lie, so the two can change places. Without
// the stock only the drawing is left, on white.
export function printLeaf(leaf: HTMLElement, ratio: number, stock?: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  const w = leaf.offsetWidth,
    h = leaf.offsetHeight;
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const ink = canvas.getContext('2d')!;
  ink.scale(canvas.width / w, canvas.height / h);
  // The same paper and fold as in loose.css.
  const fold = ink.createLinearGradient(0, 0, w, 0);
  for (const [at, tone] of [[0.3, '#fff'], [0.496, '#ece8e2'], [0.504, '#fff'], [1, '#f8f6f3']] as const) fold.addColorStop(at, tone);
  ink.fillStyle = stock ? fold : '#fff';
  ink.fillRect(0, 0, w, h);
  ink.globalCompositeOperation = 'multiply';
  if (stock?.naturalWidth) {
    const paper = ink.createPattern(stock, 'repeat')!;
    paper.setTransform(new DOMMatrix().scale(720 / stock.naturalWidth));
    ink.fillStyle = paper;
    ink.fillRect(0, 0, w, h);
  }
  const lean = leaf.style.rotate;
  leaf.style.rotate = 'none';
  const box = leaf.getBoundingClientRect();
  for (const image of leaf.querySelectorAll('img')) {
    const at = image.getBoundingClientRect();
    if (image.naturalWidth) ink.drawImage(image, at.left - box.left, at.top - box.top, at.width, at.height);
  }
  ink.globalCompositeOperation = 'source-over';
  const words = document.createTreeWalker(leaf, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = words.nextNode(); node; node = words.nextNode()) {
    const style = getComputedStyle(node.parentElement!);
    ink.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ink.fillStyle = style.color;
    if ('letterSpacing' in ink) ink.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    for (const word of node.nodeValue!.matchAll(/\S+/g)) {
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const at = range.getBoundingClientRect();
      const metrics = ink.measureText(word[0]);
      const rise = metrics.fontBoundingBoxAscent,
        fall = metrics.fontBoundingBoxDescent;
      ink.fillText(word[0], at.left - box.left, at.top - box.top + (at.height - rise - fall) / 2 + rise);
    }
  }
  leaf.style.rotate = lean;
  return canvas;
}

export function printTexture() {
  const texture = new CanvasTexture(document.createElement('canvas'));
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 8;
  return texture;
}

export const leafState = (): LeafState => ({
  x: 0, y: 0, width: 1, height: 1, clear: 0, print: 0,
  bend: [0, 0, 0, 0], curl: [0, 0], lift: 1, shade: 0, pose: new Matrix4(),
});
