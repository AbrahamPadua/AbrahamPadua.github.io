// The same bound points and page UVs as the homepage. Use screen units
// only for the last, flat state, measured against the finished article.
attribute float piece;
uniform sampler2D uPoses;
uniform vec2 uViewport;
uniform vec4 uPlate;
uniform vec4 uTarget;
uniform vec2 uFilmGrid;
uniform float uCut;
uniform float uUnroll;
varying vec4 vPrint;
varying vec2 vRoll;
varying vec2 vShadow;

mat4 leafPose(int n) {
  return mat4(texelFetch(uPoses,ivec2(0,n),0), texelFetch(uPoses,ivec2(1,n),0),
              texelFetch(uPoses,ivec2(2,n),0), texelFetch(uPoses,ivec2(3,n),0));
}

vec2 onPlate(vec3 point) {
  return uPlate.xy + (.5 + point.xy / vec2(1586., -992.)) * uPlate.zw;
}

// Bend the final length of each side about a cylinder. Arc length is
// conserved through the rolled lip and its normal turns with the sheet.
vec3 curl(float x, float breadth, float bend) {
  float arc = max(.01, min(breadth * .19, uViewport.y * .21));
  float distance = max(0., abs(x) - (.5*breadth - arc));
  float angle = 2.78 * bend;
  float radius = arc / max(angle, .001);
  float theta = distance / radius;
  return vec3(x - sign(x) * (distance - radius*sin(theta)),
              radius*(1.-cos(theta)), theta*sign(x));
}

