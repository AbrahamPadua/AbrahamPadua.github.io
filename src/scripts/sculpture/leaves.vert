attribute vec4 page;
attribute vec4 hull;
varying vec4 vPage;
varying vec3 vWorld;
varying vec2 vShade;
uniform sampler2D uInserts;
varying vec4 vHull;
varying vec3 vMaterial;
varying float vFree;
#ifdef HOME
uniform bool uProbe;
#endif

// Sample the tangent on either side of a rib, so grazing light moves
// smoothly around a bend even on the smaller touchscreen grid.
vec3 keyPoint(ivec2 texel,int rows,float free) {
  return mix(texelFetch(uInserts,texel,0).xyz,
             texelFetch(uInserts,texel+ivec2(0,rows),0).xyz,free);
}

// Project each curled edge toward the lower right of the neighbouring
// cuts. The farther it lifts clear, the softer the cast shadow becomes.
float shadeBelow(vec3 p,int which,float amount,inout float clearance) {
  ivec2 size=textureSize(uInserts,0);
  int rows=size.y/6;
  float lift=which==0 ? uLift : smoothstep(.19,1.,amount);
  float top=which==0 ? 387. : which==1 ? 464. : 430.;
  float span=which==0 ? 602. : which==1 ? 759. : 786.;
  float v=(top-p.y+lift*19.)/span;
  if (v<-.105 || v>.72) return 0.;
  ivec2 texel=ivec2(size.x-1,rows*2*which+int(.5+clamp(v,0.,1.)*float(rows-1)));
  vec4 edge=mix(texelFetch(uInserts,texel,0),texelFetch(uInserts,texel+ivec2(0,rows),0),lift);
  // The edge of a neighbouring leaf must stay below the overhang.
  // Dampen the ripple only along the occupied part of that cut.
  float gap=max(edge.x-p.x,p.x-edge.y);
  float seated=smoothstep(-.09,.0,v)*(1.-smoothstep(.51,.64,v));
  clearance=min(clearance,1.-(1.-smoothstep(21.,43.,gap))*seated*smoothstep(.0,.13,amount));
  float distance=max(0.,edge.z-p.z);
  float blur=min(66.,8.+distance*.27);
  float x=p.x-min(43.,distance*.21);
  float across=max(edge.x-x,x-edge.y);
  float shadow=1.-smoothstep(-blur,blur,across);
  shadow*=smoothstep(-.052,.034,v)*(1.-smoothstep(.432,.67,v));
  return shadow*amount*(1.-smoothstep(157.,413.,distance)*.71);
}
void main() {
  vFree=0.;
  vPage = page;
  vMaterial=vec3(sheetUV,piece);
#ifdef HOME
  if (uProbe) vMaterial.xy=cutUV;
#endif
  vHull=vec4(mat3(modelMatrix)*hull.xyz,hull.w);
  float i=page.x, t=page.y, s=page.z, leaf=page.w;
  vec3 p = position;
  vec3 offset=movePage(i,t);
  float clearance=1.;
  if (leaf > .5) {
    // These keys hold two bends of the very same grid. A tug propagates
    // from the upper corner to the embedded tail. Leave the back in its
    // slot and release the face first, then the two lower corners.
    int which = i==uChapters.x ? 0 : i==uChapters.y ? 1 : 2;
    ivec2 size=textureSize(uInserts,0);
    int rows=size.y/6;
    ivec2 texel=ivec2(sheetUV*vec2(size.x-2,rows-1)+.5);
    ivec2 lo=max(ivec2(0),texel-1), hi=min(ivec2(size.x-2,rows-1),texel+1);
    texel.y+=rows*2*which;
    vec4 corner=texelFetch(uInserts,texel,0);
    vec4 raised=texelFetch(uInserts,texel+ivec2(0,rows),0);
    float amount=uOpen[which];
    float start=which==0 ? amount : min(1.,amount*2.55);
    float pull=which==0 ? uLift : clamp((amount-.19)/.81,0.,1.);
    float lag=.19*t+.16*s;
    float show=smoothstep(lag,.73+.72*lag,start);
    float free=smoothstep(lag,.72+.76*lag,pull);
    vec4 fold=mix(corner,raised,free);
    float over=sin(3.14159265*free)*fold.w;
    fold.xyz+=over*vec3(-18.*(1.-t),21.*(1.-2.*s),52.*cos(t*4.9));
    p.y-=96.*(1.-2.*t);
    fold.y-=96.*(1.-2.*t)*(1.-fold.w);
    p=mix(p,fold.xyz,show);
    vShade=vec2(amount,show*fold.w);
    vec3 du=keyPoint(ivec2(hi.x,texel.y),rows,free)-keyPoint(ivec2(lo.x,texel.y),rows,free);
    vec3 dv=keyPoint(ivec2(texel.x,hi.y+2*rows*which),rows,free)
           -keyPoint(ivec2(texel.x,lo.y+2*rows*which),rows,free);
    vHull=vec4(mat3(modelMatrix)*normalize(cross(dv,du)),1.);
    offset*=1.-show*fold.w;
  } else {
    vec3 distances = abs(vec3(i+.5) - uChapters);
    float shadow = dot(exp(-distances * .46), uOpen);
    float fall = (1.-smoothstep(.48,.95,t));
    vShade = vec2(shadow * fall, 0.);
    if(leaf>-.5 && uScroll<.3) {
      float penumbra=0.;
      for(int k=0;k<3;k++) {
        if(uOpen[k]>.005 && distances[k]<24.) penumbra+=shadeBelow(p+offset,k,uOpen[k],clearance);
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
  if (piece==uPull.w) {
    vec3 face;
    vWorld=drawOut(vWorld,face,vFree);
    vHull.xyz=mix(vHull.xyz,face,vFree);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
#endif
}
