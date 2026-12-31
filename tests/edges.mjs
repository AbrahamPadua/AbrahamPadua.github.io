// Compare a pressed leaf with the untouched book. Touch input keeps the
// camera fixed, so a second patch moving elsewhere is an actual regression.
import { launch } from './chrome.mjs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { serve } from './serve.mjs';

const server = process.env.TEST_URL ? null : await serve();
const root = server?.base || process.env.TEST_URL;
const folder = '.impeccable/review/';
const tag = process.argv[2] || 'edge';
await mkdir(folder,{recursive:true});
const browser = await launch('--enable-unsafe-swiftshader');
try {
  const page = await browser.newPage({viewport:{width:1586,height:992}, hasTouch:true,deviceScaleFactor:1.5});
  page.on('pageerror',console.error);
  page.on('console', m=>{if(['error','warning'].includes(m.type())) console.log(m.text().slice(0,350));});
  const subject = process.argv[3] || 'audiosweep';
  await page.goto(root+'/?subject='+subject);
  await page.locator('[data-renderer=three] canvas').waitFor({timeout:25000});
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
  const {x,y,width,height} = await page.locator('[data-renderer=three] canvas').boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const comparison = async() => {
    // Chrome can redraw the edges of the large letters one level lighter.
    const png = await page.screenshot({scale:'css',style:'.display-name{visibility:hidden}'});
    return sharp(png).greyscale().raw().toBuffer();
  };
  // Software GL can take longer than the nominal turn, especially when
  // entering a newly compiled shader. Require two identical frames before
  // attributing any change to a press. A held leaf also comes to rest.
  async function settled(label) {
    let previous = await comparison();
    for(let attempt=0;attempt<12;attempt++) {
      await page.waitForTimeout(215);
      const next = await comparison();
      if(previous.equals(next)) return next;
      previous = next;
    }
    assert.fail(label+' did not settle');
  }
  let original = await settled('arrival');
  const issues=[];
  const fanShift = {audiosweep:0,music:44,attention:63}[subject];
  // Centre the fourth press between the two bright edges of the new bank.
  const positions=[['fan',1200+fanShift,707],['above',1200+fanShift,515],['stem',915,816],['fold',569,383]];
  // Two close presses on opposite sides of the overhanging fold. Its
  // neighboring stack is inside the brush radius but must stay still.
  // Retest the inner fan after Music opens and the fan moves sideways.
  if (!process.argv[3]) positions.push(
    ['overhang',1215,562,'audiosweep',[1202,616,1234,656]],
    ['underneath',1215,620,'audiosweep',[1202,527,1234,560]],
    ['stem-side',930,773,'audiosweep',[975,737,1004,775]],
    ['fan-side',994,762,'audiosweep',[911,743,939,787]],
    ['music-inner',1100,708,'music'],
    ['attention-fan',1215,662,'attention'],
  );
  let current=subject;
  for(const [name,u,v,id=subject,protectedArea] of positions) {
    if(id!==current) {
      await page.locator('[data-id='+id+'] .subject-name').tap();
      await page.locator('[data-subject='+id+']').waitFor();
      await page.waitForTimeout(1250);
      current=id;
      original=await settled(id+' spread');
    }
    const cx=x+width*u/1586, cy=y+height*v/992;
    const clip={x:Math.round(cx-158),y:Math.round(cy-133),width:316,height:266};
    await page.screenshot({path:folder+tag+'-'+name+'-off.png',clip});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx,y:cy}]});
    await page.waitForTimeout(840);
    const now=await settled(name+' press');
    await page.screenshot({path:folder+tag+'-'+name+'-on.png',clip});
    let peak=0, changed=0, far=0, distance=0, near=0, leaked=0;
    for(let i=0;i<now.length;i++){
      const diff=Math.abs(now[i]-original[i]);
      peak=Math.max(peak,diff);
      if(diff<6)continue;
      const sx=i%1586, sy=Math.floor(i/1586);
      const radius=Math.hypot(sx-cx,sy-cy);
      distance=Math.max(radius,distance);
      if(radius<13) near++;
      if(radius>92) far++;
      if(protectedArea) {
        const [x1,y1,x2,y2]=protectedArea;
        const px=(sx-x)*1586/width, py=(sy-y)*992/height;
        if(px>x1 && px<x2 && py>y1 && py<y2) leaked++;
      }
      changed++;
    }
    console.log(name,{peak,changed,near,far,leaked,radius:Math.round(distance)});
    if(peak<14 || near<16 || changed<75 || far>3 || leaked>0) issues.push(name);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    await page.waitForTimeout(660);
    assert.ok((await settled(name+' release')).equals(original),name+' left a change after release');
  }
  assert.deepEqual(issues,[]);
} finally {
  await browser.close();
  server?.close();
}
