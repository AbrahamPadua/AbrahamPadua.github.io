// The same bound points and page UVs as the homepage. Use screen units
// only for the last, flat state, measured against the finished article.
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
  float p=uUnroll, t=sheet.y, s=sheet.z;
  bool film=uCut==uChapters.z;
  bool firstMark=uCut==uChapters.x;
  bool selected=sheet.x==uCut && sheet.w==1.;
  float side=firstMark ? -1. : 1.;
  float grip=smoothstep(0.,.34,p);
  float carry=smoothstep(.0,.493,p);
  float flatten=smoothstep(.355,.986,p);
  float left=smoothstep(.336,.926,p);
  float right=smoothstep(.409,1.,p);
  float turn=sin(3.14159265*flatten);

  // The upper end comes free first. Leave the full silhouette in shot
  // behind the sheet so its width, height and origin remain legible.
  float anchor=film ? .681 : firstMark ? .259 : .48;
  float centre=uPlate.x+(anchor+modelMatrix[3].x/1586.)*uPlate.z;
  float up=min(uViewport.y*.72,uPlate.w*1.12);
  float leafWidth=min(up*.724,uViewport.x*.82);
  float span=mix(uPlate.z*(firstMark ? .122 : .156),leafWidth,grip);
  float axis=mix(centre,uViewport.x*.5,carry);
  float middle=mix(uPlate.y+.413*uPlate.w,uViewport.y*.475,carry);
  middle-=sin(3.14159265*carry)*min(58.,uViewport.y*.056);
  float length=mix(uPlate.w*(firstMark ? .64 : .775),up,grip);
  float x0=mix(axis-.5*span,-1.,left);
  float x1=mix(axis+.5*span,uViewport.x+1.,right);
  float y0=mix(middle-.5*length,-1.,smoothstep(.305,.87,p));
  float y1=mix(middle+.5*length,uViewport.y+1.,smoothstep(.34,.89,p));
  vec2 point=onPlate(world);
  float depth=world.z;
  float front=sheet.w>.5 && sheet.x>40. ? 73.17 : 0.;
  vRoll=vec2(0.);
  vPrint=vec4(0.);
  vShadow=vec2(0.);

  if(film) {
    // Only three exposures are visible in the binding. Grow the actual
    // sheet to the left and right of that printed interval as it opens.
    float first=mix(2.,0.,left), last=mix(5.,8.,right);
    float cell=mix(span*.935/3.,uTarget.z/uFilmGrid.y,flatten);
    float rail=mix(axis,uTarget.x+(3.5-uFilmGrid.x)*cell,flatten);
    float marginL=mix(span*.026,uTarget.x+1.,smoothstep(.41,1.,left));
    float marginR=mix(span*.039,uViewport.x-uTarget.x-uTarget.z+1.,smoothstep(.41,1.,right));
    x0=rail-(3.5-first)*cell-marginL;
    x1=rail+(last-3.5)*cell+marginR;
    if(selected) {
      float photo=(s*(x1-x0)-marginL)/cell+first;
      float top=mix(mix(.321-.12*s,.297,grip),(uTarget.y+1.)/(uViewport.y+2.),flatten);
      float h=mix(.121,(cell*uTarget.w*uFilmGrid.y/uTarget.z)/(y1-y0),grip);
      float crop=smoothstep(.79,.99,p);
      vPrint=vec4(photo,(t-top)/h,mix(first,uFilmGrid.x,crop),mix(last,uFilmGrid.x+uFilmGrid.y,crop));
    }
  }
  vec2 size=vec2(x1-x0,y1-y0);
  vec2 center=vec2(x1+x0,y1+y0)*.5;
  if(selected) {
    if(!film) {
      vec2 original=firstMark
        ? vec2(s-.5,(t-.258)*3.55+.13*(s-.5))/.66667
        : vec2(s-.5,(t-.232)*3.45)/.786;
      vec2 destination=(uTarget.xy+uTarget.zw*.5+1.)/(uViewport+2.);
      vec2 mark=mix(vec2(.5,mix(firstMark?.258:.232,.387,grip)),destination,flatten);
      vec2 diameter=mix(vec2(span*(firstMark?.65:.737)),uTarget.zw,flatten);
      float inset=.5*diameter.x/size.x+.074*turn;
      mark.x=clamp(mark.x,inset,1.-inset);
      vec2 printed=(vec2(s,t)-mark)*size/diameter;
      vPrint.xy=mix(original,printed,smoothstep(.0,.34,p));
    }

    // Use the same two-axis paper bend as a manual extraction. Curl the
    // outer corners as the torque reaches them, then unroll both edges.
    float lag=.081*t+.017*(1.-s);
    float clear=smoothstep(lag,.267+lag,p);
    float tension=1.-smoothstep(.325,.773,p);
    float sweep=sin(3.14159265*smoothstep(.0,.59,p));
    float billow=sin(3.14159265*mix(left,right,s));
    vec4 curve=vec4(-.22*side,-.12+.19*grip,-1.23*tension,.79*tension);
    vec2 roll=vec2(side*(.5-.31*grip),-side*(.87+.19*sweep))*tension;
    vec3 normal;
    vec3 leaf=flexPaper(vec2(s,t),size,curve,roll,normal);
    vec3 lip=curl((s-.5)*size.x,size.x,billow*(.968+.032*cos(6.28*t)));
    leaf.x+=lip.x-(s-.5)*size.x;
    leaf.z-=lip.y;
    float angle=-side*(.12*sweep+.043*tension);
    leaf.xy=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*leaf.xy;
    vec2 lifted=center+vec2(leaf.x,-leaf.y);
    float bow=4.*s*(1.-s)*sin(3.14159265*t);
    lifted.y+=min(46.,.046*uViewport.y)*billow*(.52*sin(6.28*s+2.*t)+(t-.5)*cos(s*3.14));
    point=mix(point,lifted,clear);
    float outOfSlot=smoothstep(.0,.21+.065*t,p);
    depth=mix(depth,766.+clamp(leaf.z,-326.,335.)*.68,outOfSlot);
    front=mix(front,120.,outOfSlot);
    vRoll=vec2(lip.z*clear, .09*bow*billow + .77*tension*(dot(normal,normalize(vec3(-.61,.56,.74)))-.82));
    world=mix(world,vec3(leaf.xy,leaf.z),clear);
  } else {
    // The local bank parts a few degrees, then takes up the empty slot
    // behind the free leaf. This is still the fully modelled stack.
    float bind=smoothstep(.155,.47,p);
    if(sheet.w<.5 && sheet.w>-.5) local-=movePage(sheet.x,t)*bind*.93;
    if(sheet.w>1.5) {
      float fold=smoothstep(.195,.47,p);
      local=mix(local,position+movePage(sheet.x,t)*.07,fold);
    }
    vec3 turned=(modelMatrix*leafPose(int(piece))*vec4(local,1.)).xyz;
    point=onPlate(turned);
    world=turned;
    depth=turned.z;
    vRoll.y=grip;
    vec2 d=abs(point-center-vec2(13.,20.)*grip)-.5*size;
    float softness=min(.085*uViewport.x,63.);
    vShadow.x=max(d.x,d.y)/softness;
    vShadow.y=.52*smoothstep(.09,.32,p);
  }
  vec2 ndc=(point/uViewport-.5)*vec2(2.,-2.);
  return vec4(ndc,(99.5-depth-front)/1199.5,1.);
}
