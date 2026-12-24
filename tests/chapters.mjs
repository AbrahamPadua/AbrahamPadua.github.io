// Exercise real point coordinates. Clicking a locator by name could hide a
// discrepancy between the picture and the corresponding paper link.
import { launch } from './chrome.mjs';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
import { watchTurn, checkTurn } from './page-turn.mjs';
const server=process.env.TEST_URL ? null : await serve();
const root=server?.base||process.env.TEST_URL;
const out='.impeccable/review/';
const tag=process.argv[2]||'point';
await mkdir(out,{recursive:true});
const browser = await launch('--enable-unsafe-swiftshader');
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,350));});
  const errors=[];
  await watchTurn(page);
  // The first local riffle can trigger shader compilation on a cold GPU.
  // Measure the actual resting silhouette after the last draw.
  await page.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype;
    const draw=gl.drawElements;
    window.lastPaperDraw=0;
    gl.drawElements=function(...args) {
      const result=draw.apply(this,args);
      window.lastPaperDraw=performance.now();
      return result;
    };
  });
  await page.goto(root+'/');
  const canvas=page.locator('[data-renderer=three] canvas');
  const photo=label=>page.screenshot({path:out+tag+'-'+label+'.png'});
  const opening=page.locator('.opening');
  const subject=()=>opening.getAttribute('data-subject');
  await canvas.waitFor({timeout:22000});
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
  // Compare the actual paper silhouette across the black margins and
  // between two unlinked folds, without the type around it.
  async function center(x,y) {
    const before=await page.evaluate(()=>window.lastPaperDraw);
    await page.mouse.move(x,y);
    await page.waitForFunction(previous=>window.lastPaperDraw>previous &&
      performance.now()-window.lastPaperDraw>170, before, {timeout:6000});
    const clip=await canvas.boundingBox();
    const {data,info}=await sharp(await page.screenshot({clip,style:'.display-name,.introduction,.subjects{visibility:hidden}'})).greyscale().raw().toBuffer({resolveWithObject:true});
    let sum=0,count=0;
    for (let i=0;i<data.length;i++) {
      const u=i%info.width;
      if(data[i]<20) continue;
      sum+=u;
      count++;
    }
    assert.ok(count>300000,'Paper is visible');
    return sum/count;
  }
  const outside=(await center(1408,450))-(await center(32,450));
  const inside=(await center(1072,565))-(await center(362,565));
  console.log('Horizontal travel in CSS pixels',{outside,inside});
  assert.ok(outside>23 && outside<40,'Visible travel across the margins');
  assert.ok(inside>0 && inside<outside*.16,'Fine movement on the paper');
  const home=page.url();
  for (const [id,x,y] of [['audiosweep',451,421],['music',666,381],['attention',900,386]]) {
    await page.mouse.move(x,y);
    await page.waitForTimeout(820);
    assert.equal(await subject(),id);
    assert.equal(await opening.evaluate(el=>el.hasAttribute('data-expanded')),id==='audiosweep');
    await page.mouse.move(762,597);
    await page.waitForTimeout(720);
    assert.equal(await subject(),'audiosweep',id+' closes over unlinked paper');
    assert.equal(await opening.getAttribute('data-expanded'),null);
    assert.equal(page.url(),home);
  }
  await page.mouse.move(670,371);
  await page.mouse.move(762,597);
  await page.waitForTimeout(250);
  assert.equal(await subject(),'audiosweep','A quick pass does not open a bookmark');
  async function checkInk(id,box) {
    // Exclude the slivers of the other two subjects. Use real rendered
    // color so a shift in the shader or CSS crop is visible to this test.
    const [left,right]={audiosweep:[.13,.335],music:[.42,.613],attention:[.621,.824]}[id];
    const {data,info}=await sharp(await photo(id)).removeAlpha().raw().toBuffer({resolveWithObject:true});
    const samples=[];
    // Sample every row near the narrow tip of the folded cat sheet.
    for(let y=Math.ceil(box.y);y<box.y+.73*box.height;) {
      const step=id==='attention' && y>box.y+.435*box.height ? 1 : 5;
      for(let x=Math.ceil(box.x+left*box.width);x<box.x+right*box.width;x+=step) {
        const i=3*(y*info.width+x);
        if(data[i]>95 && data[i]>1.8*data[i+1] && data[i+2]<60) samples.push([x,y]);
      }
      y+=step;
    }
    assert.ok(samples.length>300, id+' bookmark is visible');
    const misses=await page.evaluate(({samples,id})=>samples.filter(([x,y])=>
      document.elementFromPoint(x,y)?.dataset.plate!==id),{samples,id});
    console.log(id,'ink inside link',samples.length-misses.length,'of',samples.length);
    if (id==='attention') {
      assert.deepEqual(misses.filter(([,y])=>y>box.y+.435*box.height),[],'The tip of the cat bookmark must remain clickable');
    }
    assert.ok(misses.length<=samples.length*.005,id+' ink outside the link at '+JSON.stringify(misses.slice(0,4)));
  }
  for(const [id,u,v,slug] of [
    ['audiosweep',418,343,'honors-thesis'],['music',731,260,'brain-dj'],['attention',1048,282,'visual-attention'],
  ]) {
    await canvas.waitFor({timeout:22000});
    await page.waitForTimeout(550);
    const box=await canvas.boundingBox();
    const x=box.x+u*box.width/1586, y=box.y+v*box.height/992;
    const atPoint=()=>page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.dataset.plate,[x,y]);
    const before=await atPoint();
    await page.mouse.move(x,y);
    await page.waitForTimeout(690);
    await page.waitForFunction(expected =>
      document.querySelector('.opening').dataset.subject===expected &&
      performance.now()-window.lastPaperDraw>180, id, {timeout:6500});
    const chosen=await page.locator('.opening').getAttribute('data-subject');
    const after=await atPoint();
    await checkInk(id,box);
    console.log({id,before,chosen,after});
    if(before!==id || after!==id || chosen!==id) {
      errors.push(id+' pointer');
      await page.goto(root+'/');
      continue;
    }
    await page.mouse.click(x,y);
    await page.waitForURL('**/archive/'+slug+'/');
    await checkTurn(page);
    if (id==='audiosweep') {
      assert.equal(await page.locator('h1').innerText(),'Audiosweep');
      assert.equal(await page.locator('.stamp').first().innerText(),'Honors thesis');
    }
    await page.goBack();
    await page.waitForSelector('[data-subject='+id+']');
    assert.equal(await opening.getAttribute('data-turning'),null);
    await page.locator('html[data-refolding]').waitFor({state:'detached'});
    await page.mouse.move(38,88);
  }
  await canvas.waitFor({timeout:22000});
  for (const [x,y,id] of [
    [657,370,'music'],[896,386,'attention'],[658,365,'music'],
    [468,367,'audiosweep'],[683,361,'music'],[938,386,'attention'],
  ]) {
    await page.mouse.move(x,y,{steps:5});
    await page.waitForTimeout(920);
    const selected = await page.locator('.opening').getAttribute('data-subject');
    const over = await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.dataset.plate,[x,y]);
    if (selected!==id || over!==id) errors.push({x,y,id,selected,over});
  }
  await page.mouse.move(657,370);
  await page.waitForTimeout(740);
  assert.equal(await subject(),'music');
  await page.mouse.move(1037,669);
  await page.waitForTimeout(720);
  assert.equal(await subject(),'attention','A deliberate selection survives a preview');
  assert.equal(new URL(page.url()).searchParams.get('subject'),'attention');
  assert.deepEqual(errors,[]);
}finally {await browser.close();server?.close();}
