attribute vec4 page;
uniform vec3 uOpen;
uniform vec3 uChapters;
uniform float uScroll;
uniform sampler2D uBends;
uniform float uTouch;
varying vec2 vUv;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
varying vec2 vTurn;

// The base of each strip stays in the binding. Towards the fore-edge it
// bends, twists in depth and presents a little of the reverse to the light.
vec3 flex(vec4 leaf, float t) {
  float hinge = 1. - smoothstep(.48,.995,t);
  float thumb = exp(-9. * (t-uTouch)*(t-uTouch));
  float corner = 1. - .62 * t + thumb * .16;
  float curl = leaf.w * (thumb * .62 + .38);
  return vec3(
    (leaf.x * corner + leaf.z * (.92 - t * 1.6 + .35 * sin(t * 9.2))) * hinge,
    (leaf.y * (1. - .44*t) + leaf.z * sin(4. * t) - 5. * curl) * (.16 + .84 * hinge),
    (44. * curl + .42 * leaf.y + 1.45 * leaf.z) * hinge
  );
}
vec4 motionAt(float i) { return texelFetch(uBends, ivec2(int(i), 0), 0); }

// Open at one seam. The outside leaves travel with the stack, the next
// six turn more sharply. Both edges stay joined at the lower binding.
vec3 openBook(float i, float t, float mark, float strength, float span) {
  float side = step(mark, i);
  float spread = abs(i - mark + .5) - .5;
  float edge = 1.0 - smoothstep(0.0, 9.0, spread);
  float distanceFalloff = exp(-spread * .034);
  float bend = 1.0 - smoothstep(.1, .88, t);
  float pull = (side - .41) * (distanceFalloff + .42 * (1.0 - distanceFalloff));
  // The thin marker in the first chapter has a scalloped edge.
  if (span < 100.0) {
    bend = (1.0 - smoothstep(.66, .99, t)) * (.92 + .14 * sin(13.2*t+.7) + .13 * sin(34.*t));
    pull = (side - .5) * distanceFalloff;
  } else {
    bend = (1.0 - smoothstep(.16, .86, t)) * (.94 + .095 * sin(t*17. - 2.) + .023 * sin(t*49.));
    float curved = .13 + .87 * exp(-spread * .035);
    pull = (side - .24) * curved;
    pull += side * curved * (.021 * sin(23. * t) + .12 * sin(6.*t) * t);
    if (side > .5) bend = mix(bend,.72,smoothstep(8.,36.,spread));
  }
  float movement = span * strength * bend;
  float dip = mark == uChapters.y ? edge * .072 : 0.;
  return movement * vec3(pull, side * .045 - edge * .01 - dip, edge * .135);
}
vec3 movePage(float i, float t) {
  vec3 a = openBook(i, t, uChapters.x, uOpen.x, 51.);
  vec3 b = openBook(i, t, uChapters.y, uOpen.y, 219.);
  vec3 c = openBook(i, t, uChapters.z, uOpen.z, 249.);
  // On departure, separate small gatherings around their lower hinges.
  float packet = floor(i / 18.0);
  float arc = sin(packet * 1.53);
  float tilt = (i - 64.) / 64.;
  float loose = uScroll * uScroll * (3.0 - 2.0 * uScroll);
  vec3 unfold = vec3((packet-3.) * 60. + 12.*arc,
                     63. * cos(packet * 1.12) - abs(tilt) * 48.,
                     105. * sin(packet * 1.68));
  return a + b + c + unfold * loose * (1.3 - 1.02 * t);
}
void main() {
  vUv = uv;
  vPage = page;
  float i = page.x;
  float t = page.y;
  float s = page.z;
  float leaf = page.w;
  vec3 p = position;
  vec4 bend = motionAt(i);
  vec3 right = movePage(i, t) + flex(bend, t);
  vec3 offset = right;
  vTurn = vec2(0., bend.w);
  if (leaf > .5) {
    vec3 left = movePage(i - 1., t) + flex(motionAt(i - 1.), t);
    float amount = i == uChapters.x ? uOpen.x : (i == uChapters.y ? uOpen.y : uOpen.z);
    float ripple = sin(s * 3.14159265);
    float wide = step(40., i);
    offset = mix(left, right, s);
    float breadth = max(0., right.x - left.x);
    float fly = leaf - 1.;
    float deployed = smoothstep(.0,32.,breadth) * wide;
    float sweep = pow(max(0.,1.-t/.84),.78);
    float trim = i == uChapters.y ? 34. : 0.;
    offset.z += ripple * (2. + breadth * .12);
    // The unbound part of each leaf lifts clear of the corrugated block.
    // A common swept surface keeps the leaves strictly in stack order.
    float depth = 542. - fly * 34. + 27. * ripple - 17. * t;
    offset.z = mix(offset.z, depth - p.z, deployed);
    float height = 7. + wide * (16. - trim + 14. * sin(5.3 * s - 2.) + 5. * sin(18. * s));
    offset.y += ripple * height * exp(-t * 7.) * amount;
    offset.y += ripple * 7. * sin(t * 14.) * amount;
    offset.x += ripple * 3. * sin(t * 23.) * amount;
    if (fly > .5) {
      // Light catches each returned edge as the page behind it turns.
      float splay = (1. + .10 * sin(t * 13. - fly * .41)) * sweep;
      offset.x += amount * s * (fly * 32. * splay);
      offset.y -= amount * s * (fly * (11. + 3. * fly) * splay);
      offset.y += amount * (sin(3.14159*s) * 11. - smoothstep(.87,1.,s)*12.) * exp(-t * 14.);
      offset.z -= (1.-s) * 15. * deployed;
    }
    vShade = vec2(amount, breadth);
  } else {
    // A turning sheet exposes its unprinted face and the neighbor beneath.
    // Keep the rest of the block nearly edge-on to the viewer.
    if (s > -.8) {
      vec4 nextBend = motionAt(i+1.);
      vec3 next = movePage(i + 1., t) + flex(nextBend, t);
      vec3 gap = next - right;
      bool seam = i+1. == uChapters.x || i+1. == uChapters.y || i+1. == uChapters.z;
      bool cut = mod(i + 1.,18.) < .5;
      float closed = seam ? 0. : (cut ? 1. - smoothstep(.0,.24,uScroll) : 1.);
      float f = clamp(s / .115, 0., 1.);
      float reveal = seam ? 0. : smoothstep(.6, 6.5, nextBend.x-bend.x) * (1.-smoothstep(.46,.92,t));
      float advance = mix(clamp(s * 11.,0.,1.),1.,closed);
      offset += gap * advance;
      // Give each lifted strip a curled, opaque face. Keep the exposed
      // part independent of the narrow cut edge and the deeper scroll cut.
      vTurn.x = reveal;
      offset -= gap * (reveal * (1.-f) * closed);
      offset.x -= reveal * (1.-f) * 6.4;
      float corner = reveal * exp(-t*10.);
      float curl = sin(3.14159*f);
      offset.x += reveal * f * 3.7 + corner * curl * (2.4 + 3.7*sin(i*1.8));
      offset.z += reveal * curl * 9.;
      offset.y += reveal * curl * (1. - t) * 2.5;
      offset.y -= corner * (f*f * (17. + 6. * sin(i*2.3)) + 5. * sin(i*3.7));
      offset.x += sin(max(0.,s) * 3.14159) * 58. * uScroll;
    }
    vec3 distances = abs(vec3(i+.5) - uChapters);
    float shadow = dot(exp(-distances * .46), uOpen);
    float warm = dot(exp(-distances * .23), uOpen);
    float fall = (1.-smoothstep(.28,.76,t));
    vShade = vec2(shadow * fall, warm * fall);
  }
  // Keep the crown of the arch inside the camera during a high lift.
  offset.y -= max(0., offset.y) * smoothstep(383.,501.,p.y) * .54;
  p += offset;
  vWorld = (modelMatrix * vec4(p, 1.)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
