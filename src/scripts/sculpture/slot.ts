// Ray casts through the real folded mesh establish the two walls of
// an insert slot. The rows are in model space, not in a sheet's UVs:
// a row on a deep groove can face a different row of the next cut.
export type Bank = { folded: Uint32Array };
const pitch = 3;
const w = 201, h = 265, y0 = -276, z0 = -102;
const index = (y: number, z: number) => y * w + z;
const atY = (y: number) => (y - y0) / pitch;
const atZ = (z: number) => (z - z0) / pitch;
const clamp = (t: number, high: number) => Math.min(high - 1.00001, Math.max(0, t));
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

export function fitSlot(grid: Float32Array, banks: Bank[], mark: number, side: number) {
  const before = new Float32Array(w*h).fill(-800);
  const after = new Float32Array(w*h).fill(800);
  const nose = new Float32Array(h).fill(-70);
  const lip = new Float32Array(h).fill(-70);
  const point = new Float32Array(h);
  const count = new Float32Array(h);
  for (let page=mark-16;page<mark+16;page++) {
    const a = banks[page].folded;
    const left = page<mark;
    const dst = left ? before : after;
    const near = Math.abs(page+.5-mark)<2;
    for(let i=0; i<a.length;i+=3) {
      const m=a[i]*3, n=a[i+1]*3, l=a[i+2]*3;
      const ay=atY(grid[m+1]),az=atZ(grid[m+2]);
      const by=atY(grid[n+1]),bz=atZ(grid[n+2]);
      const cy=atY(grid[l+1]),cz=atZ(grid[l+2]);
      const dy=by-ay, dz=bz-az, ey=cy-ay, ez=cz-az, det=dy*ez-dz*ey;
      if(Math.abs(det)<1e-7)continue;
      const top=Math.min(h-1, Math.floor(Math.max(ay,by,cy)));
      const far=Math.max(0, Math.ceil(Math.min(az,bz,cz)));
      const front=Math.min(w-1, Math.floor(Math.max(az,bz,cz)));
      for(let r=Math.max(0,Math.ceil(Math.min(ay,by,cy)));r<=top;r++){
        for(let z=far;z<=front;z++){
          const u=((r-ay)*ez-(z-az)*ey)/det;
          const v=(dy*(z-az)-dz*(r-ay))/det;
          if(u < -1e-7 || v < -1e-7 || u+v>1.0000001)continue;
          const q = index(r,z);
          const x=grid[m]+(grid[n]-grid[m])*u+(grid[l]-grid[m])*v;
          dst[q]=left?Math.max(dst[q],x):Math.min(dst[q],x);
          if(near)nose[r]=Math.max(nose[r],z*pitch+z0);
          if(near || left===(side<0))lip[r]=Math.max(lip[r],z*pitch+z0);
        }
      }
    }
  }
  // A smooth guide through the narrowest part of the slot. Continue
  // the curve above the last cut so the exposed corner can bend freely.
  const field = new Float32Array(h*w);
  for(let r=0;r<h;r++){
    for(let z=0;z<w;z++){
      const q=index(r,z);
      const lo=before[q],hi=after[q];
      if(lo>-800 && hi<800) {
        field[q]=(lo+hi)*.5;
        point[r]=field[q];
        count[r]++;
      }
    }
  }
  let first=count.findIndex(n=>n>0);
  for(let r=0;r<h;r++) {
    if(!count[r])point[r]=point[r? r-1 : first];
    for(let z=0;z<w;z++){
      const q=index(r,z);
      if(before[q]===-800 || after[q]===800)
        field[q]=Math.min(after[q]-1.85,Math.max(before[q]+1.85,point[r]));
    }
  }
  // Relax the bending energy inside the actual interval. Each sample
  // stays between the two surfaces, including overhanging lips.
  for(let pass=0;pass<40;pass++)for(let j=1;j<h-1;j++){
    const r=pass%2 ? h-1-j : j;
    for(let z=1;z<w-1;z++) {
      const q=index(r,z);
      const guide=.25*(field[q-1]+field[q+1]+field[q-w]+field[q+w]);
      const bend=field[q]+1.8*(guide-field[q]);
      field[q]=Math.max(before[q]+1.95,Math.min(after[q]-1.95,bend));
    }
  }
  function xAt(y:number,z:number) {
    const r=clamp(atY(y),h), c=clamp(atZ(z),w);
    const row=Math.floor(r),col=Math.floor(c),q=index(row,col);
    return lerp(lerp(field[q],field[q+1],c-col),lerp(field[q+w],field[q+w+1],c-col),r-row);
  }
  function roof(y:number, broad=false) {
    const r=atY(y);
    const values=broad ? lip : nose;
    let height=12;
    for(let k=Math.max(0,Math.floor(r)-35);k<=Math.min(h-1,r+35);k++) {
      const miss=Math.max(0,Math.abs(k-r)*pitch-(broad?21:5));
      height=Math.max(height,values[k]-.048*miss*miss);
    }
    return height;
  }
  return {xAt, roof, field};
}
