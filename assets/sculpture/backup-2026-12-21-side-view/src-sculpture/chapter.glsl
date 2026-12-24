// Shared by the book and its separately traced, moving edges.
uniform vec3 uOpen;
uniform vec3 uChapters;
uniform float uScroll;
uniform float uLift;
// A closed bookmark is just another sheet. Its fore-edge needs to stay
// joined as a different chapter pulls the two neighboring pages apart.
bool isOpenSeam(float i) {
  return (i == uChapters.x && uOpen.x > .005)
      || (i == uChapters.y && uOpen.y > .005)
      || (i == uChapters.z && uOpen.z > .005);
}
// The rear is held in the binding. Only the outer part flexes under
// the pressure from an insert, leaving the surrounding cuts together.
float bendWeight(float u,float t,float leaf) {
  return (leaf<-.5 ? smoothstep(.55,1.,t) : 1.) * (1.-smoothstep(.012,.51,u));
}
// The columns are the 127 sheet boundaries. Sample each of the three
// openings along the curve from the crown to the binding.
uniform sampler2D uSpreads;
vec3 movePage(float i, float t) {
  vec2 size = vec2(textureSize(uSpreads,0));
  vec2 uv = (vec2(i,t*(size.y/3.-1.))+.5)/size;
  vec4 first = texture2D(uSpreads,uv);
  vec3 a = first.xyz * uOpen.x * (1.+first.w*uLift);
  if (uScroll == 0. && uOpen.y == 0. && uOpen.z == 0.) return a;
  vec3 b = texture2D(uSpreads,uv+vec2(0.,1./3.)).xyz * uOpen.y;
  vec3 c = texture2D(uSpreads,uv+vec2(0.,2./3.)).xyz * uOpen.z;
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
