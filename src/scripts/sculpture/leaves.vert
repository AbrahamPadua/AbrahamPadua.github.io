attribute vec4 page;
varying vec2 vUv;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
void main() {
  vUv = uv;
  vPage = page;
  float i = page.x;
  float t = page.y;
  float s = page.z;
  float leaf = page.w;
  vec3 p = position;
  vec3 right = movePage(i, t);
  vec3 offset = right;
  if (leaf > .5) {
    vec3 left = movePage(i - 1., t);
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
      vec3 next = movePage(i + 1., t);
      vec3 gap = next - right;
      bool seam = i+1. == uChapters.x || i+1. == uChapters.y || i+1. == uChapters.z;
      bool cut = mod(i + 1.,18.) < .5;
      float closed = seam ? 0. : (cut ? 1. - smoothstep(.0,.24,uScroll) : 1.);
      float advance = mix(clamp(s * 11.,0.,1.),1.,closed);
      offset += gap * advance;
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
