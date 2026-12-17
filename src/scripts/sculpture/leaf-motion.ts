import Delaunator from 'delaunator';
import {
  BufferAttribute, BufferGeometry, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, Mesh, RGBAFormat,
  ShaderMaterial, Vector2, Vector4, type IUniform, type Matrix4, type Vector3,
} from 'three';
import { gsap } from 'gsap';
import { height, width, makeBinding } from './geometry';
import type { Measure } from './spread';
import chapter from './chapter.glsl?raw';
import vertex from './riffle.vert?raw';
import fragment from './riffle.frag?raw';

type Run = {
  start: number; end: number; stack: number;
  x0: number; x1: number; y0: number; y1: number;
};
const clamp = (n: number, a: number, b: number) => Math.max(a,Math.min(b,n));
const cell = 24, stride = Math.ceil(width/cell);
const contactRadius = 15, searchRadius = 115;
const bucket = (x: number,y: number) => Math.floor(y/cell)*stride+Math.floor(x/cell);

// Use each traced crest as one continuous rib. Shared triangles connect
// the neighboring folds. A second set of displaced valley points would
// cross the next crest in the tight strands of the lower fan.
function makeRims(table: ArrayBuffer, edges: ArrayBuffer, compact: boolean, measure: Measure) {
  const src = new DataView(edges);
  const num = src.getUint16(2,true);
  if (src.getUint16(0,true)!==1 || !num) throw Error('Missing edge profiles');
  const binding = makeBinding(table);
  const count = (src.byteLength-4-2*num)/5;
  const points = new Float64Array(count*2);
  // One nearest point for an entire measured edge, updated on pointer
  // input only. This lets neighboring edges flip at different times.
  const samples = new Float32Array(num*4);
  const distances = new Float32Array(num);
  const contacts = new DataTexture(samples,num,1,RGBAFormat,FloatType);
  contacts.needsUpdate = true;
  const positions = new Float32Array(count*3);
  const shifts = new Float32Array(count*10);
  const rim = new Float32Array(count*4);
  const hinge = new Float32Array(count*4);
  const tip = new Float32Array(count*2);
  const bins: number[][] = [];
  const runs: Run[] = [];
  let offset=4, k=0;
  for(let j=0;j<num;j++){
    const flags = src.getUint16(offset,true);
    offset+=2;
    const len=flags&4095, stack=flags>>12;
    const coord = (m: number, axis: 0|2) => src.getUint16(offset+5*clamp(m,0,len-1)+axis,true)/8;
    for(let i=0;i<len;i++){
      const x=coord(i,0), y=coord(i,2);
      const dx=coord(i+2,0)-coord(i-2,0), dy=coord(i+2,2)-coord(i-2,2);
      const l=Math.max(.1,Math.hypot(dx,dy));
      const b=src.getUint8(offset+5*i+4);
      const left=1.5+(b>>4)*.5, right=1.5+(b&15)*.5;
      const taper=Math.min(1,(i+1)/3,(len-i)/3);
      const bin=bucket(x,y);
      (bins[bin] ??= []).push(k);
      const {z,t,index}=binding.trace(x,y);
      measure(shifts,k,index,t);
      points[2*k]=x; points[2*k+1]=y;
      positions[3*k]=x-width/2;
      positions[3*k+1]=height/2-y;
      positions[3*k+2]=z;
      rim[4*k]=dy/l;
      rim[4*k+1]=-dx/l;
      rim[4*k+2]=j;
      rim[4*k+3]=stack;
      hinge[4*k]=index;
      hinge[4*k+1]=t;
      hinge[4*k+2]=left;
      hinge[4*k+3]=right;
      tip[k*2]=1;
      tip[k*2+1]=taper;
      k++;
    }
    offset+=len*5;
  }
  const groups=new Map<number,number[]>();
  const maxLength=compact?27:25;
  const {triangles}=new Delaunator(points);
  const near=(a:number,b:number)=> {
    const dx=points[a*2]-points[b*2],dy=points[a*2+1]-points[b*2+1];
    return dx*dx+dy*dy<maxLength*maxLength;
  };
  for(let i=0;i<triangles.length;i+=3){
    const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
    const stack=rim[a*4+3];
    // No physical bridges across the three different paper stacks, nor
    // over the gaps in the outer silhouette.
    if (rim[b*4+3]!==stack || rim[c*4+3]!==stack || !near(a,b) || !near(a,c) || !near(b,c)
      || Math.abs(hinge[a*4]-hinge[b*4])>4 || Math.abs(hinge[a*4]-hinge[c*4])>4) {
      tip[2*a]=tip[2*b]=tip[2*c]=0;
      continue;
    }
    const id=stack*10000+Math.floor(points[a*2]/48)+100*Math.floor(points[a*2+1]/48);
    let group=groups.get(id);
    if(!group) { group=[]; groups.set(id,group); }
    group.push(a,b,c);
  }
  // Blend into the still silhouette over several folds. Pinning just
  // one knot can let the following knot overtake it on a very tight turn.
  for(let a=0;a<count;a++) {
    if(tip[2*a]!==0) continue;
    const x=points[2*a], y=points[2*a+1], bin=bucket(x,y);
    for(let row=-1;row<=1;row++) for(let col=-1;col<=1;col++) {
      const neighbors=bins[bin+row*stride+col];
      if(!neighbors) continue;
      for(const b of neighbors) {
        if(rim[a*4+3]!==rim[b*4+3] || !tip[2*b]) continue;
        const d2=(points[2*b]-x)**2+(points[2*b+1]-y)**2;
        if(d2>=cell*cell) continue;
        const t=Math.sqrt(d2)/cell;
        tip[2*b]=Math.min(tip[2*b],t*t*(3-2*t));
      }
    }
  }
  const faces=new Uint32Array(triangles.length);
  let n=0;
  for (const [id,group] of groups) {
    const stack=Math.floor(id/10000), x0=(id%100)*48, y0=Math.floor(id%10000/100)*48;
    runs.push({stack,x0,x1:x0+48,y0,y1:y0+48,start:n,end:n+group.length});
    faces.set(group,n);n+=group.length;
  }
  const mesh = new BufferGeometry();
  mesh.setAttribute('position',new BufferAttribute(positions,3));
  mesh.setAttribute('rim',new BufferAttribute(rim,4));
  mesh.setAttribute('hinge',new BufferAttribute(hinge,4));
  mesh.setAttribute('tip',new BufferAttribute(tip,2));
  const active = new BufferAttribute(new Uint32Array(faces.length),1).setUsage(DynamicDrawUsage);
  mesh.setIndex(active);
  mesh.setDrawRange(0,0);

  // Only submit triangles within reach of the finger or the arrival wave.
  // The inactive geometry stays on the GPU between gestures.
  let last='';
  function neighborhood(x: number,y: number,stack: number,head: number) {
    const tag=[Math.floor(x/28),Math.floor(y/28),stack,Math.floor(head/28)].join('/');
    if (tag===last) return;
    last=tag;
    let count=0;
    for(const r of runs) {
      const close=stack===r.stack && x>r.x0-154 && x<r.x1+154 && y>r.y0-154 && y<r.y1+154;
      if (!close && !(head>r.x0-480 && head<r.x1+480)) continue;
      active.array.set(faces.subarray(r.start,r.end),count);
      count+=r.end-r.start;
    }
    active.clearUpdateRanges();
    if(count) { active.addUpdateRange(0,count); active.needsUpdate=true; }
    mesh.setDrawRange(0,count);
  }
  // Find the nearest cut in the displayed sculpture, including the camera
  // tilt and the current blend between subjects. The spatial index only
  // shortlists candidates. Using rest coordinates alone missed the fan
  // where it meets the stem as Music opens.
  function find(x: number, y: number, camera: Matrix4, open: Vector3, expand: number) {
    const m = camera.elements;
    const cx = x-m[12], cy = y+m[13];
    const reach = open.x*(36+82*expand) + open.y*204 + open.z*238;
    const left = Math.max(0,Math.floor((cx-reach-128)/cell));
    const right = Math.min(stride-1,Math.floor((cx+reach*.4+143)/cell));
    distances.fill(searchRadius**2);
    samples.fill(0);
    let best = searchRadius**2, hit = -1;
    for(let row=Math.floor((cy-143)/cell);row<=Math.floor((cy+143)/cell);row++) {
      for(let col=left; col<=right; col++) {
        const knots=bins[col+row*stride];
        if(!knots) continue;
        for(const k of knots) {
          const j=k*10;
          const voice=open.x*(1+shifts[j+9]*expand);
          const px=positions[k*3]+voice*shifts[j]+open.y*shifts[j+3]+open.z*shifts[j+6];
          const py=positions[k*3+1]+voice*shifts[j+1]+open.y*shifts[j+4]+open.z*shifts[j+7];
          const pz=positions[k*3+2]+voice*shifts[j+2]+open.y*shifts[j+5]+open.z*shifts[j+8];
          const dx=width/2+m[0]*px+m[4]*py+m[8]*pz-cx;
          const dy=height/2-m[1]*px-m[5]*py-m[9]*pz-cy;
          const d=dx*dx+dy*dy;
          const leaf=rim[k*4+2];
          if(d<distances[leaf]) {
            distances[leaf]=d;
            samples[leaf*4]=px;
            samples[leaf*4+1]=py;
            samples[leaf*4+2]=pz;
            samples[leaf*4+3]=1;
          }
          if(d<best) { best=d;hit=k; }
        }
      }
    }
    if(hit<0) return;
    // Share the silhouette distance with the camera. Only a real contact
    // should displace a fold or update the contact texture.
    if(best<contactRadius**2) contacts.needsUpdate=true;
    return {
      distance:Math.sqrt(best),
      x:points[hit*2], y:points[hit*2+1],
      stack:rim[hit*4+3], nx:rim[hit*4], ny:rim[hit*4+1],
    };
  }
  return {mesh,find,neighborhood,contacts};
}

