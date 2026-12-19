// Sample the same framebuffer just before and just after each riffle draw.
// A second visit cannot match the bookmark's changing shape frame for frame.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';
import assert from 'node:assert/strict';

const server=process.env.TEST_URL ? null : await serve();
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.addInitScript(()=>{
    const proto=WebGL2RenderingContext.prototype;
    const draw=proto.drawElements;
    const local=new WeakMap();
    const w=342,h=664;
    const before=new Uint8Array(w*h*4),after=new Uint8Array(w*h*4);
    window.ink={draws:0, peak:0, leaked:0, changed:0, samples:0};
    proto.drawElements=function(...args){
      const program=this.getParameter(this.CURRENT_PROGRAM);
      if (!local.has(program)) local.set(program,!!this.getUniformLocation(program,'uHand'));
      if (!local.get(program)) return draw.apply(this,args);
      const read=out=>this.readPixels(145,0,w,h,this.RGBA,this.UNSIGNED_BYTE,out);
      read(before);
      const result=draw.apply(this,args);
      read(after);
      const report=window.ink;
      report.draws++;
      for(let i=0;i<before.length;i+=4){
        const diff=after[i+2]-before[i+2];
        if(Math.abs(diff)>12) report.changed++;
        if(before[i]<90 || before[i]<1.85*before[i+1] || before[i+2]>54) continue;
        report.samples++;
        report.peak=Math.max(report.peak,diff);
        if(diff>25) report.leaked++;
      }
      return result;
    };
  });
  await page.goto((server?.base||process.env.TEST_URL)+'/');
  await page.locator('[data-renderer=three] canvas').waitFor({timeout:25000});
  await page.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
  for(const [x,y] of [[451,290],[561,330],[514,201],[488,468],[429,298],[601,247],[509,528]]) {
    await page.mouse.move(511,301);
    await page.waitForTimeout(825);
    await page.mouse.move(x,y);
    await page.waitForTimeout(825);
  }
  const result=await page.evaluate(()=>window.ink);
  console.log('Audiosweep ink protection',result);
  assert.ok(result.draws>10 && result.samples>100000 && result.changed>10000,'Expected active paper around the bookmark');
  assert.equal(result.leaked,0,'White paper spilled onto the Audiosweep bookmark');
} finally { await browser.close(); server?.close(); }
