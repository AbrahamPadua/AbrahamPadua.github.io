// Draw the sculpture in millimetre-like model units, one section at a
// time. This source has no photographs or sampled colours. The binary
// contains XYZ coordinates, depth, surface orientation and open sky only.
// Use --base to regenerate the original guides or --from-blender to
// finish the edited contours exported from the working Blender model.
import { readFile, writeFile } from 'node:fs/promises';

const inStudio = process.argv.includes('--from-blender');
if (!inStudio && !process.argv.includes('--base')) throw Error('Supply --from-blender or --base');
const edited = inStudio ? await readFile('.impeccable/build/profiles.bin') : null;

const rows=128;
const count=126, stems=27, fans=28;
if (edited && edited.length!==(count+stems+fans+3)*(rows+1)*8) throw Error('Unexpected profile count');
function control(sheet,j,guide) {
  if (!edited) return guide();
  const k=8*(sheet*(rows+1)+j);
  return Array.from({length:4},(_,c)=>edited.readInt16LE(k+2*c)/16);
}
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const f=clamp((x-a)/(b-a));return f*f*(3-2*f);};
const {sin,cos,sqrt,PI,exp}=Math;
const bell=(x,r)=>exp(-((x/r)**2));

// Hermite interpolation through hand-placed guides. The derivatives
// account for unequal distances between consecutive control points.
function curve(nodes) {
  const tangent=nodes.map((_,i)=>{
    const a=nodes[Math.max(0,i-1)], b=nodes[Math.min(nodes.length-1,i+1)];
    return (b[1]-a[1])/(b[0]-a[0]);
  });
  return (x)=>{
    let j=0;
    while(j<nodes.length-2 && nodes[j+1][0]<x) j++;
    const [a,l]=nodes[j], [b,r]=nodes[j+1], t=clamp((x-a)/(b-a));
    return l+(r-l)*t*t*(3-2*t)+(b-a)*t*(1-t)*((1-t)*tangent[j]-t*tangent[j+1]);
  };
}

const crown=curve([
  [167,494],[182,452],[212,370],[227,334],[251,301],[286,255],[327,212],[377,177],
  [408,154],[462,127],[509,106],[552,85],[601,74],[639,59],[669,45],[716,53],
  [776,31],[821,37],[856,48],[881,36],[930,27],[977,36],[1031,62],[1094,88],
  [1135,112],[1189,152],[1235,187],[1280,236],[1323,304],[1350,353],
  [1388,413],[1402,451],[1419,502],
]);
const lower=curve([
  [167,536],[186,584],[221,640],[255,668],[315,695],[392,685],[426,704],[462,700],
  [481,718],[507,747],[565,772],[606,782],[653,773],[687,749],[718,729],
  [771,720],[822,712],[897,716],[955,701],[1002,683],[1051,656],[1110,618],
  [1165,596],[1210,586],[1242,590],[1293,630],[1346,663],[1377,638],[1404,594],[1419,520],
]);

