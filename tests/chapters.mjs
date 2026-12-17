// Exercise real point coordinates. Clicking a locator by name could hide a
// discrepancy between the picture and the corresponding paper link.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const server=process.env.TEST_URL ? null : await serve();
const root=server?.base||process.env.TEST_URL;
const out='.impeccable/review/';
const tag=process.argv[2]||'point';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,350));});
  const errors=[];
  await page.goto(root+'/');
  const canvas=page.locator('[data-renderer=three] canvas');
  const photo=label=>page.screenshot({path:out+tag+'-'+label+'.png'});
  for(const [id,u,v,slug] of [
    ['speech',418,343,'independent-study'],['music',731,260,'brain-dj'],['attention',1048,282,'visual-attention'],
  ]) {
    await canvas.waitFor({timeout:22000});
    await page.waitForTimeout(550);
    const box=await canvas.boundingBox();
    const x=box.x+u*box.width/1586, y=box.y+v*box.height/992;
    const atPoint=()=>page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.dataset.plate,[x,y]);
    const before=await atPoint();
    await page.mouse.move(x,y);
    await page.waitForTimeout(1120);
    const chosen=await page.locator('.opening').getAttribute('data-subject');
    const after=await atPoint();
    await photo(id);
    console.log({id,before,chosen,after});
    if(before!==id || after!==id || chosen!==id) {
      errors.push(id+' pointer');
      await page.goto(root+'/');
      continue;
    }
    await page.mouse.click(x,y);
    await page.waitForURL('**/archive/'+slug+'/');
    await page.waitForTimeout(550);
    await page.goBack();
    await page.waitForSelector('[data-subject='+id+']');
    await page.mouse.move(38,88);
  }
  assert.deepEqual(errors,[]);
}finally {await browser.close();server?.close();}
