// Read the studio plate as a height survey. Walk each illuminated paper
// edge along its local tangent. Only curves and their widths go to the site.
import sharp from 'sharp';
import { writeFile, mkdir } from 'node:fs/promises';
const {data:gray,info:{width:w,height:h}} = await sharp('assets/plates/paper.png')
  .removeAlpha().greyscale().raw().toBuffer({resolveWithObject:true});
if (w!==1586 || h!==992) throw Error('Unexpected paper plate');
const size = w*h;
const f32 = () => new Float32Array(size);
function sample(field,x,y) {
  const u = Math.floor(x), v = Math.floor(y), a = x-u, b = y-v;
  const i = u+v*w;
  return (field[i]*(1-a) + field[i+1]*a)*(1-b) + (field[i+w]*(1-a) + field[i+1+w]*a)*b;
}
function blur(src, radius) {
  const tmp=f32(), dst=f32();
  const scale = 1/(2*radius+1);
  for (let y=0; y<h; y++) {
    let value=0;
    for (let x=0;x<w;x++) {
      const k=y*w+x;
      if (x+radius<w) value+=src[k+radius];
      if (x>radius) value-=src[k-radius-1];
      tmp[k]=value*scale;
    }
  }
  for (let x=0; x<w; x++) {
    let value=0;
    for (let y=0;y<h;y++) {
      const k=y*w+x;
      if (y+radius<h) value+=tmp[k+radius*w];
      if (y>radius) value-=tmp[k-(radius+1)*w];
      dst[k]=value*scale;
    }
  }
  return dst;
}

// Gradients averaged in doubled-angle space give the local cross-grain
// direction, even where the two sides of an edge have opposite signs.
const xx=f32(), xy=f32(), total=f32();
for (let i=w+1;i<size-w-1;i++) {
  const dx=gray[i+1]-gray[i-1], dy=gray[i+w]-gray[i-w];
  xx[i]=dx*dx-dy*dy;
  xy[i]=2*dx*dy;
  total[i]=dx*dx+dy*dy;
}
const smooth = x=>blur(blur(x,3),2);
const xxS=smooth(xx), xyS=smooth(xy), energy=smooth(total);
const low=blur(blur(gray,2),1);
const signal=f32(), zone=new Uint8Array(size);

// The fold above the fan, and the binding of the descending stem, are
// separate stacks. A stroke cannot jump from one into the next.
function interpolate(line,x){
  let n=1;
  while(n<line.length-1 && x>line[n][0]) n++;
  const [x0,y0]=line[n-1], [x1,y1]=line[n];
  return y0+(y1-y0)*Math.max(0,Math.min(1,(x-x0)/(x1-x0)));
}
const fan=[[938,781],[950,750],[967,716],[998,692],[1026,672],[1069,637],[1110,614],
  [1163,595],[1205,585],[1228,590],[1264,605],[1286,620],[1309,649],[1328,669]];