// The large folds run diagonally across successive pages. The depth
// field is cut into the leading edge of each sheet. None is a painted
// stripe. Crossing grooves taper at both ends to form rounded gyri.
function sulcus(radius,depth,...points) {
  const guide=curve(points);
  const start=points[0][0], end=points.at(-1)[0];
  return (x,y)=>{
    if(x<start || x>end) return 0;
    const f=smooth(0,radius*2.5,Math.min(x-start,end-x));
    const q=(y-guide(x))/radius;
    return depth*f*(bell(q,1)-.17*bell(Math.abs(q)-1.72,1.12));
  };
}
const furrows=[
  sulcus(18,54,[250,359],[314,314],[370,301],[422,217],[508,170],[564,121],[634,91],[767,58],[877,78]),
  sulcus(22,83,[384,320],[452,241],[545,215],[607,192],[655,140],[737,113],[798,99],[873,50],[972,40]),
  sulcus(31,104,[206,508],[271,478],[327,477],[400,387],[467,405],[524,325],[606,309],[672,250],[745,227],[802,193],[839,134],[867,80]),
  sulcus(20,65,[345,280],[389,269],[440,291],[493,275],[545,285],[582,275]),
  sulcus(26,87,[348,622],[387,579],[446,596],[500,584],[566,539],[658,534],[726,466],[777,424],[885,388],[974,352],[1034,272],[1122,269],[1218,352],[1280,414],[1401,460]),
  sulcus(23,69,[155,573],[237,529],[277,555],[308,581],[357,605],[399,665],[481,672]),
  sulcus(20,69,[221,608],[285,615],[363,681],[437,728]),
  sulcus(22,75,[523,637],[569,645],[646,618],[684,594],[723,580],[761,529],[853,484],[940,475],[993,395],[1063,373]),
  sulcus(20,66,[465,708],[523,690],[595,706],[665,666],[761,658],[816,620],[883,592],[1010,559],[1081,511],[1181,462],[1255,492],[1358,584],[1403,586]),
  sulcus(19,53,[618,768],[676,708],[798,689],[859,659],[965,640],[1096,570],[1175,550],[1270,575],[1343,645]),
  sulcus(31,83,[760,243],[797,228],[837,241],[864,285],[913,260],[962,216],[1015,210],[1101,171],[1183,213],[1229,280]),
  sulcus(18,58,[830,140],[885,167],[945,128],[1002,137],[1079,160],[1169,151]),
  sulcus(24,76,[890,107],[948,61],[1007,82],[1096,153],[1186,163],[1271,239]),
  sulcus(19,72,[1034,294],[1083,322],[1150,315],[1224,383],[1290,407],[1344,475],[1427,492]),
  sulcus(19,57,[1152,180],[1224,260],[1282,290],[1378,386]),
  sulcus(19,61,[1150,424],[1211,413],[1262,442],[1339,518],[1408,555]),
];
const central=curve([[45,868],[116,828],[175,807],[241,839],[303,819],[388,767],[449,739]]);
const front=curve([[105,47],[161,54],[215,28],[260,1],[315,-13],[377,-31],[422,-47],[499,-32],[547,-30],[606,-14],[660,-4],[720,0]]);
const temporal=curve([[50,36],[164,19],[216,28],[267,15],[348,20],[417,12],[483,16],[546,1],[624,-11],[705,-4]]);
const bulge=(x,y)=>{
  let a=0;
  for(const f of furrows) a+=f(x,y);
  a+=89*bell(x-central(y),23)*smooth(50,162,y)*smooth(470,339,y);
  a+=64*bell(x-457+23*sin(y/58),19)*bell(y-449,137);
  a+=40*bell(x-1079-20*sin(y/67),17)*bell(y-338,122);
  return 1.49*Math.tanh(a/138)*103;
};
const orbit=(x,y)=>front(y)*bell(x-433,128)+temporal(y)*bell(x-1023,118)
    +6.6*sin(y/52+x/58)+3.7*sin(y/31-x/40)+2.1*sin(.071*y+.021*x);

function cortex(i,v) {
  const base=168+9.88*(i+.5);
  const round=smooth(165,287,base)*smooth(1414,1262,base);
  const t=.5-.5*cos(PI*v);
  let x=base,y;
  for(let k=0;k<3;k++) {
    const top=crown(x),bottom=lower(x);
    y=top+(bottom-top)*t;
    x=base+round*orbit(base,y);
  }
  const section=Math.sqrt(Math.max(.001,1-((base-790)/630)**2));
  const ramp=Math.pow(Math.max(0,sin(PI*v)),.74);
  const h=(95+257*section)*ramp;
  const fold=bulge(x,y)*smooth(0,.38,ramp)*round;
  const z=h-fold+round*9.4*sin(.034*x+.041*y)*ramp;
  // A planed inner edge and a fluted outer edge, on a slight rake.
  x-=(.2+.055*sin(y*.011+x*.009))*fold+3.5*sin(7.5*v+.12*i)*ramp;
  y+=fold*.102 + 2.7*sin(.63*i+5*v)+1.4*cos(i*.31-v*12);
  for(const guide of guides) {
    const di=i-guide.at+.5;
    const w=1-smooth(1.5,9,Math.abs(di));
    x+=w*(guide.x(y)+(di+.73)*9.44-x);
  }
  const end=Math.min(v,1-v);
  x-=(1-smooth(0,.114,end))*(1.2+1.2*smooth(1160,1350,base));
  return [x,y,z,Math.max(10,z+h*.88+10)];
}

