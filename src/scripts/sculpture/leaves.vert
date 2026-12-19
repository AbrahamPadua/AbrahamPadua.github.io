attribute vec4 page;
varying vec2 vUv;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
varying float vExposure;
void main() {
  vUv = uv;
  vExposure = 0.;
  vPage = page;
  float i = page.x;
  float t = page.y;
  float s = page.z;
  float leaf = page.w;
  vec3 p = position;
#ifdef ASSEMBLY
  bool trimmed = leaf < .5 && s < -.25;
  vec3 right = trimmed ? vec3(0.) : movePage(i, t);
#else
  vec3 right = movePage(i, t);
#endif
  vec3 offset = right;
  if (leaf > .5) {
    vec3 left = movePage(i - 1., t);
    float amount = i == uChapters.x ? uOpen.x : (i == uChapters.y ? uOpen.y : uOpen.z);
    float ripple = sin(s * 3.14159265);
    float wide = step(40., i);
    offset = mix(left, right, s);
    float breadth = max(0., right.x - left.x);
    float fly = leaf - 1.;
    float deployed = smoothstep(.0,.24,amount) * (1.-smoothstep(.36,.91,t)) * wide;
    float sweep = (1.-smoothstep(.0,.859,t))*(.91+.09*cos(9.*t));
    float trim = i == uChapters.y ? 34. : 0.;
    offset.z += ripple * (2. + breadth * .12);
    // The unbound part of each leaf lifts clear of the corrugated block.
    // A common swept surface keeps the leaves strictly in stack order.
    float depth = 487. - fly * 26. + 23. * ripple - 23. * t;
    offset.z = mix(offset.z, depth - p.z, deployed);
    float height = 7. + wide * (20. - trim + 12. * sin(5.3 * s - 2.) + 4. * sin(17. * s));
    offset.y += ripple * height * exp(-t * 7.) * amount;
    offset.y += ripple * 7. * sin(t * 14.) * amount;
    offset.x += ripple * 3. * sin(t * 23.) * amount;
    if (wide > .5) {
      // Round the free corner of each sheet. Its curled edge appears in
      // the gap underneath the previous one, then tapers into the hinge.
      float end = max(0.,1.-t/(.057+.014*fly));
      float arc = sqrt(max(0.,1.-end*end));
      float rolled = 32. * (1.-arc);
      float splay = (1. + .092 * sin(t * 13. - fly * .41)) * sweep;
      float room = (34. + 5.*sin(12.*t-1.)) * splay;
      float extension = fly * room * (.23 + .77 * arc);
      offset.x += amount * (s * (extension - rolled*s*s) - 6.2*deployed*(1.-s)*(1.-s));
      offset.y -= amount * s * fly * (8. + 2.55 * fly) * sweep * (1.-smoothstep(.16,.61,t));
      offset.y += amount * s * s * rolled * .22;
      offset.z -= (1.-s) * 15. * deployed * step(.5,fly);
      vExposure = amount*room / max(1.,breadth + amount*extension);
    }
    vShade = vec2(amount, breadth);
  } else {
    // A turning sheet exposes its unprinted face and the neighbor beneath.
    // Keep the rest of the block nearly edge-on to the viewer.
#ifdef ASSEMBLY
    if (trimmed) offset = attachment(i,t,s);
    else
#endif
    if (s > -.8) {
      vec3 next = movePage(i + 1., t);
      vec3 gap = next - right;
      bool seam = isOpenSeam(i+1.);
      bool cut = mod(i + 1.,18.) < .5;
      float closed = seam ? 0. : (cut ? 1. - smoothstep(.0,.24,uScroll) : 1.);
      float advance = mix(clamp(s * 11.,0.,1.),1.,closed);
#ifdef UNFOLD
      // The back of a white sheet belongs to the same side of a cut as
      // its fore-edge. It must never bridge the open orange bookmark.
      if (seam) advance = 0.;
#endif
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
#ifdef ASSEMBLY
  vFlight=0.;
  if (uStage.w<1.) {
    gl_Position = assemble(p, page, vWorld);
    return;
  }
#endif
#ifdef UNFOLD
  gl_Position = unfoldLeaf(page, p, vWorld);
#else
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  // Keep the folded tip above the underlying relief, even at oblique
  // angles. The stack gets one depth offset so its internal order holds.
  if (leaf>.5 && i>40.) gl_Position.z -= .061 * gl_Position.w;
#endif
}