const stem=[[688,752],[715,727],[765,721],[805,712],[840,711],[892,713],[946,703],[1020,671]];
for (let x=142;x<1447;x++) {
  const top=interpolate(fan,x), base=interpolate(stem,x);
  for (let y=12;y<980;y++) {
    const i=x+y*w;
    if(gray[i]<7) continue;
    const cerebellum=x>=939 && x<1329 && y>=top && x>=949+(y-758)*.39;
    zone[i]=cerebellum?2:(x>=688 && x<995 && y>=base?3:1);
    signal[i]=(gray[i]-low[i])*.69+gray[i]*.31;
  }
}
const normalX=f32(), normalY=f32(), score=f32();
const seeds=[];
for(let i=0;i<size;i++){
  if(!zone[i]) continue;
  const angle=.5*Math.atan2(xyS[i],xxS[i]);
  const nx=Math.cos(angle), ny=Math.sin(angle);
  normalX[i]=nx; normalY[i]=ny;
  const x=i%w, y=Math.floor(i/w);
  const a=sample(signal,x-nx*2.7,y-ny*2.7), b=sample(signal,x+nx*2.7,y+ny*2.7);
  const high=signal[i]-.5*(a+b);
  const coherence=Math.hypot(xxS[i],xyS[i])/(energy[i]+14);
  score[i]=high*coherence;
  if (score[i]>1.5 && gray[i]>26 && signal[i]>=sample(signal,x+nx,y+ny) && signal[i]>sample(signal,x-nx,y-ny)) seeds.push(i);
}
seeds.sort((a,b)=>score[b]-score[a]);
const occupied=new Uint8Array(size);
const pixel=(x,y)=>Math.round(x)+w*Math.round(y);
function refine(x,y,dx,dy,limit,group){
  let best=-Infinity, rx=0, ry=0;
  for(let d=-limit;d<=limit;d+=.25){
    const u=x+d*dx,v=y+d*dy;
    if(zone[pixel(u,v)]!==group) continue;
    const value=sample(score,u,v) - Math.abs(d)*1.55;
    if(value>best){best=value;rx=u;ry=v;}
  }
  if(best < -.05 || occupied[pixel(rx,ry)]) return;
  return {x:rx,y:ry};
}
function follow(p,sign,group) {
  const line=[];
  let idx=pixel(p.x,p.y), nx=sign*normalX[idx],ny=sign*normalY[idx];
  for (let k=0;k<195;k++){
    const len=3.4;
    const q=refine(p.x-ny*len,p.y+nx*len,nx,ny,2.75,group);
    if (!q) break;
    idx=pixel(q.x,q.y);
    const dot=nx*normalX[idx]+ny*normalY[idx];
    if(Math.abs(dot)<.67) break;
    const polarity=dot<0?-1:1;
    nx=.23*nx+.77*normalX[idx]*polarity;
    ny=.23*ny+.77*normalY[idx]*polarity;
    const unit=Math.hypot(nx,ny);
    nx/=unit; ny/=unit;
    if(k>7 && Math.hypot(q.x-line[k-7].x,q.y-line[k-7].y)<14) break;
    line.push(q);
    p=q;
  }
  return line;
}
const lines=[];
for (const i of seeds){
  if (occupied[i]) continue;
  const group=zone[i],p=refine(i%w,Math.floor(i/w),normalX[i],normalY[i],1,group);
  if(!p) continue;
  const pts=[...follow(p,-1,group).reverse(),p,...follow(p,1,group)];
  if(pts.length<5) continue;
  if ((group===2 && pts[0].x<pts.at(-1).x) || (group!==2 && pts[0].y>pts.at(-1).y)) pts.reverse();
  for (const {x,y} of pts){
    for(let j=-4;j<=4;j++) for(let k=-4;k<=4;k++) if(k*k+j*j<=17) occupied[pixel(x+k,y+j)]=1;
  }
  const points=pts.map(({x,y},idx)=>{
    const prev=pts[Math.max(0,idx-1)],next=pts[Math.min(pts.length-1,idx+1)];
    const x0=.17*(prev.x+next.x)+.66*x;
    const y0=.17*(prev.y+next.y)+.66*y;
    // Sample the valley on either side to bound the rolled edge.
    const length=Math.hypot(next.y-prev.y,next.x-prev.x);
    const across=(next.y-prev.y)/length, down=(prev.x-next.x)/length;
    function side(sign){
      let depth=Infinity, width=2;
      for(let d=1.5;d<=9;d+=.5) {
        const level=sample(gray,x+sign*d*across,y+sign*d*down);
        if(level<depth){depth=level;width=d;}
        else if(level-depth>6) break;
      }
      return width;
    }
    return [x0+.5,y0+.5,side(-1),side(1)];
  });
  lines.push({group,points});
}

// A trace stores a 1/8 pixel position and two 4-bit half widths.
const count=lines.reduce((n,l)=>n+l.points.length,0);
const binary=Buffer.alloc(4+lines.length*2+count*5);
binary.writeUInt16LE(1,0);
binary.writeUInt16LE(lines.length,2);
let ptr=4;
for(const {group,points} of lines){
  binary.writeUInt16LE(group*4096+points.length,ptr); ptr+=2;
  for(const [x,y,l,r] of points){
    binary.writeUInt16LE(Math.round(x*8),ptr);
    binary.writeUInt16LE(Math.round(y*8),ptr+2);
    binary[ptr+4]=(Math.round((l-1.5)*2)<<4)|Math.round((r-1.5)*2);
    ptr+=5;
  }
}
await writeFile('public/art/edges.bin',binary);
console.log(lines.length,'paper edges', count,'knots',binary.length,'bytes');
for (const g of [1,2,3]){
  const group=lines.filter(l=>l.group===g);
  const lengths=group.map(l=>l.points.length*3.4).sort((a,b)=>b-a);
  const all=zone.reduce((n,i)=>n+(i===g),0);
  const covered=occupied.reduce((n,v,i)=>n+(v && zone[i]===g),0);
  console.log('group',g,group.length,'curves, median and longest lengths',
    Math.round(lengths[lengths.length>>1]),Math.round(lengths[0]), '4px coverage', Math.round(covered/all*100)+'%');
}
if (process.argv.includes('--inspect')) {
  // Draw a wireframe from the measured coordinates alone for inspection.
  const svg='<svg viewBox="0 0 '+w+' '+h+'" width="'+w+'" height="'+h+'" xmlns="http://www.w3.org/2000/svg">'+
    '<rect width="100%" height="100%" fill="#090909"/>'+
    lines.map(({group,points},i)=>'<polyline fill="none" stroke="'+['','#fff','#ff7640','#8becdc'][group]+
      '" stroke-width="1.35" stroke-opacity="'+(.43+.57*((i*37)%100)/100)+'" points="'+points.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')+'"/>').join('')+'</svg>';
  await mkdir('.impeccable/review',{recursive:true});
  await sharp(Buffer.from(svg)).png().toFile('.impeccable/review/wire.png');
}