function stem(i,v) {
  const base=675+10.35*i;
  const t=.5-.5*cos(PI*v);
  const top=lower(base)-47-6*sin(i*.12);
  const tip=curve([[669,741],[730,771],[800,810],[847,866],[879,927],[906,950],[946,958]]);
  const bottom=tip(base);
  const y=top+(bottom-top)*t;
  const x=base+.115*(y-top)-22*sin(t*PI+i/74)+3*sin(t*6.3+i*.32)
    +15*smooth(893,944,base)*bell(y-750,72);
  const r=sqrt(Math.max(.05,1-((i-15)/17)**2));
  const depth=(71+60*r)*Math.pow(sin(PI*v),.77);
  const z=-29+depth+16*sin(t*5.3-i*.13)-38*bell(t-.24,.134);
  return [x,y,z,Math.max(10,depth*2)];
}

// A wedge of thin paper curves around a diagonal cleft at the back
// of the book. The two lobes share a recessed central seam.
const fanTop=curve([[933,631],[979,660],[1022,615],[1080,597],[1150,567],[1230,558],[1270,563],[1323,572]]);
const fanSeam=curve([[947,738],[986,740],[1025,775],[1075,744],[1149,707],[1225,678],[1312,681]]);
const fanBottom=curve([[941,808],[990,831],[1020,848],[1080,864],[1163,874],[1250,886],[1317,914]]);

function fan(i,v) {
  const f=(i+.5)/fans;
  const t=.5-.5*cos(PI*v);
  const a=(f-.5)*2;
  const r=sqrt(Math.max(.01,1-a**2));
  const left=941+170*(1-r)**1.3;
  const right=1140+168*r+1.15*sin(2.11*i);
  const x=left+(right-left)*t;
  const mid=fanSeam(x);
  const h=a<0?mid-fanTop(x):fanBottom(x)-mid;
  const pinch=bell(x-1014+31*a,110);
  const bend=bell(x-1020+42*a,24);
  const tilt=sin(PI*a);
  const turn=a-.205*tilt*pinch+.025*tilt*smooth(1053,1228,x);
  const wrinkle=1.22*sin(i*2.1+x*.05)+1.1*sin(i*.85+x*.115)+.82*sin(i*3.21+t*9);
  // Roll the tip into the hidden face of each leaf. Supply enough
  // depth at both ends to keep the edges continuous at an angle.
  const roll=smooth(.855,1.,t);
  const y=mid+turn*h-8*a*bell(x-1040,58)+wrinkle+4*tilt*bend+2.1*sin(x*.029-i*.43)
    -3.8*cos(x*.064+i*.12)*pinch+1.3*sin(x*.019-i*.56)+1.7*sin(x*.022+i*.33)
    -roll*(3.5+13*a)+a*5*bell(x-1170,91);
  const depth=(47+95*r)*Math.pow(sin(PI*v),.62);
  const z=depth-39*bend*r-83*bell(f-.503,.05)+6*cos(t*9+i*.17)
    -16-64*bell(x-940,39)+6.5*sin(i*2.1+t*14);
  return [x,y,z,Math.max(9,depth*1.85+81*roll+30*(1.-smooth(.02,.13,t)))];
}

// The orange leaves are indexed into the same binding. Their three
// illustrated margins are hand cut to fit the corresponding page.
const marks=[
  [[481,106],[479,138],[488,168],[459,204],[451,236],[428,274],[417,306],[420,334],[407,365],[396,393],[386,425],[390,451],[394,476],[403,506],[400,533],[405,563],[417,595],[424,626],[428,655],[430,685],[431,714]],
  [[741,32],[737,71],[729,110],[723,148],[723,186],[728,222],[736,259],[742,297],[743,335],[739,373],[735,410],[732,447],[731,484],[730,521],[728,558],[726,596],[727,633],[732,672],[739,713],[744,753],[743,791]],
  [[1062,66],[1052,101],[1043,136],[1039,175],[1040,216],[1042,257],[1043,298],[1042,338],[1040,378],[1040,418],[1040,459],[1037,498],[1030,534],[1021,571],[1013,607],[1011,645],[1015,689],[1021,733],[1024,775],[1022,815],[1016,852]],
];

