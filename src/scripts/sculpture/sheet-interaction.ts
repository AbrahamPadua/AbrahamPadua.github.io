import {
  DoubleSide,
  Mesh,
  ShaderMaterial,
  WebGLRenderTarget,
  type OrthographicCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { width, height, type PaperStack } from './geometry';
import { pencilDrawings } from './drawings';
import { takeSheet, type Pin, type paperUniforms } from './paper-spring';
import paper from './paper.glsl?raw';
import pull from './pull.glsl?raw';

// Read the visible triangle, including its page number and material point.
// This one-pixel pass uses the actual lighting mesh, depth test, live
// parallax, riffle and bookmark occlusion. It only runs on a press.
function makePicker(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: OrthographicCamera,
  shadow: Mesh,
  data: ReturnType<typeof paperUniforms>,
  book: PaperStack,
  area: HTMLElement
) {
  const probe = new WebGLRenderTarget(1, 1);
  const pixel = new Uint8Array(4);
  function at(clientX: number, clientY: number): Pin | undefined {
    const frame = renderer.domElement.getBoundingClientRect();
    const x = clientX - frame.left,
      y = clientY - frame.top;
    if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return;
    const prev = renderer.getRenderTarget();
    try {
      camera.setViewOffset(frame.width, frame.height, x - 0.5, y - 0.5, 1, 1);
      shadow.visible = false;
      data.uProbe.value = true;
      renderer.setRenderTarget(probe);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(probe, 0, 0, 1, 1, pixel);
    } finally {
      shadow.visible = true;
      data.uProbe.value = false;
      camera.clearViewOffset();
      renderer.setRenderTarget(prev);
    }
    const sheet = book.sheets[pixel[0] - 1];
    if (!sheet) return;
    const box = area.getBoundingClientRect();
    return {
      x: ((clientX - box.left) / box.width - 0.5) * width,
      y: (0.5 - (clientY - box.top) / box.height) * height,
      u: pixel[1] / 255,
      v: pixel[2] / 255,
      sheet,
    };
  }
  // Picking has its own output color space, so it needs its own program.
  function warm() {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(probe);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(prev);
  }
  return { at, warm, dispose: () => probe.dispose() };
}

// Project the lifted surface down and to the right of the key light.
// Softness grows with the distance from the stack.
function contactShadow(data: ReturnType<typeof paperUniforms>) {
  return new ShaderMaterial({
    uniforms: data,
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: [
      paper,
      pull,
      `
      varying vec2 edge;
      void main(){
        vec3 n;
        float a;
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        p=inHand(p,(modelMatrix*vec4(slotEdge(alongSlot(p.xy)),1.)).xyz,n);
        p=throughSlot(p,(modelMatrix*vec4(slotEdge(alongSlot(p.xy)),1.)).xyz,n,a);
        edge=sheetUV;
        p.xy+=vec2(27.,-39.)*a+(sheetUV-.5)*vec2(41.,-46.)*a;
        p.z=500.;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    ].join('\n'),
    fragmentShader: `
      uniform vec4 uPull;
      uniform vec3 uSize;
      varying vec2 edge;
      void main(){
        vec2 q=min(edge,1.-edge);
        // A page of the stem or the cerebellum is above this plane later.
        float over=uSize.z<-.5 ? smoothstep(.7,.95,uPull.z) : smoothstep(.18,.62,uPull.z);
        float opacity=.44*over*smoothstep(.0,.105,min(q.x,q.y));
        gl_FragColor=vec4(0.,0.,0.,opacity);
      }
    `,
  });
}

interface Interaction {
  host: HTMLElement;
  area: HTMLElement;
  renderer: WebGLRenderer;
  camera: OrthographicCamera;
  scene: Scene;
  book: PaperStack;
  volume: Mesh;
  data: ReturnType<typeof paperUniforms>;
  signal: AbortSignal;
  ready: () => boolean;
  onChange: () => void;
  request: () => void;
}

export function sheetInteraction({
  host,
  area,
  renderer,
  camera,
  scene,
  book,
  volume,
  data,
  signal,
  ready,
  onChange,
  request,
}: Interaction) {
  const shade = contactShadow(data);
  const button = host.querySelector<HTMLButtonElement>('.pull-paper')!;
  button.hidden = false;
  const hold = new Mesh(book.sheets[0].geometry, volume.material);
  const shadow = new Mesh(hold.geometry, shade);
  hold.frustumCulled = shadow.frustumCulled = false;
  hold.renderOrder = 1;
  const picker = makePicker(renderer, scene, camera, shadow, data, book, area);
  const pencil = pencilDrawings(data, request);
  let press: { id: number; x: number; y: number; pin: Pin; dx: number; dy: number } | undefined;
  let active: ReturnType<typeof takeSheet> | undefined;
  let blockClick = false;
  let previous = 0;
  let keys = false;
  let pointer = false;

  function putBack() {
    if (!active) return;
    volume.remove(hold, shadow);
    book.detach();
    active = undefined;
    data.uPull.value.set(0, 0, 0, -1);
    pencil.hold(-1);
    host.removeAttribute('data-pulling');
    button.setAttribute('aria-pressed', 'false');
    keys = false;
    onChange();
    host.dispatchEvent(new Event('paperrest'));
    request();
  }
  function take(pin: Pin) {
    if (active) putBack();
    book.detach(pin.sheet);
    hold.geometry = shadow.geometry = pin.sheet.geometry;
    volume.add(hold, shadow);
    active = takeSheet(pin, data, volume.modelViewMatrix);
    pencil.hold(pin.sheet.id);
    previous = performance.now();
    host.dataset.pulling = String(pin.sheet.id);
    onChange();
    request();
    return active;
  }
  function dismiss() {
    if (active?.held) {
      active.release();
      previous = performance.now();
      request();
    }
  }
  function down(e: PointerEvent) {
    blockClick = false;
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      !ready() ||
      (e.target as Element).closest('button,.subjects,.introduction')
    )
      return;
    const pin = picker.at(e.clientX, e.clientY);
    if (!pin) return;
    pencil.fetch(pin.sheet.id);
    const regrab = active?.pin.sheet === pin.sheet;
    const current = data.uPull.value;
    press = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      pin,
      dx: regrab ? current.x : 0,
      dy: regrab ? current.y : 0,
    };
    host.setAttribute('data-grip', '');
  }
  function track(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    if (!pointer) {
      const touch = e.pointerType === 'touch';
      if (Math.hypot(dx, dy) < (touch ? 9 : 4)) return;
      if (touch && Math.abs(dx) < Math.abs(dy)) {
        end();
        return;
      }
      pointer = blockClick = true;
      host.setPointerCapture(e.pointerId);
      if (active?.pin.sheet === press.pin.sheet) {
        active.resume();
        previous = performance.now();
      } else take(press.pin);
    }
    const box = area.getBoundingClientRect();
    active?.move(press.dx + (width * dx) / box.width, press.dy - (height * dy) / box.height);
    request();
  }
  function end(e?: PointerEvent) {
    const id = press?.id;
    if (e && (e.pointerId !== id || (e.type === 'lostpointercapture' && e.target !== host))) return;
    press = undefined;
    host.removeAttribute('data-grip');
    if (id !== undefined && host.hasPointerCapture(id)) host.releasePointerCapture(id);
    if (pointer) dismiss();
    pointer = false;
  }
  function reset() {
    end();
    putBack();
  }

  host.addEventListener('pointerdown', down, { capture: true, passive: true, signal });
  window.addEventListener('pointermove', track, { capture: true, passive: true, signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    window.addEventListener(type, end, { capture: true, passive: true, signal });
  }
  host.addEventListener(
    'click',
    (e) => {
      if (blockClick && e.detail !== 0) {
        e.preventDefault();
        e.stopImmediatePropagation();
        blockClick = false;
      }
    },
    { capture: true, signal }
  );
  window.addEventListener('blur', reset, { signal });
  window.addEventListener('pagehide', reset, { signal });
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        end();
        dismiss();
      }
    },
    { signal }
  );

  // A single keyboard stop, with the same lit mesh and spring as a drag.
  // Arrows move the contact to the next visible cut, including the fan.
  let cursor: Pin | undefined;
  function sample(dx = 0, dy = 0) {
    const box = area.getBoundingClientRect();
    let x = cursor
      ? box.left + (cursor.x / width + 0.5) * box.width
      : Math.min(innerWidth * 0.51, box.left + box.width * 0.54);
    let y = cursor ? box.top + (0.5 - cursor.y / height) * box.height : box.top + 0.52 * box.height;
    for (let j = 0; j < 5; j++) {
      x += (dx * box.width * 8) / width;
      y += (dy * box.height * 8) / height;
      const next = picker.at(x, y);
      if (next && !next.sheet.kind && next.sheet !== cursor?.sheet) return next;
      if (!dx && !dy) dx = 5;
    }
  }
  function liftKey(pin: Pin) {
    cursor = pin;
    const page = take(pin);
    keys = true;
    button.setAttribute('aria-pressed', 'true');
    const far = Math.max(236, 0.85 * pin.sheet.breadth);
    page.move(pin.x > 0 ? far : -far, 70);
  }
  button.addEventListener(
    'click',
    () => {
      if (!ready()) return;
      if (keys) dismiss();
      else {
        const pin = cursor ?? sample();
        if (pin) liftKey(pin);
      }
    },
    { signal }
  );
  button.addEventListener(
    'keydown',
    (e) => {
      const dx = +(e.key === 'ArrowRight') - +(e.key === 'ArrowLeft');
      const dy = +(e.key === 'ArrowDown') - +(e.key === 'ArrowUp');
      if (!ready() || !(dx || dy) || e.repeat) return;
      e.preventDefault();
      putBack();
      const pin = sample(dx, dy);
      if (pin) liftKey(pin);
    },
    { signal }
  );
  button.addEventListener(
    'blur',
    () => {
      if (keys) dismiss();
      cursor = undefined;
    },
    { signal }
  );

  return {
    get active() {
      return !!active;
    },
    get captured() {
      return !!press || !!active?.held;
    },
    get bookmark() {
      return active?.pin.sheet.kind === 1;
    },
    update() {
      if (!active) return;
      const now = performance.now();
      const { moving, resting } = active.step((now - previous) * 0.001);
      previous = now;
      if (resting) putBack();
      else if (moving) request();
    },
    reset,
    /** Link the lifted sheet and its shadow before the first touch. */
    warm() {
      scene.add(shadow);
      renderer.compile(scene, camera);
      scene.remove(shadow);
      picker.warm();
    },
    dispose() {
      reset();
      button.hidden = true;
      picker.dispose();
      pencil.dispose();
      shade.dispose();
    },
  };
}
