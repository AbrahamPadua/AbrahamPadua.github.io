// One page on the desk. It hangs from the point under the hand and keeps its
// size. What has not been pulled past the slot is still folded down inside it.
uniform vec4 uGrip;       // origin in world units, position on the paper
uniform vec4 uPull;       // movement of the pin, lift, physical sheet id
uniform vec4 uBend;       // grain, inflection line, curvature at either end
uniform vec4 uCurl;       // yaw, transverse curl, rotation, hold of the slot
uniform float uRest;      // yaw of the bound page
uniform float uHeading;   // projected angle of the bound fore-edge
uniform vec3 uSize;       // width, height and stack
uniform vec3 uRim[65];    // the mouth of the slot, evenly spaced along it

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

// The mouth of the slot, from one end to the other.
vec3 slotEdge(float along) {
  float row=clamp(along,0.,1.)*64.;
  int j=min(63,int(row));
  return mix(uRim[j],uRim[j+1],row-float(j));
}
float alongSlot(vec2 p) {
  vec2 a=(modelMatrix*vec4(uRim[0],1.)).xy, b=(modelMatrix*vec4(uRim[64],1.)).xy;
  vec2 down=vec2(sin(uHeading),-cos(uHeading));
  return dot(p-a,down)/dot(b-a,down);
}
float fromPin() {
  return length((cutUV-uGrip.zw)*vec2(.62,1.));
}

// The whole page as the hand holds it, before the slot has its say. The
// folds of the bound page ease out of it on the way.
vec3 inHand(vec3 joined, vec3 slot, out vec3 normal) {
  vec3 leaf=fromGrip(cutUV,normal);
  mat2 turn=paperRotation(uCurl.z);
  normal.xy=turn*normal.xy;
  float begun=smoothstep(4.,12.,length(uPull.xy));
  float travel=fromPin();
  float buried=smoothstep(.01,.06,sheetUV.x)*(1.-exp(-360.*travel*travel));
  joined.xy=mix(joined.xy,slot.xy,buried*smoothstep(0.,6.,length(uPull.xy)));
  vec2 bound=(cutUV-uGrip.zw)*vec2(uSize.x*cos(uRest),-uSize.y);
  // Along the slot they go at once, sideways they take their time.
  mat2 heading=paperRotation(uHeading);
  vec2 folds=(joined.xy-uGrip.xy)*heading-bound;
  folds*=1.-vec2(smoothstep(0.,.6,uPull.z),smoothstep(0.,40.,length(uPull.xy)));
  vec2 p=uGrip.xy+uPull.xy+turn*leaf.xy+heading*folds;
  // An open bookmark ends below 490 and the shadow falls on a plane at 500.
  return vec3(p,mix(joined.z,812.+leaf.z*.57,begun));
}

// Paper short of the slot turns down into it over a soft bend. Seen from the
// front it is then edge on, so only what the hand has pulled out shows.
vec3 throughSlot(vec3 p, vec3 slot, inout vec3 normal, out float free) {
  float hold=abs(uCurl.w), side=uCurl.w<0. ? -1. : 1.;
  vec2 over=side*vec2(cos(uHeading),sin(uHeading));
  float d=dot(p.xy-slot.xy,over);
  float pulled=length(uPull.xy);
  float bend=clamp(.5*pulled,.5,30.);
  float slope=clamp((d+bend)/(2.*bend),0.,1.);
  float clear=d>bend ? d : slope*slope*bend;
  // Only the pin stays under the hand whatever the slot does.
  float travel=fromPin();
  hold*=1.-exp(-90.*travel*travel);
  p.xy+=over*(clear-d)*hold;
  // The stem and the cerebellum start out from under the cortex.
  if (uSize.z<-.5) p.z=mix(slot.z+30.+.5*max(0.,d),p.z,smoothstep(.3,.9,uPull.z));
  p.z-=max(0.,-bend-45.-d)*40.*smoothstep(.97,1.,hold)*smoothstep(0.,12.,pulled);
  if (normal.z<0.) normal=-normal;
  float inside=hold*hold*hold;
  float angle=1.25*(1.-slope)*inside;
  float across=dot(normal.xy,over);
  normal.xy+=over*(across*(cos(angle)-1.)-normal.z*sin(angle));
  normal.z=normal.z*cos(angle)+across*sin(angle);
  normal.z=max(.01,normal.z);
  free=smoothstep(0.,12.,pulled)*mix(1.,.3+.7*smoothstep(-bend,bend+24.,d),inside);
  return p;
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
