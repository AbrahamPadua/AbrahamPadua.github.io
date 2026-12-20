attribute vec4 page;
attribute vec4 hull;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
varying float vExposure;
varying vec4 vHull;
varying vec3 vMaterial;
varying float vFree;
#ifdef HOME
uniform bool uProbe;
#endif
void main() {
  vFree=0.;
  vExposure = 0.;
  vPage = page;
  vMaterial=vec3(sheetUV,piece);
#ifdef HOME
  if (uProbe) vMaterial.xy=cutUV;
#endif
  vHull=vec4(mat3(modelMatrix)*hull.xyz,hull.w);
  float i=page.x, t=page.y, s=page.z, leaf=page.w;
  vec3 p = position;
  vec3 right=movePage(i,t);
  vec3 offset=right;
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
    // The orange fore-edge clears the neighbouring stack before the
    // page unrolls. Its foot stays tucked into the end of the binding.
    if (wide<.5) {
      float lift=(1.-smoothstep(.82,.99,t))*smoothstep(.002,.08,amount);
      float lip=hull.x*512.+17.+16.*ripple+uLift*45.;
      offset.z=mix(offset.z,lip-p.z,lift);
    }
    vShade = vec2(amount, breadth);
  } else {
    vec3 distances = abs(vec3(i+.5) - uChapters);
    float shadow = dot(exp(-distances * .46), uOpen);
    float fall = (1.-smoothstep(.48,.95,t));
    vShade = vec2(shadow * fall, 0.);
    // The raised insert shades the exposed side of the nearest pages.
    vShade.x+=.79*uOpen.x*exp(-abs(i+.5-uChapters.x)*.29)*fall;
    if (leaf<-.5) offset*=smoothstep(.55,1.,t);
    float loosen=smoothstep(0.,.52,uScroll);
    offset.x+=sin(sheetUV.x*3.14159265)*47.*loosen;
  }
  offset.y -= max(0., offset.y) * smoothstep(383.,501.,p.y) * .54;
  p += offset;
#ifdef HOME
  if(leaf<.5) {
    vShade.y=riffle(p,s,leaf,i);
    vShade.x+=1.17*partNeighbors(p,leaf);
  }
#endif
  vWorld = (modelMatrix * vec4(p, 1.)).xyz;
#ifdef ASSEMBLY
  vFlight=0.;
  if (uStage.w<1.) {
    gl_Position = assemble(p, page, vWorld,vHull,vFree);
    return;
  }
#endif
#ifdef UNFOLD
  gl_Position = unfoldLeaf(page, p, vWorld);
#else
  if (piece==uPull.w) {
    vec3 face;
    vWorld=drawOut(vWorld,face,vFree);
    vHull.xyz=mix(vHull.xyz,face,vFree);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
  if (leaf>.5 && i>40.) gl_Position.z -= .061 * gl_Position.w;
#endif
}
