// One frame per measured cut. Each crest has its own direction and phase.
attribute vec4 rim;    // cross-grain normal, edge id, stack
attribute vec4 hinge;  // chapter, binding distance, left and right widths
attribute vec2 tip;    // outer boundary and end of a crease
uniform vec4 uHand;    // camera-space x, y, target stack, pressure
uniform sampler2D uContacts;
uniform vec2 uAxis;
uniform vec2 uRun;     // thumb position in the local stack, leading wave
uniform vec2 uArrival; // x, strength
varying vec2 vUv;
varying vec3 vFace;
varying vec2 vLight;
varying float vBank;

void main() {
  vec2 n = rim.xy;
  vec2 edge = vec2(position.x + 793., 496. - position.y);
  vUv = vec2(edge.x/1586.,1.-edge.y/992.);
  float i = floor(hinge.x);
  float t = hinge.y;
  // A triangle connecting the two banks of an open cut would stretch a
  // few millimeters of white paper all the way across the printed sheet.
  vBank = step(uChapters.x,hinge.x) * step(.005,uOpen.x);
  float bound = 1.-smoothstep(.12,1.7,abs(hinge.x-uChapters.x));
  float freedom = 1.-bound*smoothstep(.005,.16,uOpen.x);
  vec3 m = movePage(i,t);
  bool split = isOpenSeam(i+1.);
  if(!split) m=mix(m,movePage(i+1.,t),fract(hinge.x));

  vec3 p = position + m;
  vec2 center = vec2(793.,496.) + (modelMatrix*vec4(p,1.)).xy*vec2(1.,-1.);
  vec2 offset = center-uHand.xy;
  // The sign of a traced normal can reverse at an inflection. Project
  // the gesture into its frame without a sudden 180 degree change.
  vec2 axis = normalize(uAxis + vec2(.00001,0.));
  float parallel = dot(n,axis);
  vec2 normal = axis + .29 * parallel * (n-parallel*axis);
  float across = dot(axis,offset);
  float along = dot(vec2(-axis.y,axis.x),offset);
  float near = 1. - smoothstep(.06,1.,length(vec2(across/70.,along/103.)));
  float isolation = 1.-step(.25,abs(rim.w-uHand.z));
  float amount = uHand.w * isolation * near * freedom;
  // Time of release follows the actual crest, including the angle of the fan.
  float tooth = .5 * (hinge.z + hinge.w);
  // One release time per actual cut. Keep its bent ends bound so the
  // ripple follows the fan instead of crossing it in a straight stripe.
  float phase = sin(rim.z*3.72)*.85;
  float distanceToFold = dot(normal,offset);
  if (amount>.001) {
    vec4 grip = texelFetch(uContacts,ivec2(int(rim.z),0),0);
    vec2 origin = (modelMatrix*vec4(grip.xyz,1.)).xy*vec2(1.,-1.)+vec2(793.,496.);
    float gap = dot(axis,origin-uHand.xy)-distanceToFold;
    float strength = grip.w*parallel*parallel*(1.-smoothstep(26.,89.,abs(along)));
    distanceToFold += clamp(gap,-4.,4.)*.64*strength;
  }
  float d = distanceToFold - uRun.x + phase*.42;
  float rolled = exp(-d*d/248.);
  float press = amount * (.48 + .52*rolled);
  float fan = amount * (9.4 * tanh(d*.123) - uRun.y * 5.4 * rolled);
  float a = (edge.x + m.x - uArrival.x + phase*3.) / 96.;
  float impulse = exp(-a*a*.52) * uArrival.y * freedom;
  float entry = impulse * sin(a*2.44);
  float lift = tip.x * (press + .20*impulse);
  float turn = tip.x * fan;
  vec2 surface = normal * turn + n*(1.95*entry*tip.x);
  p.xy += vec2(surface.x,-surface.y);
  p.z += 16. + 19.*lift*(.77+.23*tip.y) + .56*abs(turn);
  vFace = vec3(clamp(tooth,2.,7.), turn, lift);
  vLight = vec2(tip.x * (amount + .45*impulse), dot(n,vec2(-.54,-.82)));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  // Keep the moving skin just in front of the book block even in a
  // deep cleft. Camera-space depth bias preserves registration in XY.
  gl_Position.z -= .078 * gl_Position.w;
}