const guides=marks.map((mark,j)=>({
  at:[27,57,86][j],
  x:curve(mark.map(([x,y])=>[y,x])),
}));
const profiles = [];
function add(n,shape) {
  const start=profiles.length;
  for(let i=0;i<n;i++) profiles.push(Array.from({length:rows+1},(_,j)=>
    control(start+i,j,()=>shape(i,j/rows))));
  for (let i=0;i<n;i++) {
    const leaf=profiles[start+i];
    for(let j=0;j<=rows;j++) {
      const p=leaf[j];
      const prev=profiles[start+Math.max(0,i-1)][j], next=profiles[start+Math.min(n-1,i+1)][j];
      const a=leaf[Math.max(j-1,0)], b=leaf[Math.min(rows,j+1)];
      // Normals of the swept envelope carry broad studio illumination.
      const l=[next[0]-prev[0],prev[1]-next[1],next[2]-prev[2]];
      const d=[b[0]-a[0],a[1]-b[1],b[2]-a[2]];
      const normal=[d[1]*l[2]-d[2]*l[1],d[2]*l[0]-d[0]*l[2],d[0]*l[1]-d[1]*l[0]];
      const len=Math.max(.001,Math.hypot(...normal))*(normal[2]<0?-1:1);
      p.push(...normal.map(c=>c/len),1);
    }
  }
}
add(count,cortex);
add(stems,stem);
add(fans,fan);

// Horizon visibility on the actual three stacks. A deep groove sees less
// of the dome than a crest. Store a scalar fraction of open sky. The GL
// material evaluates the key, grazing light and page contact at draw time.
function horizon(surfaces) {
  const size=85, bins=new Map();
  for(const line of surfaces) for(const p of line) {
    const cell=Math.floor(p[0]/size)*64+Math.floor(p[1]/size);
    if(!bins.has(cell)) bins.set(cell,[]);
    bins.get(cell).push(p);
  }
  const slices=20;
  const sky=new Float32Array(slices);
  for(const [cell,line] of bins) {
    const near=[];
    for(let ix=-2;ix<=2;ix++) for(let iy=-2;iy<=2;iy++)
      for(const q of bins.get(cell+ix*64+iy)??[]) near.push(q);
    for(const p of line) {
      sky.fill(0);
      for(const q of near) {
        const dz=q[2]-p[2];
        if(dz<1) continue;
        const dx=q[0]-p[0],dy=q[1]-p[1];
        const d2=dx*dx+dy*dy;
        if(d2>24000) continue;
        const cast=dz*dz/(d2+dz*dz+60)*(1-d2/24000);
        const k=(slices+Math.round(Math.atan2(dy,dx)*slices/(2*PI)))%slices;
        if(cast>sky[k]) sky[k]=cast;
      }
      let occlusion=0;
      for(let k=0;k<slices;k++) occlusion+=sky[k]*(1-.44*sin(2*PI*k/slices)-.23*cos(2*PI*k/slices));
      p[7]=clamp(1-occlusion/slices,.14,1);
    }
  }
}
horizon(profiles);
for(const [index,mark] of marks.entries()) {
  const x=curve(mark.map(([p],i)=>[i/20,p]));
  const y=curve(mark.map(([,p],i)=>[i/20,p]));
  profiles.push(Array.from({length:rows+1},(_,j)=>{
    const v=j/rows;
    const [px,py]=control(profiles.length,j,()=>[x(v),y(v)]);
    let z=3+321*sin(PI*v)**.54;
    if(index===0) {
      // Seat Audiosweep on the adjoining fore-edges. The rolled lip at
      // the head falls with the silhouette, even from an oblique view.
      z=8;
      for(let sheet=23;sheet<=30;sheet++) for(const p of profiles[sheet]) {
        const d=Math.max(0,Math.abs(p[1]-py)-10);
        z=Math.max(z,p[2]-d*d*.047);
      }
    }
    return [px,py,z,38+z*1.95,0,0,1,1];
  }));
}
const data=new Int16Array(4+profiles.length*(rows+1)*8);
data.set([2,rows,stems,fans]);
let k=4;
for(const profile of profiles) for(const p of profile) {
  for(let i=0;i<8;i++) data[k++]=Math.round((i<4?16:2048)*p[i]);
}
await writeFile('public/art/relief.bin',new Uint8Array(data.buffer));
console.log(profiles.length,'profiles of',rows+1,'3D points,',data.byteLength,'bytes');
