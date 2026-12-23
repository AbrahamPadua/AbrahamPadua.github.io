#ifdef HOME
// The departure. Every sheet has its own row of transforms, laid out like
// the arrival. The one that falls is steered in screen space instead, so
// that it can meet its resting place on the page exactly.
uniform sampler2D uFlight;
uniform vec3 uCascade;   // running, falling sheet, focal length
uniform mat4 uLeafPose;
uniform vec4 uLeafSize;  // width, height, freedom from the binding, squareness
uniform vec4 uLeafBend;
uniform vec3 uLeafCurl;  // yaw, transverse curl, print
varying vec3 vLeaf;

vec3 throughLens(vec3 p, vec3 center, float amount) {
  vec3 d=p-center;
  d.xy*=mix(1.,uCascade.z/(uCascade.z-d.z),amount);
  return center+d;
}
void disperse(vec3 bound, bool printed, inout vec3 world, inout vec4 hull, inout float loose) {
  vec3 normal;
  if (piece==uCascade.y) {
    float clear=uLeafSize.z;
    vec3 leaf=flexPaper(mix(cutUV,sheetUV,uLeafSize.w),uLeafSize.xy,uLeafBend,uLeafCurl.xy,normal);
    vec3 center=uLeafPose[3].xyz;
    vec3 free=throughLens((uLeafPose*vec4(leaf,1.)).xyz,center,1.);
    // Bring the whole sheet clear of its neighbours before it develops.
    world=vec3(mix(world.xy,free.xy,clear),mix(world.z,free.z,smoothstep(0.,.35,clear)));
    hull.xyz=mix(hull.xyz,mat3(uLeafPose)*normal,clear);
    loose=clear;
    vLeaf=vec3(sheetUV.x,1.-sheetUV.y,uLeafCurl.z);
    return;
  }
  int id=int(piece);
  vec4 state=texelFetch(uFlight,ivec2(5,id),0);
  float f=state.x, free=state.y;
  if (f<=0.) return;
  vec4 body=texelFetch(uFlight,ivec2(4,id),0);
  mat4 pose=mat4(texelFetch(uFlight,ivec2(0,id),0),texelFetch(uFlight,ivec2(1,id),0),
                 texelFetch(uFlight,ivec2(2,id),0),texelFetch(uFlight,ivec2(3,id),0));
  bool fan=state.w<0.;
  float gust=body.w+6.4*f;
  float clear=smoothstep(.0,.34,f);
  vec4 curve=vec4(.41*cos(gust*.62),.16*sin(gust*.94),-1.2+.95*sin(gust),1.55*cos(gust+.57));
  // Each page opens from its edge as the air takes it. White sheets turn
  // toward the lamp. The orange ones turn their print to the camera.
  float open=mix(-1.6,(printed ? -.5 : -2.5)+.42*sin(body.w*1.7),clear);
  vec3 leaf=flexPaper(cutUV,vec2(abs(state.w),body.z),curve*free,vec2(open,1.1*sin(gust+.86)*free),normal);
  if (fan) { leaf.xy=vec2(-leaf.y,leaf.x); normal.xy=vec2(-normal.y,normal.x); }
  vec3 paper=mix(bound,vec3(body.xy,0.)+leaf,clear);
  world=(modelMatrix*pose*vec4(paper,1.)).xyz;
  world=throughLens(world,(modelMatrix*pose*vec4(body.xy,0.,1.)).xyz,free);
  hull.xyz=mix(hull.xyz,mat3(modelMatrix)*mat3(pose)*normal,clear);
  loose=max(loose,clear);
}
#endif
