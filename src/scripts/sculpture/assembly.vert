#ifdef ASSEMBLY
uniform sampler2D uSheets;
uniform vec4 uStage;
uniform vec4 uLanding;
varying float vFlight;

vec4 assemble(vec3 bound, vec4 sheet, inout vec3 world, inout vec4 hull) {
  int id=int(piece);
  vec4 body=texelFetch(uSheets,ivec2(4,id),0);
  vec4 state=texelFetch(uSheets,ivec2(5,id),0);
  float f=state.x, free=state.y;
  vFlight=f;
  if (f>0.) {
    mat4 pose=mat4(texelFetch(uSheets,ivec2(0,id),0),texelFetch(uSheets,ivec2(1,id),0),
                   texelFetch(uSheets,ivec2(2,id),0),texelFetch(uSheets,ivec2(3,id),0));
    vec3 paper=bound;
    float phase=body.w;
    float scale=body.z;
    float gust=phase+f*8.2;
    float swing=sin(gust);
    float clear=smoothstep(.0,.43,f);
    vec2 size=vec2(abs(state.w),scale);
    vec4 curve=vec4(.33*cos(gust*.66),.19*sin(gust*.96),-1.84+.82*swing,1.96*cos(gust+.57));
    float signX=body.x < -355. ? -1. : 1.;
    float angle=-1.54+(.67+.51*sin(gust*.79)+.24*sin(phase*1.43))*free;
    vec3 normal;
    vec3 leaf=flexPaper(sheetUV,size,curve,vec2(angle,1.22*swing),normal);
    if (state.w<0.) { leaf.xy=vec2(-leaf.y,leaf.x); normal.xy=vec2(-normal.y,normal.x); }
    if (sheet.w<.5 || sheet.x!=uChapters.x) {
      paper=mix(paper,vec3(body.xy,120.)+leaf,clear);
      hull.xyz=mat3(modelMatrix)*mat3(pose)*normal;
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
