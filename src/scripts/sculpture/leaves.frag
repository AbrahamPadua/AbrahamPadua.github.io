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
    vec2 v = vec2(x-.5, (t-.258)*3.55 + .13*(x-.5));
#ifdef UNFOLD
    if (index == uCut) v = vPrint.xy * .66667;
#endif
    v.y=mix(v.y,(t-.258)*1.385,vFree);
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
    float y = mix((t - .321 + .12 * x) / .121,(t-.279)/.226,vFree);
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
    delta.y=mix(delta.y,(t-.232)*1.385,vFree);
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
  bool insert=vPage.w>.5;
#ifdef ASSEMBLY
  // Other inserts arrive with their unprinted backs to the camera.
  if (vFlight>0. && i!=uChapters.x) insert=false;
#endif
  if (insert) {
    bool gathered = vShade.y < .45 && vFree<.02;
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
    float cover = 1. - .91 * exp(-across * (i==uChapters.x ? 4.2 : 5.4));
    float warm = .86 + .068 * diffuse + fiber * .064;
    if (vPage.w > 1.5) {
#ifdef UNFOLD
      // Side lighting follows the lifted free edge. The gathered relief
      // underneath the flyleaf must not emboss its unprinted surface.
      diffuse = mix(diffuse,.66+.26*sin(2.7*d+1.7*t),smoothstep(.04,.38,uUnroll));
#endif
      // Shade only the exposed width of this face. Its cut edge is
      // bright, the neighboring page casts a narrow warm contact shadow.
      float gap = (1.-d) / max(.03,vExposure);
      float lit = .34+.53*(1.-smoothstep(.0,1.31,gap));
      lit += .12*diffuse*(1.-smoothstep(.27,1.,d));
#ifdef UNFOLD
      float opened = .42 + .42*exp(-2.*(1.-d)) + .11*diffuse;
      lit = mix(lit,opened,smoothstep(.035,.4,uUnroll));
#endif
      float binding = 1.-smoothstep(.41,.86,t)*.37;
      float edge = 1.-smoothstep(.0,.09,gap);
      float tint = .92+.075*diffuse+.052*cos(t*11.+vPage.w)+fiber*.042;
      color = vec3(1.,.954,.907) * lit * tint * binding;
      color += vec3(.18,.18,.16) * edge;
      color = mix(color,vec3(1.,.965,.925)*(.56+.33*abs(dot(normal,light))+.05*fiber),vFree);
    } else {
      vec3 stock = vec3(1.051,.348,.021);
#ifdef UNFOLD
      if (i == uCut) {
        stock = mix(stock,vec3(1.,.302,0.),smoothstep(.0,.83,uUnroll));
        stock = mix(stock,uPageColor,uWhite);
      }
#endif
      color = inkOnPaper(stock, vec2(d,t), i);
      vec2 fibres = vec2(46.*d+4.8*sin(22.*t),198.*t+2.2*sin(d*20.));
      float pulp = pulpGrain(fibres);
      float lightness = (warm + .08 * sin(d*3.14) + .047 * sin(t*14.) + .081*pulp) * cover * (1. - .28*t*t);
      float rim = 1.-smoothstep(.0,i==uChapters.x ? .044 : .021,thickness);
#ifdef UNFOLD
      if (i == uCut) {
        float free = smoothstep(.0,.34,uUnroll);
        float angle = vRoll.x;
        // Light follows the cylindrical lip, including the shadow the
        // backward-facing edge casts on the paper just underneath it.
        float roll = .53 + .47*cos(angle) + .18*sin(angle);
        float stockOnly = i == uChapters.z && vPrint.x>=vPrint.z && vPrint.x<=vPrint.w &&
          vPrint.y>=0. && vPrint.y<=1. ? 0. : 1.;
        roll += .57*vRoll.y + (.09*fiber + .028*pulp)*(1.-uWhite)*stockOnly;
        lightness = mix(lightness,roll,free);
        rim *= 1.-free;
      }
#endif
      lightness=mix(lightness,.81+.19*abs(dot(normal,light))+.068*fiber,vFree);
      color *= lightness;
      color += (i==uChapters.x ? vec3(.27,.26,.079) : vec3(.22,.187,.111)) * rim;
    }
    color *= mix(.4, 1., smoothstep(0., .54, max(vShade.x,vFree)));
  } else {
    // Two scales of light. Sky and the large softbox fall on the curved
    // envelope of the stack. The cut edge, narrow opening and bent face of
    // this particular sheet set the fine highlight and contact shadow.
    vec3 shell=normalize(vHull.xyz);
    float key=dot(shell,light);
    float sky=smoothstep(.02,1.,vHull.w);
    float bounce=1.-smoothstep(-472.,-228.,vWorld.x);
    // Broad reflected light wraps around the paper near the windows.
    // Light diffuses further into the cut there than in the deep folds.
    float crown=smoothstep(74.,275.,vWorld.y);
    float fill=smoothstep(52.,339.,vWorld.x);
    float wrap=clamp(crown+fill*.89+.81*bounce,0.,1.);
    float lamp=clamp(1.-.00018*vWorld.x+.00011*vWorld.y,.82,1.09);
    float lit=(.347+.704*smoothstep(-.845,.908,key))*(.156+.844*sky)*lamp;
    lit+=bounce*(.151-.04*sky)+wrap*.028+crown*(.044+.038*sky);
    // The compressed edge traps light in the paper fibres. Its width
    // changes with the angle of the cut and the projected footprint.
    float footprint=clamp(fwidth(d),.5,22.);
    float contour=min(footprint,7.);
    float gleam=.77+.23*abs(shell.z);
    float edge=1.-smoothstep(.82,3.24+.33*contour,d);
    float width=23.7+5.8*wrap+7.*bounce+8.5*crown;
    if(vPage.w<-.5) width=vPage.w< -1.5 ? 27.3 : 22.4;
    // Fibre density changes gently on each sheet, including in the
    // darker channels. Keep the pattern in material coordinates.
    float sizing=1.03+.082*sin(4.86*vMaterial.z+6.7*t)+.063*cos(21.*t+2.04*vMaterial.z);
    // A grazing beam cuts across the exposed shoulder of the turn.
    float facingSlope=clamp(-.665*shell.x+.82*shell.y,-1.,1.);
    if(vPage.w>-.5) {
      float bank=smoothstep(.13,.91,facingSlope);
      width *= clamp(.881+0.5*bank+.143*lit,.815,2.);
      lit = lit*.93+(1.-min(.9,lit))*(.19+.81*sky)*bank*0.27;
      // Light reaches further down the exposed, upward turning pages.
      float curl=smoothstep(-.08,.92,shell.y)*smoothstep(.31,.84,vHull.w)*(1.-.67*crown);
      width*=1.+curl*0.32;
      lit+=curl*.227*(1.-lit*.67);
      lit*=1.-0.10*bounce*(1.-smoothstep(.36,.92,lit));
      // A turn changes the projected width of the exposed face.
      // Let the lamp reach further into the cut on its narrow side.
      width/=1.+clamp(uLight.x,-1.,1.)*.412;
    } else if (vPage.w< -1.5) {
      // Two facing groups of fourteen sheets. The recessed joint sees
      // mostly reflected light. The rounded ends clear the upper bank.
      // Mesh IDs 153–180 run from the upper to the lower rim.
      float leaf=(vMaterial.z-166.5)/13.5;
      float seam=abs(leaf);
      float root=1.-smoothstep(.02,.33,t);
      float tip=smoothstep(.59,1.,t);
      float upper=1.-smoothstep(-.02,.02,leaf);
      float bank=smoothstep(.46,.96,seam);
      // The upper bank shelters the lower half of the crease.
      float throat=exp(-pow(abs(leaf-.135)/.226,2.))*(1.-smoothstep(.21,.61,t));
      float bounceBack=exp(-pow(abs(leaf+.49)/.37,2.)-pow(abs(t-.235)/.27,2.));
      float tail=exp(-pow(abs(leaf-.25)/.18,2.))*(1.-smoothstep(.39,.69,t));
      width*=1.03+.08*upper+.48*root+.65*tip+.12*bounceBack;
      lit=mix(lit,.71,.86);
      lit*=.913+.04*upper-.31*bank-.135*root-(.24-.31*upper)*tip;
      lit+=bounceBack*.168+tail*.21;
      lit*=1.-.69*throat;
      lit*=1.-.19*smoothstep(.88,1.,t);
      lit*=1.-.32*bank*upper*(1.-root);
    }
    width*=sizing;
    float slot=1./(1.+pow(max(.0,d)/width,2.05-.40*wrap));
    float fibre=grain(floor(vMaterial.xy*vec2(438.,713.)));
    float tooth=grain(floor(vec2(vMaterial.x*203.+sin(vMaterial.y*511.),vMaterial.y*375.)));
    vec2 fibreUV=vMaterial.xy*vec2(58.,98.)+vec2(vMaterial.z*3.17,0.);
    fibreUV.y+=.53*sin(3.47*fibreUV.x+fibreUV.y*.81);
    float pulp=pulpGrain(fibreUV);
    float fluff=.019*fibre+.018*tooth+.093*pulp;
    float side=.096+.865*slot+.025*diffuse;
    if (vPage.w<-.5) side*=vPage.w< -1.5 ? .746+.212*slot : .94;
    float cutLight=vPage.w< -1.5 ? .48-.34*lit : .253-.243*lit;
    float value=lit*side+edge*cutLight*gleam;
    if(vPage.w>-.5) {
      float backlight=bounce*.019+crown*.052+fill*.066;
      value+=.052*bounce*(1.-slot)+backlight*smoothstep(.11,.40,value)+.045*bounce;
    }
    value+=.022*sky*slot;
    if (vPage.w<-.5 && vPage.w>-1.5) {
      // The narrowing stem picks up light reflected off the desk.
      float paper=smoothstep(.16,.99,t);
      value+=paper*.179*(.51+.49*slot);
    }
    if(vPage.w < -1.5) value+=.029*slot+.018;
    value*=1.-vShade.x*.31;
    value+=.065*vShade.y*slot;
    float opened=vFree;
#ifdef ASSEMBLY
    opened=max(opened,smoothstep(.003,.235,vFlight));
#endif
    vec3 face=shell.z<0. ? -shell : shell;
    vec3 plane=normalize(mix(face,normal,.14));
    float sun=dot(plane,normalize(vec3(-.68,.77,.64)));
    float loose=.51+.434*smoothstep(-.61,.94,sun)+.045*face.z;
    loose-=.045*smoothstep(.5,1.,vMaterial.y);
    loose+=.015*sin(9.7*vMaterial.x+5.8*vMaterial.y);
    vec2 margin=min(vMaterial.xy,1.-vMaterial.xy)*vec2(435.,650.);
    float rim=1.-smoothstep(.14,1.8,min(margin.x,margin.y));
    value=mix(value,loose+.096*rim,opened);
    // The white stock scatters light back through the adjacent leaf.
    // Lift the facing surfaces without washing out the deepest seam
    // or the grain at the crest. Loose pages have no adjacent reflector.
    float facing=smoothstep(.17,.46,value)*(1.-smoothstep(.5,.78,value));
    float scatter=1.-smoothstep(-338.,185.,vWorld.x);
    value+=(.047+.048*scatter)*facing*(1.-opened);
    value+=.028*(1.-smoothstep(.105,.28,value))*(1.-opened);
    // Matte stock rolls off into a broad, warm highlight. Keep the
    // fibres visible even on the brightest ridge and either side of a turn.
    float excess=max(0.,value-.675);
    value=min(value,.675)+.243*(1.-exp(-excess/.243));
    // Catch the key on a thin curved rim of exposed paper. The angle
    // and projected width of the cut soften the transition into the face.
    float cut=(1.-smoothstep(.63,6.87+.90*footprint,d))*min(1.,4.57/footprint);
    float lipLight=.64+.376*smoothstep(.14,.81,lit);
    float finish=cut*gleam*(1.-opened);
    value+=max(.0,lipLight-value)*finish*.90;
    value=clamp(value+fluff*(.43+.57*value),.044,.986);
    // Keep the pigment constant as the camera goes from the full flight
    // to the close mobile crop. Only a little bounced light is warmer.
    float warmth=mix(.041,.023,smoothstep(.52,.96,value))*smoothstep(0.,.34,value);
    warmth+=.022*bounce*(1.-smoothstep(.62,.92,value))*(1.-opened);
    color=value-vec3(.0,warmth,1.94*warmth);
    // An inactive bookmark is visible only in the crease of the page
    // immediately before it. Its printed leaf opens from that same line.
    if (uMarkers>.001 && vPage.w>-.5 && vFree<.01) {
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
#ifdef HOME
  if(uProbe) gl_FragColor=vec4((vMaterial.z+1.)/255.,vMaterial.xy,1.);
#endif
}
