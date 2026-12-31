uniform sampler2D uFilm;
uniform vec3 uChapters;
uniform float uScroll;
uniform vec2 uLight;
uniform sampler2D uTraced;
uniform sampler2D uFibre;
varying vec4 vHull;
varying vec3 vMaterial;
varying float vFree;
#ifdef HOME
uniform bool uProbe;
#endif
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
#ifdef ASSEMBLY
varying float vFlight;
uniform vec4 uStage;
#endif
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
// Light scattered by uneven pulp. A continuous low-frequency variation
// runs beneath the finer speckle, in the coordinate system of the sheet.
float pulpGrain(vec2 p) {
  vec2 k=floor(p);
  vec2 f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(grain(k),grain(k+vec2(1.,0.)),f.x),
             mix(grain(k+vec2(0.,1.)),grain(k+1.),f.x),f.y);
}
float line(float y, float start, float end, float feather) {
  return smoothstep(start-feather, start+feather, y) * (1. - smoothstep(end-feather, end+feather, y));
}
// The light on the resting stack, traced by scripts/light-paper.mjs. A layer
// has 17 tiles of 181 sheets by 129 rows. Sixteen run into the page, close
// together at the cut, and the last is the cut edge. The lower layer holds
// the side light, so the balance can follow the tilt.
const vec2 LAMPS=vec2(1.0386,.2113);
float lightTile(float tile, vec2 at) {
  vec2 p=vec2(mod(tile,6.),floor(tile/6.))*vec2(181.,129.)+vec2(min(180.,floor(at.x+.5))+.5,.5+128.*clamp(at.y,0.,1.));
  const vec2 size=vec2(1086.,774.);
  float key=textureLod(uTraced,p/size,0.).r, side=textureLod(uTraced,(p+vec2(0.,387.))/size,0.).r;
  return dot(vec2(key*key,side*side)*LAMPS,vec2(1.-.16*uLight.x,1.+.3*uLight.x)+.06*uLight.y);
}
// The stack was traced closed. Where the sheets have parted, light runs
// further in, so read it from nearer the cut.
float tracedLight(vec3 at, float parted) {
  float s=15.*pow(clamp(2.*min(at.x,1.-at.x),0.,1.),.33333)*(1.-.22*parted);
  float a=min(14.,floor(s));
  return mix(lightTile(a,at.zy),lightTile(a+1.,at.zy),s-a);
}
// Exposure and colour, fitted to the tones of assets/plates/brain.png. Light
// that has bounced between two pages is warm. The tip of a page lets some
// through and stays a cooler white.
vec3 develop(float light, float cool) {
  float x=pow(max(0.,light),1.25);
  float v=pow(min(1.,1.12*x/(x+.31)),.4545);
  float warmth=(.008+.27*pow(v,.6)*pow(1.-v,.8))*(1.-.5*cool);
  return v-vec3(0.,.52*warmth,warmth);
}
vec3 inkOnPaper(vec3 color, vec2 paper, float index) {
  float x = paper.x;
  float t = paper.y;
  if (index == uChapters.x) {
    // Audiosweep. Three inked wave fronts and a point for the listener.
    vec2 v = vec2(x-.59, (t-.258)*3.55 + .08*(x-.59));
#ifdef UNFOLD
    if (index == uCut) v = vPrint.xy * .66667;
#endif
    float r = length(v);
    float aa = clamp(fwidth(r)*.65,.002,.016);
    float ink = (1.-smoothstep(.032-aa,.032+aa,r));
    for (int j=1; j<=3; j++) {
      float d = abs(r - .108*float(j));
      ink += (1.-smoothstep(.009-aa,.009+aa,d));
    }
    color = mix(color, vec3(.052,.046,.042), min(1.,ink));
  }
  if (index == uChapters.z) {
    // Three contact prints, inked directly onto the curving orange leaf.
    float y = (t - .237 + .026 * x) / .101;
    float u = (x - .079) / .824 * 3.;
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
  vec3 lamp = normalize(vec3(-.51 + uLight.x*.18, .72 + uLight.y*.14, .75));
  vec3 normal = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  float diffuse = max(0., dot(lamp, normal));
  vec3 color;
  bool insert=vPage.w>.5;
#ifdef ASSEMBLY
  // Other inserts arrive with their unprinted backs to the camera.
  if (vFlight>0. && i!=uChapters.x) insert=false;
#endif
  if (insert) {
    // The illustration is at a fixed address on the uncut page. The
    // return and the white sheet in front of it conceal the print.
    vec3 bent=normalize(vHull.xyz);
    if(bent.z<0.) bent=-bent;
    diffuse=mix(max(0.,dot(bent,lamp)),diffuse,.056+.944*vFree);
    // Music and Attention are bound at their left edge. Their exposed
    // two fifths, and the print, are at the far end of the same UVs.
    float inward=d;
    float panel=i==uChapters.x ? d/.4 : 1.-inward/.4;
    float fiber=grain(floor(vec2(527.*d,863.*t)));
    float thickness=min(d,1.-d);
    float open=mix(vShade.y,1.,vFree);
    float deep=smoothstep(.40,.62,inward);
    vec3 stock=vec3(1.051,.342,.016);
#ifdef UNFOLD
    if(i==uCut) {
      stock=mix(stock,vec3(1.,.302,0.),smoothstep(.0,.83,uUnroll));
      stock=mix(stock,uPageColor,uWhite);
    }
#endif
    // A closed bookmark is plain stock. The other two inks come with the turn.
    float shown=i==uChapters.x ? 1. : max(smoothstep(.1,.4,vShade.x),vFree);
    color=mix(stock,inkOnPaper(stock,vec2(panel,t),i),shown);
    vec2 fibres=vec2(107.*d+4.8*sin(22.*t),198.*t+2.2*sin(d*20.));
    float pulp=pulpGrain(fibres);
    float cover=(.18+.82*open)*(1.-.58*deep*(1.-vFree))*(1.-.29*smoothstep(.38,.66,t)*(1.-vFree));
    float lightness=(.547+.574*diffuse+.06*fiber+.073*pulp)*cover*(1.-.18*t*t);
    float rim=1.-smoothstep(.0,.0054,thickness);
    rim=max(rim,(1.-smoothstep(.0,.002,t))*(1.-vFree)*.72);
#ifdef UNFOLD
    if (i==uCut) {
      float free=smoothstep(.0,.34,uUnroll);
      float angle=vRoll.x;
      float roll=.53+.47*cos(angle)+.18*sin(angle);
      float stockOnly=i==uChapters.z && vPrint.x>=vPrint.z && vPrint.x<=vPrint.w &&
        vPrint.y>=0. && vPrint.y<=1. ? 0. : 1.;
      roll+=.57*vRoll.y+(.09*fiber+.028*pulp)*(1.-uWhite)*stockOnly;
      lightness=mix(lightness,roll,free);
      rim*=1.-free;
    }
#endif
    lightness=mix(lightness,.81+.19*abs(dot(normal,lamp))+.068*fiber,vFree);
    color=color*lightness+vec3(.283,.26,.113)*rim;
  } else {
    // The light in the bound stack was traced once, page by page. The lamps
    // are kept apart, so the balance follows the tilt.
    vec3 shell=normalize(vHull.xyz);
    float inward=d/max(length(vec2(dFdx(d),dFdy(d))),.0001);
    float parted=smoothstep(0.,.52,uScroll);
#ifdef ASSEMBLY
    parted=max(parted,1.-smoothstep(.5,1.,uStage.w));
#endif
    float light=tracedLight(vMaterial,parted);
    // The thickness of the stock, seen edge on. It stays one fine line at
    // any angle and any resolution.
    float unit=max(abs(dFdx(vWorld.x)),.001);
    float stock=1.2/unit;
    float cut=clamp(max(1.,stock)+.5-inward,0.,1.)*min(1.,stock);
    if(cut>0.) light=mix(light,max(light,1.9*lightTile(16.,vMaterial.zy)),cut);
    // A white card below lifts the stem and the cerebellum off the black.
    light*=mix(2.3,1.,step(-.5,vPage.w));
    light*=1.-vShade.x*.5;
    light+=.05*vShade.y/(1.+max(0.,d)/20.);
    // Pulp and long fibres, foreshortened with the page. Raking light
    // brings them out, so they fade in the dark and on the cut edge.
    vec2 weave=vec2(vMaterial.x*1.05,vMaterial.y*4.6)+fract(vMaterial.z*vec2(.618,.382));
    float fibre=texture2D(uFibre,weave).r-.5;
    float cloud=texture2D(uFibre,weave.yx*.21+.3).r-.5;
    light*=1.+(.42*fibre+.26*cloud)*(1.-.8*cut);
    // No two sheets are quite the same white.
    light*=1.+.07*grain(vec2(vMaterial.z,7.));
    vec3 lit=develop(light,max(cut,1.-smoothstep(0.,14.,d)));
    float opened=vFree;
#ifdef ASSEMBLY
    opened=max(opened,smoothstep(.003,.235,vFlight));
#endif
    vec2 sheetFibre=vMaterial.xy*vec2(3.1,4.6)+fract(vMaterial.z*vec2(.618,.382));
    float fluff=.16*(texture2D(uFibre,sheetFibre).r-.5)+.1*(texture2D(uFibre,sheetFibre*.27).r-.5);
    vec3 face=shell.z<0. ? -shell : shell;
    vec3 plane=normalize(mix(face,normal,.14));
    float sun=dot(plane,normalize(vec3(-.68,.77,.64)));
    float loose=.51+.434*smoothstep(-.61,.94,sun)+.045*face.z;
    loose-=.045*smoothstep(.5,1.,vMaterial.y);
    loose+=.015*sin(9.7*vMaterial.x+5.8*vMaterial.y);
    vec2 margin=min(vMaterial.xy,1.-vMaterial.xy)*vec2(435.,650.);
    float rim=1.-smoothstep(.14,1.8,min(margin.x,margin.y));
    float value=loose+.096*rim;
    // Matte stock rolls off into a broad highlight.
    float excess=max(0.,value-.72);
    value=min(value,.72)+.25*(1.-exp(-excess/.25));
    value=clamp(value+fluff*value,.0,.986);
    // Cotton stock is nearly neutral in the light. Each bounce between two
    // pages warms it, so the middle tones glow and the shadows are brown.
    float warmth=.008+.25*pow(value,.6)*pow(1.-value,.8);
    color=mix(lit,value-vec3(0.,.52*warmth,warmth),opened);
  }
#ifdef UNFOLD
  float shadow = vShadow.y * exp(-max(0.,vShadow.x)*1.85);
  color *= 1. - shadow*vec3(.94,1.,1.04);
#endif
#ifdef HOME
  color=pencilled(color,vFree);
  color=looseLeaf(color,vHull.xyz);
#endif
  gl_FragColor = vec4(color, 1.);
#ifdef HOME
  if(uProbe) gl_FragColor=vec4((vMaterial.z+1.)/255.,vMaterial.xy,1.);
#endif
}
