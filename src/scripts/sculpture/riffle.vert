// Each traced rim has its own cross-section. The extrema of "s" are
// seated in the two neighboring valleys. Its crest can rise and turn.
attribute vec4 rim;    // cross-grain normal, valley flag, stack
attribute vec4 hinge;  // chapter, binding distance, left and right widths
attribute vec2 tip;    // taper at the two ends, individual phase
uniform vec4 uHand;    // rest-space x, y, target stack, pressure
uniform vec2 uAxis;
uniform vec2 uRun;     // thumb position in the local stack, leading wave
uniform vec2 uArrival; // x, strength
varying vec2 vUv;
varying vec3 vFace;
varying vec2 vLight;

void main() {
  float s = rim.z;
  vec2 n = rim.xy;
  vec2 edge = vec2(position.x + 793., 496. - position.y);
  vec2 source = edge;
  vUv = vec2(source.x/1586.,1.-source.y/992.);
  float i = floor(hinge.x);
  float t = hinge.y;
  vec3 m = movePage(i,t);
  bool split = i+1. == uChapters.x || i+1. == uChapters.y || i+1. == uChapters.z;
  if(!split) m=mix(m,movePage(i+1.,t),fract(hinge.x));

  vec3 p = position + m;
  vec2 center = edge + vec2(m.x,-m.y);
  vec2 offset = center - uHand.xy;
  float signN = dot(n,uAxis)<0. ? -1. : 1.;
  vec2 axis = normalize(uAxis);
  vec2 normal = mix(axis, signN*n, .17);
  float across = dot(axis,offset);
  float along = dot(vec2(-axis.y,axis.x),offset);
  float near = 1. - smoothstep(.06,1.,length(vec2(across/70.,along/103.)));
  float isolation = 1.-step(.25,abs(rim.w-uHand.z));
  float amount = uHand.w * isolation * near;
  // Time of release follows the actual crest, including the angle of the fan.
  float d = dot(normal,offset) - uRun.x + tip.y*.45;
  float rolled = exp(-d*d/260.);
  float press = amount * (.53 + .47*rolled);
  float fan = amount * (10. * tanh(d*.095) - uRun.y * 5.4 * rolled);
  float a = (center.x - uArrival.x + tip.y*3.) / 96.;
  float impulse = exp(-a*a*.52) * uArrival.y;
  float entry = impulse * sin(a*2.44);
  float lift = tip.x * (press + .20*impulse);
  float turn = tip.x * fan;
  // A valley is held by the binding and follows a little behind its edge.
  vec2 surface = normal * (turn * (1.-.025*s)) + n*(1.95*entry*tip.x);
  p.xy += vec2(surface.x,-surface.y);
  p.z += 16. + 19.*lift*(1.-.44*s) + .56*abs(turn);
  vFace = vec3(s, turn, lift);
  vLight = vec2(tip.x * (amount + .45*impulse), dot(n,vec2(-.54,-.82)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  // Keep the moving skin just in front of the book block even in a
  // deep cleft. Camera-space depth bias preserves registration in XY.
  gl_Position.z -= .078 * gl_Position.w;
}
