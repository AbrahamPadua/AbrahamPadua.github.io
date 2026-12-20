uniform sampler2D uFilm;
uniform vec3 uChapters;
uniform float uScroll;
uniform vec2 uLight;
varying vec4 vHull;
varying vec3 vMaterial;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
#ifdef ASSEMBLY
varying float vFlight;
#endif
varying float vExposure;
uniform float uLift;
uniform float uMarkers;
uniform vec3 uOpen;
#ifdef UNFOLD
uniform float uCut;
uniform float uUnroll;
uniform float uWhite;
uniform float uFilmAspect;
uniform vec3 uPageColor;
varying vec4 vPrint;
varying vec2 vRoll;
varying vec2 vShadow;
#endif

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
    // Audiosweep. Three inked wave fronts and a point for the listener.
    vec2 v = vec2(x-.5, (t-.258)*3.55 + .13*(x-.5));
#ifdef UNFOLD
    if (index == uCut) v = vPrint.xy * .66667;
#endif
    float r = length(v);
    float aa = clamp(fwidth(r)*.65,.002,.016);
    float ink = (1.-smoothstep(.032-aa,.032+aa,r)) * smoothstep(.15,.43,uLift);
    for (int j=1; j<=3; j++) {
      float d = abs(r - .108*float(j));
      float start = .30 + .15*float(j);
      ink += (1.-smoothstep(.009-aa,.009+aa,d)) * smoothstep(start,start+.22,uLift);
    }
    color = mix(color, vec3(.052,.046,.042), min(1.,ink));
  }
  if (index == uChapters.z) {
    // Three contact prints, inked directly onto the curving orange leaf.
    float y = (t - .321 + .12 * x) / .121;
    float u = (x - .026) / .935 * 3.;
#ifdef UNFOLD
    if (index == uCut) {
      float flatness = smoothstep(.05,.94,uUnroll);
      float frame = floor(vPrint.x);
      float a = fract(vPrint.x);
      float crop = .5 + (vPrint.y-.5) * mix(.8,uFilmAspect,flatness);
      vec2 addr = vec2((mod(frame,4.) + a)/4., 1. - (floor(frame/4.)+crop)/2.);
      // Keep the derivative continuous across the atlas wrap between poses.
      vec2 continuous = vec2(vPrint.x/4.,-crop/2.);
      vec3 photo = textureGrad(uFilm,addr,dFdx(continuous),dFdy(continuous)).rgb;
      float edge = mix(.007, .5*fwidth(vPrint.x), flatness);
      float mask = line(vPrint.x,vPrint.z,vPrint.w,edge) * line(vPrint.y,0.,1.,mix(.007,.5*fwidth(vPrint.y),flatness));
      vec3 initial = vec3(.043,.038,.036) + photo*line(a,.011,.989,.012)*.985;
      color = mix(color,mix(initial,photo,flatness),mask);
    } else
#endif
    {
      float f = floor(u) + 2.;
      vec2 uv = vec2((mod(f, 4.) + fract(u)) / 4., 1. - (floor(f/4.) + .1 + .8 * y) / 2.);
      vec3 photo = texture2D(uFilm, uv, -.55).rgb;
      float mask = line(u,0.,3.,.007) * line(y,0.,1.,.007);
      float frame = line(fract(u),.011,.989,.012);
      color = mix(color, vec3(.043,.038,.036) + photo * frame * .985, mask);
    }
  }
  if (index == uChapters.y) {
    // Striped grooves of a record, purely a typographic illustration.
    vec2 delta = (paper - vec2(.50,.232)) * vec2(1.,3.45);
#ifdef UNFOLD
    if (index == uCut) delta = vPrint.xy*.786;
#endif
    float r = length(delta);
    float deep = line(r,.125,.393,.006);
    float shine = abs(dot(normalize(delta+vec2(.001)),vec2(.35,-.935)));
    vec3 record = vec3(.059 + .117 * pow(shine, 8.) + .034*sin(r * 250.));
#ifdef UNFOLD
    if (index == uCut) {
      float groove = .5+.5*cos((r/.786-.18)*314.159);
      float gradient = max(0.,1.-abs(dot(delta,vec2(.94,.36)))*2.65);
      vec3 vinyl = vec3((.032+.19*gradient)*(1.-.58*smoothstep(.55,.95,groove)));
      record = mix(record,vinyl,smoothstep(.25,1.,uUnroll));
      color = mix(color, vec3(1.,.302,0.), (1.-smoothstep(.12,.132,r))*smoothstep(.15,.95,uUnroll));
    }
#endif
    color = mix(color, record, deep);
    color = mix(color, vec3(.13,.08,.06), 1. - smoothstep(.012,.025,r));
  }
  return color;
}
void main() {
  // Sheet IDs are integers. Some drivers interpolate even a constant
  // varying a fraction off its value, breaking the ink mask mid-fold.
  float i = floor(vPage.x + .5);
  float t = vPage.y;
  float d = vPage.z;
  vec3 light = normalize(vec3(-.51 + uLight.x*.18, .72 + uLight.y*.14, .75));
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  float diffuse = max(0., dot(light, normal));
  vec3 color;
  if (vPage.w > .5) {
    bool gathered = vShade.y < .45;
#ifdef UNFOLD
    if (i == uCut && vPage.w < 1.5) {
      // Reveal the tucked foot continuously as it leaves the binding.
      gathered = gathered && t > .72 + .29*smoothstep(.01,.33,uUnroll);
    }
#endif
    if (vShade.x < .005 || gathered) discard;
    float fiber = grain(floor(vec2(235. * d, 863. * t)));
    float thickness = min(d, 1.-d);
    float across = i == uChapters.x ? 1. - d : d;
    float cover = 1. - .91 * exp(-across * 5.4);
    float warm = .86 + .068 * diffuse + fiber * .103;
    if (vPage.w > 1.5) {
#ifdef UNFOLD
      // Side lighting follows the lifted free edge. The gathered relief
      // underneath the flyleaf must not emboss its unprinted surface.
      diffuse = mix(diffuse,.66+.26*sin(2.7*d+1.7*t),smoothstep(.04,.38,uUnroll));
#endif
      // Shade only the exposed width of this face. Its cut edge is
      // bright, the neighboring page casts a narrow warm contact shadow.
      float gap = (1.-d) / max(.03,vExposure);
      float lit = .23+.64*(1.-smoothstep(.0,1.31,gap));
#ifdef UNFOLD
      float opened = .42 + .42*exp(-2.*(1.-d)) + .11*diffuse;
      lit = mix(lit,opened,smoothstep(.035,.4,uUnroll));
#endif
      float binding = 1.-smoothstep(.41,.86,t)*.37;
      float edge = 1.-smoothstep(.0,.09,gap);
      float tint = .92+.075*diffuse+.052*cos(t*11.+vPage.w)+fiber*.042;
      color = vec3(1.,.954,.907) * lit * tint * binding;
      color += vec3(.18,.18,.16) * edge;
    } else {
      vec3 stock = vec3(1.11,.381,.025);
#ifdef UNFOLD
      if (i == uCut) {
        stock = mix(stock,vec3(1.,.302,0.),smoothstep(.0,.83,uUnroll));
        stock = mix(stock,uPageColor,uWhite);
      }
#endif
      color = inkOnPaper(stock, vec2(d,t), i);
      float pulp = grain(floor(vec2(118. * d + 1.6 * sin(108.*t),407.*t)));
      float lightness = (warm + .08 * sin(d*3.14) + .047 * sin(t*14.) + .046*pulp) * cover * (1. - .28*t*t);
      float rim = 1.-smoothstep(.0,.012,thickness);
#ifdef UNFOLD
      if (i == uCut) {
        float free = smoothstep(.0,.49,uUnroll);
        float angle = vRoll.x;
        // Light follows the cylindrical lip, including the shadow the
        // backward-facing edge casts on the paper just underneath it.
        float roll = .53 + .47*cos(angle) + .18*sin(angle);
        float stockOnly = i == uChapters.z && vPrint.x>=vPrint.z && vPrint.x<=vPrint.w &&
          vPrint.y>=0. && vPrint.y<=1. ? 0. : 1.;
        roll += .06*vRoll.y + (.09*fiber + .028*pulp)*(1.-uWhite)*stockOnly;
        lightness = mix(lightness,roll,free);
        rim *= 1.-free;
      }
#endif
      color *= lightness;
      color += vec3(.22,.168,.105) * rim;
    }
    color *= mix(.4, 1., smoothstep(0., .54, vShade.x));
  } else {
    // Two scales of light. Sky and the large softbox fall on the curved
    // envelope of the stack. The cut edge, narrow opening and bent face of
    // this particular sheet set the fine highlight and contact shadow.
    vec3 shell=normalize(vHull.xyz);
    float key=dot(shell,light);
    float sky=smoothstep(.02,1.,vHull.w);
    float lamp=clamp(.974-.00021*vWorld.x+.00013*vWorld.y,.744,1.04);
    float lit=(.435+.62*smoothstep(-.86,.86,key))*(.24+.76*sky)*lamp;
    float edge=1.-smoothstep(.0,1.6,d);
    float slot=1./(1.+pow(max(.0,d)/21.,1.48));
    float fibre=grain(floor(vMaterial.xy*vec2(438.,713.)));
    float tooth=grain(floor(vec2(vMaterial.x*203.+sin(vMaterial.y*511.),vMaterial.y*375.)));
    float fluff=fibre*.046+tooth*.022;
    float side=.223+.735*slot+.043*diffuse;
    if(vPage.w< -1.5) side*=.83+.23*slot;
    float value=lit*side+edge*(.22-.12*lit)+fluff;
    value*=1.-vShade.x*.31;
    value+=.065*vShade.y*slot;
    float opened=0.;
#ifdef UNFOLD
    opened=.56*smoothstep(.03,.51,uUnroll);
#endif
#ifdef ASSEMBLY
    opened=smoothstep(.0,.35,vFlight);
#endif
    float loose=.54+.32*abs(dot(shell,light))+.073*shell.z+fluff;
    vec2 margin=min(vMaterial.xy,1.-vMaterial.xy)*vec2(435.,650.);
    float rim=1.-smoothstep(.14,1.8,min(margin.x,margin.y));
    value=mix(value,loose+.15*rim,opened);
    value=clamp(value,.05,1.);
    float warmth=mix(.047,.021,smoothstep(.47,.98,value))*smoothstep(0.,.29,value);
    color=value-vec3(.0,warmth,1.94*warmth);
    // An inactive bookmark is visible only in the crease of the page
    // immediately before it. Its printed leaf opens from that same line.
    if (uMarkers>.001 && vPage.w>-.5) {
      vec3 mark=1.-step(vec3(.2),abs(uChapters-(i+1.)));
      float ink=dot(mark,1.-uOpen)*uMarkers*(1.-smoothstep(3.,9.,d));
      ink*=smoothstep(.045,.085,t)*(1.-smoothstep(.275,.38,t));
      color=mix(color,vec3(1.,.30,.017)*(.78+.28*value),ink);
    }
  }
#ifdef UNFOLD
  float shadow = vShadow.y * exp(-max(0.,vShadow.x)*1.85);
  color *= 1. - shadow*vec3(.94,1.,1.04);
#endif
  gl_FragColor = vec4(color, 1.);
}
