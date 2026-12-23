// One page on the desk. The pointer fixes a material point. The leading
// edge follows it first. Pressure reaches the gutter and free corners later.
uniform vec4 uGrip;       // origin in world units, position on the paper
uniform vec4 uPull;       // movement of the pin, lift, physical sheet id
uniform vec4 uBend;       // grain, inflection line, curvature at either end
uniform vec4 uCurl;       // yaw, transverse curl, rotation, fan
uniform float uHeading;   // projected angle of the bound fore-edge
uniform vec3 uSize;       // width, height and stack
uniform vec3 uRim[65];    // the bound fore-edge, from end to end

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

// The fore-edge at one height, read when the sheet is taken.
vec3 slotEdge(float v) {
  float row=clamp(v,0.,1.)*64.;
  int j=min(63,int(row));
  return mix(uRim[j],uRim[j+1],row-float(j));
}

// Draw the sheet out through its own slot. Paper that is still bound waits
// behind the fore-edge, where it covers nothing. It comes in front of the
// stack before it moves aside, so it never passes through another page.
vec3 drawOut(vec3 joined, vec3 slot, out vec3 normal, out float free) {
  vec3 leaf=fromGrip(cutUV,normal);
  float travel=length((cutUV-uGrip.zw)*vec2(.62,1.));
  float lift=uPull.z;
  // The paper around the pin follows the hand at once, the rest in turn.
  float near=exp(-6.*travel*travel);
  float delay=min(.28,.24*travel);
  float clear=smoothstep(delay,delay+.72,lift);
  float rise=smoothstep(0.,mix(.34,.08,near),lift);
  // Then the cut itself lets go of its folds. Only the pin stays put.
  float buried=mix(smoothstep(.01,.06,sheetUV.x),1.,smoothstep(.5,1.,rise))*(1.-pow(near,60.));
  joined.xy=mix(joined.xy,slot.xy,buried*smoothstep(0.,.5,rise));
  mat2 turn=paperRotation(uCurl.z);
  normal.xy=turn*normal.xy;
  vec2 p=mix(joined.xy+uPull.xy*near*rise,uGrip.xy+uPull.xy+turn*leaf.xy,clear);
  // An open bookmark ends below 490 and the shadow falls on a plane at 500.
  float front=mix(580.+.2*joined.z,812.+leaf.z*.57,clear);
  free=max(clear,near*rise);
  return vec3(p,mix(joined.z,front,smoothstep(.4,1.,rise)));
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