export function createLeafMotion(
  table: ArrayBuffer, edges: ArrayBuffer, compact: boolean,
  shared: Record<string,IUniform>, request: ()=>void, measure: Measure,
) {
  const {mesh, find, neighborhood, contacts} = makeRims(table,edges,compact,measure);
  const hand = new Vector4(-100,-100,0,0), run=new Vector2(), arrival=new Vector2(-800,0);
  const axis = new Vector2(1,0);
  const material = new ShaderMaterial({
    vertexShader:chapter+'\n'+vertex, fragmentShader:fragment,
    uniforms:{...shared,uContacts:{value:contacts},uHand:{value:hand},uRun:{value:run},uAxis:{value:axis},uArrival:{value:arrival}},
    side:DoubleSide,transparent:true,depthWrite:true,forceSinglePass:true,
  });
  const ribbons = new Mesh(mesh,material);
  ribbons.visible=false;
  ribbons.frustumCulled=false;
  const state = { x:0, y:0, down:0, lead:0, flick:0, arrival:0, head:-300 };
  let stack=0,restX=0,restY=0,inside=false;
  let release: gsap.core.Tween|undefined;
  const move = (axis:'x'|'y') => gsap.quickTo(state,axis,{duration:.19,ease:'power2.out',onUpdate:request});
  const toX=move('x'),toY=move('y');
  const turnX=gsap.quickTo(axis,'x',{duration:.18,ease:'power2.out',onUpdate:request});
  const turnY=gsap.quickTo(axis,'y',{duration:.18,ease:'power2.out',onUpdate:request});
  function stop() {
    release?.kill();
    gsap.killTweensOf(state,'down,lead,flick,arrival,head');
    state.down=state.arrival=0;
    inside=false;
    ribbons.visible=false;
  }
  function close() {
    if(!inside) return;
    release?.kill();
    inside=false;
    gsap.to(state,{ down:0, duration:.43, ease:'power2.out',overwrite:'auto',onUpdate:request });
  }
  function play() {
    if(inside) return;
    state.arrival=1;
    gsap.fromTo(state,{head:-250},{head:width+250,duration:3.08,ease:'none',
      onUpdate:request,onComplete:()=>{state.arrival=0;request();}});
  }
  function hover(x: number, y: number, dx: number, dy: number, camera: Matrix4) {
    const pick=find(x,y,camera,shared.uOpen.value,shared.uSpeech.value);
    if(!pick || pick.distance>=contactRadius) {
      close();
      return pick?.distance ?? Infinity;
    }
    release?.kill();
    if(state.arrival) {
      gsap.killTweensOf(state,'head');
      gsap.to(state,{arrival:0,duration:.15,overwrite:'auto',onUpdate:request});
    }
    const dist=Math.hypot(x-state.x,y-state.y);
    const polarity = stack===pick.stack && axis.x*pick.nx+axis.y*pick.ny<0 ? -1 : 1;
    const newArea = !inside || stack!==pick.stack || dist>135;
    if (newArea) axis.set(polarity*pick.nx,polarity*pick.ny);
    turnX(polarity*pick.nx,axis.x); turnY(polarity*pick.ny,axis.y);
    stack=pick.stack;
    restX=pick.x; restY=pick.y;
    if(newArea) {
      inside=true;
      if(dist>135 || stack!==hand.z) state.down=0;
      state.x=x; state.y=y;
      const dir=dx*pick.nx+dy*pick.ny<0?-1:1;
      state.lead=-32*dir; state.flick=dir;
      gsap.to(state,{down:compact ? .86 : 1,duration:.24,ease:'power2.out',overwrite:'auto',onUpdate:request});
      gsap.to(state,{lead:0,flick:0,duration:.62,ease:'sine.inOut',overwrite:'auto',onUpdate:request});
    }
    toX(x,state.x); toY(y,state.y);
    return pick.distance;
  }
  function update(scroll: number) {
    const gain=1-clamp(scroll*16,0,1);
    const wave=state.arrival*gain;
    const down=state.down*gain;
    ribbons.visible=down>.002 || wave>.002;
    if(!ribbons.visible) return;
    hand.set(state.x,state.y,stack,down);
    run.set(state.lead,state.flick);
    arrival.set(state.head,wave);
    neighborhood(restX,restY,down>.002 ? stack : 0, wave>.002 ? state.head : -1000);
  }
  return { ribbons, hover, close, update, play, stop,
    release() {
      release?.kill();
      if(inside) release=gsap.delayedCall(.62,close);
    },
    dispose(){
      release?.kill();
      gsap.killTweensOf(state);
      gsap.killTweensOf(axis);
      contacts.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
