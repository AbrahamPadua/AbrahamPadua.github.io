attribute vec4 page;
attribute vec4 hull;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
uniform sampler2D uInserts;
uniform float uMarkers;
varying vec4 vHull;
varying vec3 vMaterial;
varying float vFree;
#ifdef HOME
uniform bool uProbe;
#endif

// A small delay along the page carries the turn from the free corner
// down to the seated end. Each key is a bend of the same material.
float turnAt(int which,float t,float hold) {
  float slot=which==0 ? uOpen.x*hold*2.+4.*uLift : uOpen[which]*hold*6.;
  slot=max(slot,uMarkers*2.);
  float lag=.47*clamp(t,0.,1.)*smoothstep(1.,2.,slot);
  return clamp(slot-lag*sin(3.14159265*(slot<2. ? slot*.5 : (slot-2.)*.25)),0.,6.);
}
vec4 keyPoint(ivec2 texel,int columns,float f) {
  return mix(texelFetch(uInserts,texel,0),
             texelFetch(uInserts,texel+ivec2(columns,0),0),f);
}

// Project each curled edge toward the lower right of the neighbouring
// cuts. The farther it lifts clear, the softer the cast shadow becomes.
float shadeBelow(vec3 p,int which,float amount,inout float clearance) {
  ivec2 size=textureSize(uInserts,0);
  int rows=size.y/3, cols=size.x/7;
  float lift=which==0 ? uLift : clamp((3.*amount-1.)*.5,0.,1.);
  float top=which==0 ? 387. : which==1 ? 464. : 430.;
  float span=which==0 ? 602. : which==1 ? 759. : 786.;
  // The free side hangs lower than its hinge. Follow that turn back
  // to the row of the sheet directly above this cut.
  float hinge=which==0 ? -345. : which==1 ? -42. : 262.;
  float over=clamp(which==0 ? hinge-p.x : p.x-hinge,0.,240.);
  float v=(top-p.y+mix(10.,20.,lift)-mix(-.055,.164,lift)*over)/span;
  if (v<-.105 || v>.72) return 0.;
  float q=turnAt(which,v,1.);
  int stage=min(5,int(q));
  ivec2 texel=ivec2((stage+1)*cols-1,rows*which+int(.5+clamp(v,0.,1.)*float(rows-1)));
  vec4 edge=keyPoint(texel,cols,q-float(stage));
  // The edge of a neighbouring leaf must stay below the overhang.
  // Dampen the ripple only along the occupied part of that cut.
  float gap=max(edge.x-p.x,p.x-edge.y);
  float seated=smoothstep(-.09,.0,v)*(1.-smoothstep(.51,.64,v));
  clearance=min(clearance,1.-(1.-smoothstep(21.,43.,gap))*seated*smoothstep(.0,.13,amount));
  float distance=max(0.,edge.z-p.z);
  float blur=min(66.,8.+distance*.27);
  float x=p.x-min(28.,distance*.14);
  float across=max(edge.x-x,x-edge.y);
  float shadow=1.-smoothstep(-blur,blur,across);
  shadow*=smoothstep(-.052,.034,v)*(1.-smoothstep(.432,.67,v));
  return shadow*amount*(1.-smoothstep(157.,413.,distance)*.71);
}
#ifdef HOME
// The slot of one page. An open bookmark pushes it aside with its neighbours.
vec3 slotMouth(vec2 p,float i,float leaf) {
  float t=clamp(alongSlot(p),0.,1.);
  vec3 parted=leaf>.5 ? movePage(i-.5,t) : movePage(i,t)*bendWeight(0.,t,leaf);
  return (modelMatrix*vec4(slotEdge(t)+parted,1.)).xyz;
}
#endif
void main() {
  vFree=0.;
#ifdef HOME
  vLeaf=vec3(0.);
#endif
  vPage = page;
  vMaterial=vec3(sheetUV,piece);
#ifdef HOME
  if (uProbe) vMaterial.xy=cutUV;
#endif
  vHull=vec4(mat3(modelMatrix)*hull.xyz,hull.w);
  float i=page.x, t=page.y, s=page.z, leaf=page.w;
  vec3 p = position;
  // An insert moves with the middle of the gap between its two neighbours.
  vec3 offset=leaf>.5 ? movePage(i-.5,hull.w) : movePage(i,t);
  float clearance=1.;
  // Its neighbours close behind a bookmark in the hand. The bookmark keeps
  // the bend it had, so undo the same factor that scene.ts applies.
  float hold=1.;
#ifdef HOME
  if (leaf>.5 && piece==uPull.w) hold=1./(1.-.96*uPull.z);
#endif
  if (leaf > .5) {
    int which = i==uChapters.x ? 0 : i==uChapters.y ? 1 : 2;
    ivec2 size=textureSize(uInserts,0);
    int rows=size.y/3;
    int cols=size.x/7;
    float q=turnAt(which,t,hold);
    int stage=min(5,int(q));
    float free=q-float(stage);
    ivec2 within=ivec2(sheetUV*vec2(cols-2,rows-1)+.5);
    ivec2 tile=ivec2(stage*cols,which*rows);
    ivec2 texel=within+tile;
    vec4 fold=keyPoint(texel,cols,free);
    p=fold.xyz;
#ifdef HOME
    // In the hand, the bound part waits at the mouth of the slot.
    float mouth=keyPoint(ivec2((stage+1)*cols-1,texel.y),cols,free).w;
    if (hold>1. && float(within.x)>mouth) {
      ivec2 lip=ivec2(int(mouth),within.y)+tile;
      vec3 seam=mix(keyPoint(lip,cols,free).xyz,keyPoint(lip+ivec2(1,0),cols,free).xyz,fract(mouth));
      p.xy=mix(p.xy,seam.xy,smoothstep(0.,6.,length(uPull.xy)));
    }
#endif
    vShade=vec2(uOpen[which]*hold,fold.w);
    ivec2 lo=max(ivec2(0),within-1)+tile;
    ivec2 hi=min(ivec2(cols-2,rows-1),within+1)+tile;
    vec3 du=keyPoint(ivec2(hi.x,texel.y),cols,free).xyz-keyPoint(ivec2(lo.x,texel.y),cols,free).xyz;
    vec3 dv=keyPoint(ivec2(texel.x,hi.y),cols,free).xyz-keyPoint(ivec2(texel.x,lo.y),cols,free).xyz;
    vHull=vec4(mat3(modelMatrix)*normalize(cross(dv,du)),1.);
    offset*=fold.w*hold;
  } else {
    vec3 distances = abs(vec3(i+.5) - uChapters);
    float shadow = dot(exp(-distances * .46), uOpen);
    float fall = (1.-smoothstep(.48,.95,t));
    vShade = vec2(shadow * fall, 0.);
    if(leaf>-.5 && uScroll<.3) {
      float penumbra=0.;
      for(int k=0;k<3;k++) {
        if(uOpen[k]>.005 && distances[k]<30.) penumbra+=shadeBelow(p+offset,k,uOpen[k],clearance);
      }
#ifdef UNFOLD
      penumbra*=1.-smoothstep(.0,.24,uUnroll);
#endif
      vShade.x+=1.55*penumbra*(1.-smoothstep(0.,.3,uScroll));
    }
    offset*=bendWeight(sheetUV.x,t,leaf);
    float loosen=smoothstep(0.,.52,uScroll);
    offset.x+=sin(sheetUV.x*3.14159265)*47.*loosen;
  }
  offset.y -= max(0., offset.y) * smoothstep(383.,501.,p.y) * .54;
  p += offset;
#ifdef HOME
  if(leaf<.5) {
    vShade.y=riffle(p,s,leaf,clearance);
    vShade.x+=1.17*partNeighbors(p,leaf);
  }
#endif
  vWorld = (modelMatrix * vec4(p, 1.)).xyz;
#ifdef ASSEMBLY
  vFlight=0.;
  if (uStage.w<1.) {
    gl_Position = assemble(p, page, vWorld,vHull,vFree);
    return;
  }
#endif
#ifdef UNFOLD
  gl_Position = unfoldLeaf(page, p, vWorld);
#else
#ifdef HOME
  if (piece==uPull.w) {
    vec3 face;
    vWorld=inHand(vWorld,leaf>.5 ? vWorld : slotMouth(vWorld.xy,i,leaf),face);
    vWorld=throughSlot(vWorld,slotMouth(vWorld.xy,i,leaf),face,vFree);
    vLeaf.xy=cutUV;
    vHull.xyz=mix(vHull.z<0. ? -vHull.xyz : vHull.xyz,face,vFree);
    // Folded into the slot, a page is narrow enough to pass for a cut edge.
    if (leaf<.5) vPage.z+=1e5*vFree*smoothstep(.0,.06,sheetUV.x);
  }
  if (uCascade.x>0.) disperse(p,leaf>.5,vWorld,vHull,vFree);
#endif
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
#endif
}
