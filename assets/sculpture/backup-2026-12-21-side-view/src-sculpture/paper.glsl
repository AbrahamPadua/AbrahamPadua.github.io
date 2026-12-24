// Develop the paper along an oblique crease. Arc length on each side of
// the inflection is conserved. Opposing curvatures give a travelling S bend.
// A second bend runs across the grain, lifting the unsupported corners.
attribute vec2 sheetUV;
attribute vec2 cutUV;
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
  // Roll a free corner back around a diagonal axis. This rotates the
  // tangent as well as the position, so the grazing light travels with
  // the turn. The centre of the page stays broad and readable.
  float corner=.34*clamp(curl.y*2.,-1.,1.);
  vec2 line=normalize(vec2(1.,corner));
  float over=max(0.,dot(p,line)-size.x*.39);
  float curve=clamp(curl.y,-2.,2.)*2.38/size.x;
  float theta=over*curve;
  if (over>0.) {
    vec2 tip=arcOfPaper(over,curve);
    float along=dot(normal.xy,line);
    normal.xy+=line*(along*(cos(theta)-1.)-normal.z*sin(theta));
    normal.z=normal.z*cos(theta)+along*sin(theta);
    p+=line*(tip.x-over-roll.y*sin(theta));
    roll.y=tip.y+roll.y*cos(theta);
  }
  float slope=curl.y/size.x;
  float yaw=curl.x+slope*p.x;
  vec2 bow=arcOfPaper(p.x,slope);
  vec2 xz=mat2(cos(curl.x),sin(curl.x),-sin(curl.x),cos(curl.x))*bow;
  xz+=roll.y*vec2(-sin(yaw),cos(yaw));
  normal.xz=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*normal.xz;
  return vec3(xz.x,p.y,xz.y);
}