vec4 unfoldLeaf(vec4 sheet, vec3 local, inout vec3 world) {
  float p = uUnroll;
  float t = sheet.y;
  float s = sheet.z;
  float lift = smoothstep(.0, .55, p);
  float flatten = smoothstep(.10,.95,p);
  float left = smoothstep(.13,.89,p);
  float right = smoothstep(.185,1.,p);
  float billow = sin(3.14159265*flatten);
  // The approach follows the marked fold, keeping the neighbouring
  // paper in view behind the unrolling edge, including the phone crop.
  float anchor = uCut == uChapters.z ? .69 : (uCut == uChapters.y ? .49 : .28);
  float centre = uPlate.x + (anchor + modelMatrix[3].x/1586.)*uPlate.z;
  vec2 pivot = vec2(centre, uPlate.y + .42*uPlate.w);
  float approach = smoothstep(.015,.88,p);
  vec2 focus = mix(pivot, uViewport*.5, approach);
  float zoom = 1. + approach*1.45;
  vec2 point = focus + (onPlate(world)-pivot)*zoom;
  float depth = world.z;
  float front = sheet.w > .5 && sheet.x > 40. ? 73.17 : 0.;
  vRoll = vec2(0.);
  vPrint = vec4(0.);
  bool film = uCut == uChapters.z;
  float span = uPlate.z * .158;
  float x0 = mix(centre - span*.5, -1., left);
  float x1 = mix(centre + span*.5, uViewport.x + 1., right);
  float y0 = mix(uPlate.y + .06*uPlate.w, -1., smoothstep(.04,.66,p));
  float y1 = mix(uPlate.y + .9*uPlate.w, uViewport.y+1., smoothstep(.08,.69,p));
  float y = mix(y0, y1, t);

  if (film) {
    // Roll away from the same three initial exposures. Each new frame
    // occupies the next cell of the *same* print on this one surface.
    float first = mix(2., 0., left);
    float last = mix(5., 8., right);
    float cell = mix(span*.935/3., uTarget.z/uFilmGrid.y, smoothstep(.025,.91,p));
    float axis = mix(centre, uTarget.x + (3.5-uFilmGrid.x)*cell, smoothstep(.01,.91,p));
    float marginL = mix(span*.026, uTarget.x+1., smoothstep(.56,1.,left));
    float marginR = mix(span*.039, uViewport.x-uTarget.x-uTarget.z+1., smoothstep(.56,1.,right));
    x0 = axis - (3.5-first)*cell - marginL;
    x1 = axis + (last-3.5)*cell + marginR;
    if (sheet.x == uCut && sheet.w == 1.) {
      float photo = (mix(x0,x1,s) - x0 - marginL) / cell + first;
      float top = mix(.321-.12*s, (uTarget.y+1.)/(uViewport.y+2.), flatten);
      float h = mix(.121, (cell*uTarget.w*uFilmGrid.y/uTarget.z)/(y1-y0), smoothstep(.09,.68,p));
      // The complete eight-frame film unwinds even on a narrow device.
      // Bring the margins in over the offscreen cells as the crop settles.
      float crop = smoothstep(.67,.99,p);
      vPrint = vec4(photo, (t-top)/h, mix(first,uFilmGrid.x,crop),
        mix(last,uFilmGrid.x+uFilmGrid.y,crop));
    }
  }
  float breadth = x1-x0;
  float tip = min(min(48.,uViewport.y*.06),uViewport.x*.054) * billow;
  vShadow = vec2(0.);
  if (sheet.x == uCut && sheet.w == 1.) {
    if (!film) {
      // Circular prints are embedded in the leaf as it straightens.
      vec2 original = uCut == uChapters.x
        ? vec2(s-.5,(t-.258)*3.55+.13*(s-.5))/.66667
        : vec2(s-.5,(t-.232)*3.45)/.786;
      // Register the centre in material coordinates. A screen-space
      // endpoint would run off the narrow leaf long before it was flat.
      vec2 extent = vec2(x1-x0,y1-y0);
      vec2 home = vec2(.5,uCut == uChapters.x ? .258 : .232);
      vec2 destination = (uTarget.xy + uTarget.zw*.5 + 1.) / (uViewport+2.);
      vec2 axis = mix(home,destination,smoothstep(.22,1.,p));
      float dia = min(span*.64,.155*uPlate.w);
      vec2 size = mix(vec2(dia),uTarget.zw,flatten);
      float inset = .5*size.x/extent.x + .105*billow;
      axis.x = clamp(axis.x, inset, 1.-inset);
      vec2 printed = (vec2(s,t)-axis)*extent/size;
      vPrint.xy = mix(original, printed, smoothstep(.0,.48,p));
    }

    float bend = sin(3.14159265 * mix(left,right,s));
    vec3 rim = curl((s-.5) * breadth, breadth, bend * (.95 + .05*cos(6.28*t)));
    float bow = (1.-pow(abs(2.*s-1.),2.)) * sin(t*3.14159265);
    float z = -rim.y + billow * bow * min(breadth*.115, 85.);
    vec2 flatPoint = vec2(.5*(x0+x1)+rim.x, y);
    flatPoint.y += tip * (.36*sin(6.28*s+2.*t) + (t-.5)*cos(s*3.14));
    flatPoint.x += tip * .5 * sin(4.3*t+.8)*cos(3.14*s);
    // Let the top of the sheet free itself before the bound foot.
    float free = smoothstep(.0, .49 + .11*t, p);
    point = mix(point, flatPoint, free);
    depth = mix(depth, 618. + z, smoothstep(.0,.39,p));
    vRoll = vec2(rim.z*free, bow*billow);
    front = mix(front, 126., smoothstep(.0,.29,p));
  } else {
    // Adjacent sheets turn around individual spines. Include their actual
    // backs in the depth buffer as the original fore-edges fan apart.
    int n = int(piece);
    // Resting sheets touch along the next fore-edge. Constrain that edge
    // to its neighbour while they turn together, except at a real cut.
    bool touching = sheet.w < .5 && s >= -.5 && n < 125 && !isOpenSeam(sheet.x+1.);
    // Loose leaves are smooth on the reverse. As they rotate, release
    // the surface relief of the adjacent stack from their back edges.
    if (sheet.w > 1.5) {
      float reverse = 484. - 26.*(sheet.w-1.) - 174.*t + 18.*sin(s*3.14159);
      local.z = mix(local.z,reverse,smoothstep(.03,.5,p));
    }
    vec3 turned = (modelMatrix * leafPose(touching ? n+1 : n) * vec4(local,1.)).xyz;
    point = focus + (onPlate(turned)-pivot)*zoom;
    depth = turned.z;
    vRoll.y = lift;
    // Project the curved lip onto the adjacent leaves. Its shadow softens
    // with the gap and disappears once the orange leaf covers the stage.
    float edge = step(.5*(x0+x1), point.x);
    float bend = sin(3.14159265 * mix(left,right,edge));
    float arc = min(breadth*.19, uViewport.y*.21);
    float angle = max(.001,2.78*bend);
    float lip = arc*(1.-sin(min(1.5708,angle))/angle);
    float row = clamp((point.y-y0)/(y1-y0),0.,1.);
    float bound = mix(x0,x1,edge)+(1.-2.*edge)*(lip+.5*tip*sin(4.3*row+.8));
    float distance = (2.*edge-1.)*(point.x-bound);
    float height = max(y0-point.y,point.y-y1);
    float softness = min(uViewport.x*.068,65.);
    vShadow.x = max(distance,height)/softness;
    vShadow.y = (.26+.19*edge)*smoothstep(.17,.51,p);

    world = turned;
  }
  vec2 ndc = (point/uViewport - .5) * vec2(2.,-2.);
  return vec4(ndc, (99.5 - depth - front)/1199.5, 1.);
}
