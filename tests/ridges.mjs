// Read the production screenshots from tests/edges.mjs. A blur or a
// translation could pass a radius check. The two *existing* cuts under
// the finger must actually move apart across the grain of the paper.
import sharp from 'sharp';
import assert from 'node:assert/strict';

const dir = '.impeccable/review/' + (process.argv[2] || 'edge');
const image = file => sharp(file).greyscale().raw().toBuffer({resolveWithObject:true});
for (const name of ['fan','above','stem','fold']) {
  const {data:rest,info:{width,height}} = await image(dir+'-'+name+'-off.png');
  const {data:lifted} = await image(dir+'-'+name+'-on.png');
  const cx = Math.floor(width/2), cy = Math.floor(height/2);
  // Estimate the dominant direction of changes in luma before the turn.
  let xx=0, xy=0, yy=0;
  for(let y=cy-12;y<=cy+12;y++) for(let x=cx-12;x<=cx+12;x++) {
    const k=y*width+x;
    const dx=rest[k+1]-rest[k-1], dy=rest[k+width]-rest[k-width];
    xx+=dx*dx;
    xy+=dx*dy;
    yy+=dy*dy;
  }
  const angle=.5*Math.atan2(2*xy,xx-yy);
  const u=Math.cos(angle), v=Math.sin(angle);
  assert.ok(Math.abs(name==='fan'?v:u)>.8, name+' unexpected grain');
  function pair(pixels) {
    const sweep=[];
    for(let d=-52;d<=52;d++) {
      let sum=0;
      for(let s=-3;s<=3;s++) {
        const x=Math.round(cx+u*d-v*s), y=Math.round(cy+v*d+u*s);
        sum+=pixels[y*width+x];
      }
      sweep.push(sum/7);
    }
    // Ignore texture smaller than a crease or quieter than its shadow.
    const peaks=[];
    for(let i=9;i<sweep.length-9;i++) {
      const peak=sweep[i];
      if(peak<=sweep[i-1] || peak<sweep[i+1]) continue;
      if(peak-Math.min(...sweep.slice(i-9,i))<12) continue;
      if(peak-Math.min(...sweep.slice(i+1,i+10))<12) continue;
      // Fit a parabola to place the crest between two pixels.
      const before=sweep[i-1], after=sweep[i+1];
      peaks.push(i-52+.5*(before-after)/(before-2*peak+after));
    }
    return [peaks.findLast(x=>x<0),peaks.find(x=>x>=0)];
  }
  const [left,right]=pair(rest), [a,b]=pair(lifted);
  console.log(name,'crest positions in capture pixels',...[left,right].map(x=>x.toFixed(1)),'to',...[a,b].map(x=>x.toFixed(1)));
  assert.ok(a<left && b>right && b-a>=right-left+5, name+' did not open on both sides');
}
