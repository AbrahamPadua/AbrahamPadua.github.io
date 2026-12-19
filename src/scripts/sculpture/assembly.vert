// One row per physical cut. Matrices transform the original bound points
// in 3D. The front, side and folded tip share one pose and one bend.
uniform float uSegments;
#ifdef ASSEMBLY
attribute float piece;
uniform sampler2D uSheets;
uniform vec4 uStage;
uniform vec4 uLanding;
varying float vFlight;
#endif

// A cut through a triangle has the same barycentric displacement as that
// triangle. Interpolate the two edges and two rows of the original binding.
vec3 attachment(float i, float t, float s) {
  float row=min(floor(t*uSegments),uSegments-1.);
  float v=t*uSegments-row;
  float u=2.*(s+1.);
  float next=isOpenSeam(i+1.)?i:i+1.;
  float loose=mod(i+1.,18.)<.5 ? smoothstep(.0,.24,uScroll) : 0.;
  float a=row/uSegments, b=(row+1.)/uSegments;
  vec3 top=movePage(i,a), bottom=movePage(next,b);
  vec3 other=v>u ? movePage(i,b) : movePage(next,a);
  vec3 at=top*(1.-max(u,v))+bottom*min(u,v)+other*abs(u-v);
  if (loose>0.) at=mix(at,mix(top,movePage(i,b),v),loose);
  return at;
}

#ifdef ASSEMBLY
vec4 assemble(vec3 bound, vec4 sheet, inout vec3 world) {
  int id=int(piece);
  vec4 body=texelFetch(uSheets,ivec2(4,id),0);
  vec4 state=texelFetch(uSheets,ivec2(5,id),0);
  float f=state.x, free=state.y;
  float t=sheet.y, s=sheet.z;
  vFlight=f;
  if (f>0.) {
    mat4 pose=mat4(texelFetch(uSheets,ivec2(0,id),0),texelFetch(uSheets,ivec2(1,id),0),
                   texelFetch(uSheets,ivec2(2,id),0),texelFetch(uSheets,ivec2(3,id),0));
    vec3 paper=bound;
    vec2 delta=(paper.xy-body.xy)/body.z;
    float along=mix(delta.y,delta.x,state.w);
    float angle=along*4.6+body.w+f*5.7;
    float flex=min(body.z*.058,26.)*state.z;
    // The fine cuts in the cerebellar fan turn across the grain.
    paper.xy+=mix(vec2(1.,.12),vec2(.12,1.),state.w)*flex*sin(angle);
    paper.z+=flex*(1.6*cos(angle*.8)+.75*sin(6.28*along));
    if (sheet.w<-.5) {
      float width=-sheet.w-1.;
      // The air bends the unsupported back while the cut stays visible.
      float curl=sin(width*3.14159265);
      vec2 across=mix(vec2(1.,0.),vec2(0.,1.),state.w);
      vec2 drift=across*(6.*curl+width*9.*cos(angle*.77));
      vec2 flatten=delta*body.z*mix(vec2(.29,.093),vec2(.08,.35),state.w);
      float taper=smoothstep(0.,.44,1.-4.*along*along);
      paper.xy+=free*taper*(drift-width*flatten);
      paper.z+=curl*flex*.46*taper;
    }
    if (sheet.w>.5 && sheet.x!=uChapters.x) {
      // Only the edges of the other two folded inserts are exposed.
      paper.z-=s*free*243.;
      paper.x+=s*free*(13.+11.*cos(4.*t));
    }
    world=(modelMatrix*pose*vec4(paper,1.)).xyz;
  }
  vec2 xy=world.xy*vec2(1.,-1.);
  float close=1.-smoothstep(.035,.455,uStage.w);
  vec2 focus=xy+vec2(226.,83.)*close;
  // Use a long lens for the passing sheets. As they bind, their
  // projection becomes the orthographic one used by the resting camera.
  const float focalLength=31928.;
  const float cameraZ=35360.;
  vec2 start=uStage.xy*.5+focus*uStage.z*(1.+.41*close)*focalLength/(cameraZ-world.z*state.y);
  vec2 rest=uLanding.xy+(.5+xy/vec2(1586.,992.))*uLanding.zw;
  float portrait=1.-smoothstep(.62,1.25,uStage.x/uStage.y);
  float approach=smoothstep(mix(.12,.29,portrait),.985,uStage.w);
  vec2 pixel=mix(start,rest,approach);
  return vec4((pixel/uStage.xy-.5)*vec2(2.,-2.),(-4200.-world.z)/6500.,1.);
}
#endif
