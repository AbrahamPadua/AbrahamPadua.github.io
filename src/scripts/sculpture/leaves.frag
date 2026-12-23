uniform sampler2D uFilm;
uniform vec3 uChapters;
uniform float uScroll;
uniform vec2 uLight;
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
    // Three scales of light. The lamp models each fold, daylight thins out
    // down in a groove, and the slot between two pages swallows the rest.
    // Work in linear light, so a shadow falls to black like a photograph.
    vec3 shell=normalize(vHull.xyz);
    float stack=step(-.5,vPage.w);
    float open=vHull.w;
    float well=smoothstep(.06,.82,open);
    float bank=smoothstep(-.32,.97,dot(shell,lamp));
    float side=max(0.,dot(shell,normalize(vec3(.82,-.12,.42))));
    float falloff=clamp(1.13-.00026*vWorld.x+.0002*vWorld.y,.88,1.3);
    float lit=falloff*(.86*pow(bank,1.5)*(.10+.90*well)+.12*open*(.62+.38*shell.y)+.14*side*open);
    lit+=(1.-stack)*(.03+.12*open);
    // Light runs further down between the pages of a crown than of a groove.
    float reach=mix(6.,mix(28.,20.,stack),well*(.35+.65*bank));
    float slot=1./(1.+pow(max(0.,d)/reach,1.6));
    // The thickness of the stock, seen edge on. It stays one fine line at
    // any angle and any resolution, and it still shows deep in a groove.
    float unit=max(abs(dFdx(vWorld.x)),.001);
    float inward=d/max(length(vec2(dFdx(d),dFdy(d))),.0001);
    float stock=1.35/unit;
    float cut=clamp(max(1.,stock)+.5-inward,0.,1.)*min(1.,stock);
    float light=.88*lit*slot;
    float lip=falloff*(.09+.46*bank*(.3+.7*well)+1.05*pow(bank,1.6)*well)+.06*(1.-stack);
    light=mix(light,max(light,lip),cut);
    light*=1.-vShade.x*.5;
    light+=.05*vShade.y*slot;
    float value=pow(light,.4545);
    float opened=vFree;
#ifdef ASSEMBLY
    opened=max(opened,smoothstep(.003,.235,vFlight));
#endif
    // Fibres in the coordinates of the sheet.
    float fibre=grain(floor(vMaterial.xy*vec2(438.,713.)));
    float tooth=grain(floor(vec2(vMaterial.x*203.+sin(vMaterial.y*511.),vMaterial.y*375.)));
    vec2 fibreUV=vMaterial.xy*vec2(58.,98.)+vec2(vMaterial.z*3.17,0.);
    fibreUV.y+=.53*sin(3.47*fibreUV.x+fibreUV.y*.81);
    float fluff=.019*fibre+.018*tooth+.093*pulpGrain(fibreUV);
    // In the stack no two pages catch the light alike, and none is quite flat.
    float own=.07*grain(vec2(vMaterial.z,7.))+.12*pulpGrain(vec2(vMaterial.x*17.+vMaterial.z*2.3,vMaterial.y*23.));
    fluff=mix(1.4*fluff+own,fluff*.9,opened);
    vec3 face=shell.z<0. ? -shell : shell;
    vec3 plane=normalize(mix(face,normal,.14));
    float sun=dot(plane,normalize(vec3(-.68,.77,.64)));
    float loose=.51+.434*smoothstep(-.61,.94,sun)+.045*face.z;
    loose-=.045*smoothstep(.5,1.,vMaterial.y);
    loose+=.015*sin(9.7*vMaterial.x+5.8*vMaterial.y);
    vec2 margin=min(vMaterial.xy,1.-vMaterial.xy)*vec2(435.,650.);
    float rim=1.-smoothstep(.14,1.8,min(margin.x,margin.y));
    value=mix(value,loose+.096*rim,opened);
    // Matte stock rolls off into a broad highlight.
    float excess=max(0.,value-.72);
    value=min(value,.72)+.25*(1.-exp(-excess/.25));
    value=clamp(value+fluff*value,.0,.986);
    // Cotton stock is nearly neutral in the light. Each bounce between two
    // pages warms it, so the middle tones glow and the shadows are brown.
    float warmth=.008+.25*pow(value,.6)*pow(1.-value,.8);
    color=value-vec3(0.,.52*warmth,warmth);
  }
#ifdef UNFOLD
  float shadow = vShadow.y * exp(-max(0.,vShadow.x)*1.85);
  color *= 1. - shadow*vec3(.94,1.,1.04);
#endif
#ifdef HOME
  color=looseLeaf(color,vHull.xyz);
#endif
  gl_FragColor = vec4(color, 1.);
#ifdef HOME
  if(uProbe) gl_FragColor=vec4((vMaterial.z+1.)/255.,vMaterial.xy,1.);
#endif
}
