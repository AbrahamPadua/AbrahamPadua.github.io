// One page on the desk. The pointer fixes a material point. The leading
// edge follows it first. Pressure reaches the gutter and free corners later.
uniform vec4 uGrip;       // origin in world units, position on the paper
uniform vec4 uPull;       // movement of the pin, lift, physical sheet id
uniform vec4 uBend;       // grain, inflection line, curvature at either end
uniform vec4 uCurl;       // yaw, transverse curl, rotation, fan
uniform float uHeading;   // projected angle of the bound fore-edge
uniform vec3 uSize;       // width, height and stack

mat2 paperRotation(float angle) {
  return mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
}

vec3 fromGrip(vec2 here, out vec3 normal) {
  vec3 ignore;
  vec3 pin=flexPaper(uGrip.zw,uSize.xy,uBend,uCurl.xy,ignore);
  vec3 local=flexPaper(here,uSize.xy,uBend,uCurl.xy,normal)-pin;
  mat2 heading=paperRotation(uHeading);
  normal.xy=heading*normal.xy;
  return vec3(heading*local.xy,local.z);
}

vec3 drawOut(vec3 joined, out vec3 normal, out float clear) {
  vec3 leaf=fromGrip(cutUV,normal);
  float travel=length((cutUV-uGrip.zw)*vec2(.62,1.));
  float delay=min(.28,.24*travel);
  clear=smoothstep(delay,delay+.72,uPull.z);
  float rise=smoothstep(.0,.48+.26*travel,uPull.z);
  // Turn both the still-curled and the open portions about the same
  // material point. Delay the corners slightly without moving that pin.
  float trail=min(.85,travel);
  float drag=min(.10*uSize.y,length(uPull.xy))*smoothstep(.0,.38,uPull.z);
  vec2 lag=uPull.xy/max(1.,length(uPull.xy))*drag*trail;
  vec2 bound=joined.xy-uGrip.xy-lag;
  mat2 turn=paperRotation(uCurl.z*(1.-.13*trail*(1.-clear)));
  normal.xy=turn*normal.xy;
  vec2 p=uGrip.xy+uPull.xy+turn*mix(bound,leaf.xy,clear);
  float z=mix(joined.z,812.+leaf.z*.57,rise);
  return vec3(p,z);
}

// The first few neighboring edges spring apart around the pull. The
// shadow is deepest at the crease vacated by the paper, in its own stack.
float partNeighbors(inout vec3 p, float stack) {
  float n=piece-uPull.w;
  if (uPull.w<0. || stack!=uSize.z || n==0. || abs(n)>6.) return 0.;
  float local=length((modelMatrix*vec4(p,1.)).xy-uGrip.xy);
  float reach=1.-smoothstep(20.,clamp(uSize.y*.78,42.,284.),local);
  float gap=smoothstep(.02,.65,uPull.z)*reach*exp(-.58*(abs(n)-1.));
  p.xy+=(stack< -1.5 ? vec2(0.,-1.) : vec2(1.,0.))*sign(n)*gap*6.;
  return gap;
}
