#ifdef ASSEMBLY
uniform sampler2D uSheets;
uniform vec4 uStage;
uniform vec4 uLanding;
varying float vFlight;

vec4 assemble(vec3 bound, vec4 sheet, inout vec3 world, inout vec4 hull, inout float loose) {
  int id=int(piece);
  vec4 body=texelFetch(uSheets,ivec2(4,id),0);
  vec4 state=texelFetch(uSheets,ivec2(5,id),0);
  float f=state.x, free=state.y;
  vFlight=f;
  if (f>0.) {
    mat4 pose=mat4(texelFetch(uSheets,ivec2(0,id),0),texelFetch(uSheets,ivec2(1,id),0),
                   texelFetch(uSheets,ivec2(2,id),0),texelFetch(uSheets,ivec2(3,id),0));
    bool fan=state.w<0.;
    bool orange=sheet.w>.5 && sheet.x==uChapters.x;
    float phase=body.w;
    float gust=phase+7.5*f;
    float swing=sin(gust);
    float clear=smoothstep(.0,.49,f);
    vec2 size=vec2(abs(state.w),body.z);
    // The banks enter edge first and flex in a passing breeze. A
    // shorter gust catches the opposite corner on the approach.
    vec4 curve=vec4(.43*cos(gust*.66),.17*sin(gust*.96),
                    -1.38+1.03*swing,1.76*cos(gust+.57));
    float wind=(.57+.35*cos(phase*.58)+.23*swing)*free;
    float angle=fan ? -1.34+wind : -1.766-wind;
    float across=1.18*sin(gust+.86)*free;
    vec3 normal;
    if(orange) {
      // The leading tip is already moving when the renderer starts.
      // Peel the trailing corners apart as they clear the top edge.
      clear=smoothstep(.015,.42,f)*(1.-smoothstep(.5,.985,f));
      angle=-.46-.37*cos(5.2*f);
      across=-1.27;
      curve=vec4(.34,-.15,-1.6,1.35);
      // Both sides are exposed to the key light from the first frame.
      // The trailing corner has no neighbours casting a binding shadow
      // until the paper is almost seated.
      loose=max(clear,smoothstep(.18,.5,f));
    }
    vec3 leaf=flexPaper(cutUV,size,curve,vec2(angle,across),normal);
    if(fan) { leaf.xy=vec2(-leaf.y,leaf.x); normal.xy=vec2(-normal.y,normal.x); }
    vec3 paper=mix(bound,vec3(body.xy,orange?374.:131.)+leaf,clear);
    hull.xyz=mix(hull.xyz,mat3(modelMatrix)*mat3(pose)*normal,clear);
    if(sheet.w>.5 && !orange) loose=clear;
    world=(modelMatrix*pose*vec4(paper,1.)).xyz;
  }
  vec2 xy=world.xy*vec2(1.,-1.);
  float close=1.-smoothstep(.035,.455,uStage.w);
  vec2 focus=xy+vec2(226.,83.)*close;
  // Use a long lens for the passing sheets. As they bind, their
  // projection becomes the orthographic one used by the resting camera.
  const float focalLength=31928.;
  const float cameraZ=35360.;
  float nearLens=focalLength/(cameraZ-world.z*state.y);
  float path=mix(nearLens, .904/(1.-world.z/11200.),smoothstep(.0,2600.,-world.z));
  vec2 start=uStage.xy*.5+focus*uStage.z*(1.+.41*close)*path;
  vec2 rest=uLanding.xy+(.5+xy/vec2(1586.,992.))*uLanding.zw;
  float portrait=1.-smoothstep(.62,1.25,uStage.x/uStage.y);
  float approach=smoothstep(mix(.12,.29,portrait),.985,uStage.w);
  vec2 pixel=mix(start,rest,approach);
  return vec4((pixel/uStage.xy-.5)*vec2(2.,-2.),(-4200.-world.z)/6500.,1.);
}
#endif
