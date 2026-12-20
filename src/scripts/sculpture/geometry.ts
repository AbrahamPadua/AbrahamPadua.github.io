import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix4 } from 'three';

export const width = 1586;
export const height = 992;
export const bookmarks = [27, 57, 86];
export const count = 126;

export function makeLeaves(table: ArrayBuffer, compact: boolean, cut?: number) {
  const records = new Int16Array(table);
  const [version, rows, stems, fans] = records;
  const inserts = count + stems + fans;
  if (version !== 2 || records.length !== 4 + 8*(rows+1)*(inserts+bookmarks.length)) {
    throw Error('Invalid paper sections');
  }
  const defs: {start:number;page:number;kind:number;stack:string;order:number;segments:number;ribs:number;base:number}[] = [];
  let total = 0;
  function plan(id: number, kind = 0) {
    const chapter = id - inserts;
    const fan = !kind && id >= count + stems;
    const stack = id<count || kind ? 'main' : fan ? 'fan' : 'stem';
    const order = id - (fan ? count + stems : stack==='stem' ? count : 0);
    const segments = kind || stack==='main' ? (compact ? 64 : 128) : (compact ? 32 : 64);
    const ribs = kind===1 ? (compact ? 48 : 72) : kind ? 12 : (compact ? 14 : 18);
    const start = 4 + id*(rows+1)*8;
    const page = kind ? bookmarks[chapter] : id<count ? id : Math.round((records[start]/16-163)/10);
    defs.push({ start, page, kind, stack, order, segments, ribs, base:total });
    total += (segments+1)*(ribs+1);
  }
  for(let i=0;i<inserts;i++) plan(i);
  for(let i=0;i<bookmarks.length;i++) {
    plan(inserts+i,1);
    if(i) for(let k=2;k<=5;k++) plan(inserts+i,k);
  }

  const xyz = new Float32Array(total*3);
  const uv = new Float32Array(total*2);
  const cutUV = new Uint16Array(total*2);
  const plane = new Float32Array(total*4);
  const hull = new Int16Array(total*4);
  const ids = new Float32Array(total);
  const model = new BufferGeometry();
  model.setAttribute('position',new BufferAttribute(xyz,3));
  model.setAttribute('sheetUV',new BufferAttribute(uv,2));
  model.setAttribute('cutUV',new BufferAttribute(cutUV,2,true));
  model.setAttribute('page',new BufferAttribute(plane,4));
  model.setAttribute('hull',new BufferAttribute(hull,4,true));
  model.setAttribute('piece',new BufferAttribute(ids,1));

  // Every ruled surface continues all the way around the back of the
  // sculpture. The first few ribs turn tightly around a thin rolled lip.
  // The broad hidden face gets the same UVs in the binding and in a hand.
  const sheets = defs.map(({start, page, kind, stack, order, segments, ribs, base},id)=>{
    const fan = stack==='fan', small=stack!=='main';
    const faces = new Uint32Array(6*segments*ribs);
    const outer = kind ? ribs : 5;
    const stride = ribs+1;
    // From the front, the faces beyond the rolled lip are nearly
    // edge-on. Join their outer ribs directly. Only the airborne and
    // pulled paper needs all the inner curvature samples.
    const closed = kind ? [] : [0,4,5,ribs];
    const folded = kind ? faces : new Uint32Array(segments*(closed.length-1)*6);
    const step = kind ? 1 : small ? 2 : compact ? 2 : 4;
    const airborne = kind ? faces : new Uint32Array((segments/step)*ribs*6);
    let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity,depth=0,back=Infinity;
    for(let j=0; j<=segments; j++) {
      const v=j/segments;
      const a=start+8*rows*v;
      const x=records[a]/16-width/2, y=height/2-records[a+1]/16;
      const z=records[a+2]/16, length=records[a+3]/16;
      const t=kind ? v : .5-.5*Math.cos(Math.PI*v);
      const hinge = small ? Math.min(125,Math.max(0,Math.round((x+630)/10))) : page;
      left=Math.min(left,x); right=Math.max(right,x);
      top=Math.max(top,y); bottom=Math.min(bottom,y); depth=Math.max(depth,z);
      back=Math.min(back,z-length);
      const slope = fan ? .257+.026*Math.cos(order*.26+v*4) :
        (.205+.015*Math.sin(order*.15+v*6.5))*Math.min(1,.43+.036*order);
      const lip = Math.min(length*.48,small ? 56 : 78);
      const row=base+j*stride;
      for(let k=0;k<=ribs;k++){
        const n=row+k;
        const u=kind ? k/ribs : k<=outer
          ? (k===0 ? 0 : k===1 ? .009 : k===2 ? .081 : k===3 ? .254 : k===4 ? .53 : 1)*lip/length
          : (lip+(length-lip)*(k-outer)/(ribs-outer))/length;
        const d=length*u;
        const rim = k===0 ? 1 : k===1 ? .45 : 0;
        const arc=Math.sin(u*Math.PI);
        const rake = Math.min(length*.56,152);
        const inward = slope*rake*Math.tanh(d/rake);
        const wave=arc*(4.1*Math.sin(t*6.28+page*.3)-x*.004);
        const side = (rim-.5)*1.02-inward+wave;
        const cap = (1-2*t) * Math.min(1, d/30) * 3.8 * (1-4*t*(1-t))**5;
        xyz[n*3]=kind ? x+arc*3.6+u*wave : fan ? x-x*u*u*.05 : x+side;
        xyz[n*3+1]=kind ? y+(4-y)*u*u*.054+arc*(t-.5)*4 :
          fan ? y-side : y + cap - y*.06*u*u + 4.6*arc*Math.cos(v*4.2+page*.03);
        xyz[n*3+2]=z-d;
        ids[n]=id;
        uv[n*2]=u; uv[n*2+1]=v;
        plane[n*4]=hinge;
        plane[n*4+1]=t;
        plane[n*4+2]=kind ? u : d;
        plane[n*4+3]=kind || (fan ? -2 : small ? -1 : 0);
        for(let c=0;c<4;c++) hull[n*4+c]=Math.max(-32767,Math.min(32767,records[a+4+c]*16));
        // An insert is a folded sheet. Its own fore-edge supplies the
        // depth of the curved surface it opens onto.
        if(kind) hull[n*4]=Math.round(z*32767/512);
        if(j && k) connect(faces,6*((k-1)*segments+(j-1)),n,n-1,stride);
      }
      if(j && !kind) {
        for(let k=1;k<closed.length;k++) connect(folded,6*((k-1)*segments+j-1),row+closed[k],row+closed[k-1],stride);
        if(j%step===0) for(let k=1;k<=ribs;k++) {
          connect(airborne,6*((k-1)*(segments/step)+j/step-1),row+k,row+k-1,stride*step);
        }
      }
    }
    const span=fan ? right-left : top-bottom;
    // Develop the cut edge onto the loose sheet. Some of the profile is
    // bend (it straightens with distance), some is the actual cut. Keep
    // that contour visible in both the breeze and the lifted paper.
    for(let n=base;n<base+stride*(segments+1);n++) {
      const u=uv[2*n],v=uv[2*n+1];
      const across=(depth-xyz[3*n+2])/(depth-back);
      const length=fan ? (xyz[3*n]-left)/span : (top-xyz[3*n+1])/span;
      const edge=kind ? u : u+(small?.145:.218)*(across-u);
      const along=kind ? v : v+.24*(length-v);
      cutUV[2*n]=Math.round(Math.min(1,Math.max(0,edge))*65535);
      cutUV[2*n+1]=Math.round(Math.min(1,Math.max(0,along))*65535);
    }
    const geometry = new BufferGeometry();
    for(const [name,attribute] of Object.entries(model.attributes)) geometry.setAttribute(name,attribute);
    geometry.setIndex(new BufferAttribute(faces,1));
    return {
      id, page, kind, stack, order, base, segments, ribs,
      pivot:(left+right)/2, center:(top+bottom)/2, depth, span,
      breadth:Math.max(44,span*(fan?.64:.722)+Math.min(14,span*.08)),
      folded, airborne,
      geometry, matrix:new Matrix4(),
    };
  });

  // Keep the individual geometries, including their reverse sides. Combine
  // the submitted triangles for the resting stack in one draw. Only a
  // pulled leaf needs its own mesh and a denser grid around its free end.
  const unbound = sheets.reduce((sum,s)=>sum+Math.max(s.folded.length,s.airborne.length),0);
  const indices = new Uint32Array(unbound);
  const index = new BufferAttribute(indices,1).setUsage(DynamicDrawUsage);
  model.setIndex(index);
  const target = sheets.find(s=>s.kind===1 && s.page===cut);
  const frontCount = target?.folded.length ?? 0;
  function detach(sheet?: typeof sheets[number]) {
    let n=0;
    if (target && sheet!==target) { indices.set(target.folded); n=frontCount; }
    for(const s of sheets) {
      if (s===sheet || s===target) continue;
      indices.set(s.folded,n); n+=s.folded.length;
    }
    index.clearUpdateRanges();
    index.addUpdateRange(0,n);
    index.needsUpdate=true;
    model.setDrawRange(0,n);
  }
  detach();
  function dispose() {
    for(const s of sheets) s.geometry.dispose();
    model.dispose();
  }
  return {model,sheets,frontCount,detach,dispose};
}

function connect(dst: Uint32Array, i: number, b: number, a: number, stride: number) {
  dst[i]=a-stride; dst[i+1]=a; dst[i+2]=b;
  dst[i+3]=b; dst[i+4]=b-stride; dst[i+5]=a-stride;
}

export type PaperStack = ReturnType<typeof makeLeaves>;
export type PaperSheet = PaperStack['sheets'][number];
