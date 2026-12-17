uniform sampler2D uPaper;
uniform sampler2D uFilm;
uniform vec3 uChapters;
uniform float uScroll;
uniform vec2 uLight;
varying vec2 vUv;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
varying float vExposure;
uniform float uSpeech;
uniform float uMarkers;
uniform vec3 uOpen;

float grain(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z) - .5;
}
float line(float y, float start, float end, float feather) {
  return smoothstep(start-feather, start+feather, y) * (1. - smoothstep(end-feather, end+feather, y));
}
vec3 inkOnPaper(vec3 color, vec2 paper, float index) {
  float x = paper.x;
  float t = paper.y;
  if (index == uChapters.x) {
    // An ornamental voice waveform. No recordings or study data.
    vec2 v = vec2((x-.51)*.98, (t-.28) * 4.32 + .13 * x);
    float bar = floor(v.x * 37.);
    float height = .014 + .165 * exp(-.027 * bar * bar)
      + .12*exp(-.06 * (bar+8.)*(bar+8.)) + .084*exp(-.18*(bar-8.)*(bar-8.));
    height *= .65 + .42 * cos(bar*2.38);
    float ink = (1.-smoothstep(height-.007,height+.007,abs(v.y)))
      * (1.-smoothstep(.22,.43,abs(fract(v.x*37.)-.5))) * line(v.x,-.35,.37,.013);
    color = mix(color, vec3(.052,.046,.042), ink * smoothstep(.18,.86,uSpeech));
  }
  if (index == uChapters.z) {
    // Three contact prints, inked directly onto the curving orange leaf.
    float y = (t - .321 + .12 * x) / .121;
    float u = (x - .026) / .935 * 3.;
    float f = floor(u) + 2.;
    vec2 uv = vec2((mod(f, 4.) + fract(u)) / 4., 1. - (floor(f/4.) + .1 + .8 * y) / 2.);
    vec3 photo = texture2D(uFilm, uv, -.55).rgb;
    float mask = line(u,0.,3.,.007) * line(y,0.,1.,.007);
    float frame = line(fract(u),.011,.989,.012);
    color = mix(color, vec3(.043,.038,.036) + photo * frame * .985, mask);
  }
  if (index == uChapters.y) {
    // Striped grooves of a record, purely a typographic illustration.
    vec2 delta = (paper - vec2(.50,.232)) * vec2(1.,3.45);
    float r = length(delta);
    float deep = line(r,.125,.393,.006);
    float shine = abs(dot(normalize(delta+vec2(.001)),vec2(.35,-.935)));
    vec3 record = vec3(.059 + .117 * pow(shine, 8.) + .034*sin(r * 250.));
    color = mix(color, record, deep);
    color = mix(color, vec3(.13,.08,.06), 1. - smoothstep(.012,.025,r));
  }
  return color;
}
void main() {
  float i = vPage.x;
  float t = vPage.y;
  float d = vPage.z;
  vec3 light = normalize(vec3(-.51 + uLight.x*.18, .72 + uLight.y*.14, .75));
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  float diffuse = max(0., dot(light, normal));
  vec3 color;
  if (vPage.w > .5) {
    if (vShade.x < .005 || vShade.y < .45) discard;
    float fiber = grain(floor(vec2(235. * d, 863. * t)));
    float thickness = min(d, 1.-d);
    float across = i == uChapters.x ? 1. - d : d;
    float cover = 1. - .91 * exp(-across * 5.4);
    float warm = .86 + .068 * diffuse + fiber * .103;
    if (vPage.w > 1.5) {
      // Shade only the exposed width of this face. Its cut edge is
      // bright, the neighboring page casts a narrow warm contact shadow.
      float gap = (1.-d) / max(.03,vExposure);
      float lit = .23+.64*(1.-smoothstep(.0,1.31,gap));
      float binding = 1.-smoothstep(.41,.86,t)*.37;
      float edge = 1.-smoothstep(.0,.09,gap);
      float tint = .92+.075*diffuse+.052*cos(t*11.+vPage.w)+fiber*.042;
      color = vec3(1.,.954,.907) * lit * tint * binding;
      color += vec3(.18,.18,.16) * edge;
    } else {
      color = inkOnPaper(vec3(1.11,.381,.025), vec2(d,t), i);
      float pulp = grain(floor(vec2(118. * d + 1.6 * sin(108.*t),407.*t)));
      color *= (warm + .08 * sin(d*3.14) + .047 * sin(t*14.) + .046*pulp) * cover;
      color *= 1. - .28 * t * t;
      color += vec3(.22,.168,.105) * (1.-smoothstep(.0,.012,thickness));
    }
    color *= mix(.4, 1., smoothstep(0., .54, vShade.x));
  } else {
    // The narrow outer cut of each sheet carries the baked studio colour.
    // Occlusion at the new seam and directional light are evaluated live.
    vec3 edge = texture2D(uPaper, vUv, -.72).rgb;
    if (edge.r < .009 && (t < .05 || t > .94 || i < 8. || i > 117.)) discard;
    if (d < -.25) {
      color = edge * (1. - vShade.x * .36);
      color *= vec3(1. + vShade.y * .081, 1. - vShade.y * .06, 1. - vShade.y * .081);
      color *= 1. + (.026 * uLight.x * (vUv.x - .48) + .023 * uLight.y * vUv.y);
      // An exposed sliver of the two inactive bookmarks, at their actual
      // positions on the gathered paper. Leave the resting picture clean.
      if (uMarkers > .001) {
        vec3 mark = 1. - step(vec3(.2),abs(uChapters - (i+1.)));
        float lineWidth = smoothstep(-.72,-.59,d);
        float ink = dot(mark, 1.-uOpen) * uMarkers * lineWidth;
        ink *= smoothstep(.045,.085,t) * (1.-smoothstep(.275,.38,t));
        color = mix(color,vec3(1.,.30,.017)*(.78+.28*edge.r),ink);
      }
    } else {
      if (mod(i+1.01,18.) > .1 || uScroll < .001 || d > .46 || t < .022 || t > .979) discard;
      float occlusion = exp(-d * 9.2);
      float rough = grain(floor(vec2(342. * d, 963. * t)));
      float base = .74 + .24 * diffuse + rough * .033;
      color = vec3(1.,.951,.89) * base;
      color *= (.31 + .69 * occlusion) * (1. - vShade.x * .33);
      color = mix(vec3(.82,.77,.71), color, smoothstep(.0,.012,d));
      color *= mix(.32,1.,exp(-d*18.));
    }
  }
  gl_FragColor = vec4(color, 1.);
}
