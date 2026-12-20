// Develop the paper along an oblique crease. Arc length on each side of
// the inflection is conserved. Opposing curvatures give a travelling S bend.
// A second bend runs across the grain, lifting the unsupported corners.
attribute vec2 sheetUV;
attribute float piece;
vec2 arcOfPaper(float distance, float slope) {
  float halfAngle=.5*distance*slope;
  float chord=abs(halfAngle)<.0005 ? distance : distance*sin(halfAngle)/halfAngle;
  return chord*vec2(cos(halfAngle),sin(halfAngle));
}
vec3 flexPaper(vec2 uv, vec2 size, vec4 bend, vec2 curl, out vec3 normal) {
  vec2 p=(uv-.5)*vec2(size.x,-size.y);
  vec2 axis=normalize(vec2(bend.x,1.));
  float d=dot(axis,p)-size.y*bend.y;
  float k=(d<0.?bend.z:bend.w)/size.y;
  vec2 roll=arcOfPaper(d,k);
  p+=axis*(roll.x-d);
  normal=vec3(-sin(d*k)*axis,cos(d*k));
  float slope=curl.y/size.x;
  float yaw=curl.x+slope*p.x;
  vec2 bow=arcOfPaper(p.x,slope);
  vec2 xz=mat2(cos(curl.x),sin(curl.x),-sin(curl.x),cos(curl.x))*bow;
  xz+=roll.y*vec2(-sin(yaw),cos(yaw));
  normal.xz=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*normal.xz;
  return vec3(xz.x,p.y,xz.y);
}
