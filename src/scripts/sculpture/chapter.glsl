// Shared by the book and its separately traced, moving edges.
uniform vec3 uOpen;
uniform vec3 uChapters;
uniform float uScroll;
uniform float uSpeech;
// A closed bookmark is just another sheet. Its fore-edge needs to stay
// joined as a different chapter pulls the two neighboring pages apart.
bool isOpenSeam(float i) {
  return (i == uChapters.x && uOpen.x > .005)
      || (i == uChapters.y && uOpen.y > .005)
      || (i == uChapters.z && uOpen.z > .005);
}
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
  if (span < 100.) {
    // Pull the Speech marker into a broad illustrated page on discovery.
    bend *= 1. + 2.65 * uSpeech * (1.-smoothstep(.25,.9,t));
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
