#ifdef HOME
// The falling sheet is lit like the others when it leaves. By the time it
// lies flat it has exactly the color of the page element that replaces it.
uniform sampler2D uPrint;
varying vec3 vLeaf;  // position on the sheet, amount of print
// The drawing on the sheet in the hand. A page can turn over to either side,
// so both faces have it, the right way round.
uniform sampler2D uPencil;
uniform float uDrawn;
vec3 pencilled(vec3 sheet, float free) {
  vec2 dx=dFdx(vLeaf.xy), dy=dFdy(vLeaf.xy);
  if (uDrawn<.5 || free<=0.) return sheet;
  // Down the page is down the screen on a face that is not mirrored.
  bool back=dx.x*dy.y-dx.y*dy.x>0.;
  vec2 at=vec2(back ? 1.-vLeaf.x : vLeaf.x,1.-vLeaf.y);
  vec3 ink=textureGrad(uPencil,at,dx*vec2(back ? -1. : 1.,-1.),dy*vec2(back ? -1. : 1.,-1.)).rgb;
  return sheet*mix(vec3(1.),ink,smoothstep(0.,.3,free));
}
vec3 looseLeaf(vec3 sheet, vec3 hull) {
  if (vLeaf.z<=0.) return sheet;
  vec3 n=normalize(hull);
  float back=step(n.z,0.);
  n*=1.-2.*back;
  const vec3 lamp=vec3(-.419,.499,.758);
  float turn=dot(n,lamp)-lamp.z;
  float shade=min(1.004,1.+(turn<0. ? .4 : .3)*turn);
  vec3 stock=mix(texture2D(uPrint,vLeaf.xy).rgb,vec3(.905,.884,.862),back);
  return mix(sheet,stock*shade,vLeaf.z);
}
#endif
