import assert from 'node:assert/strict';
import sharp from 'sharp';

// Inspect what the GPU renders and when the live page appears. The
// document arriving at the right URL alone doesn't prove it unfolded.
export async function watchTurn(page) {
  await page.addInitScript(() => {
    const report = window.paperReport = { stages: [], draws: 0, moving: 0, whitening: 0, errors: [] };
    const root = () => document.documentElement;
    const proto = WebGL2RenderingContext.prototype;
    const draw = proto.drawElements;
    const lookups = new WeakMap();
    proto.drawElements = function (...args) {
      if (!this.canvas?.classList?.contains('unfolding')) return draw.apply(this, args);
      const program = this.getParameter(this.CURRENT_PROGRAM);
      if (!lookups.has(program)) {
        const values = ['uUnroll','uWhite','uCut','uTarget','uViewport','uFilmGrid','uPoses'];
        lookups.set(program,Object.fromEntries(values.map(k => [k,this.getUniformLocation(program,k)])));
      }
      const loc = lookups.get(program);
      const read = name => this.getUniform(program,loc[name]);
      const p = read('uUnroll'), white = read('uWhite');
      const pixels = this.drawingBufferWidth * this.drawingBufferHeight;
      if (report.draws === 0) {
        report.cut = read('uCut');
        report.target = [...read('uTarget')];
        report.grid = [...read('uFilmGrid')];
        report.viewport = [...read('uViewport')];
        report.first = p;
        report.count = args[1];
        report.firstPixels = pixels;
        report.minPixels = pixels;
        report.poses = !!loc.uPoses;
      }
      report.minPixels = Math.min(report.minPixels, pixels);
      if (p===1 && pixels!==report.firstPixels) report.errors.push('Low resolution print');
      if (p>0 && p<1) report.moving++;
      if (white>0 && white<1) report.whitening++;
      if (p<report.last || white<report.white) report.errors.push('Reversed motion');
      if (white>0 && p!==1) report.errors.push('Paper changed color before it opened');
      if (['main','.masthead'].some(name => getComputedStyle(document.querySelector(name)).opacity!=='0')) {
        report.errors.push('Early article');
      }
      report.draws++; report.last=p; report.white=white;
      const result = draw.apply(this,args);
      if (p !== 1 || (white !== 0 && white !== 1)) return result;
      // Read the actual orange and white endpoints before compositing.
      // This catches a clipped foot or a strip that only fills the middle.
      const key = white ? 'page' : 'orange';
      if (report[key]) return result;
      const w = this.drawingBufferWidth, h = this.drawingBufferHeight;
      const bytes = new Uint8Array(w*h*4);
      this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,bytes);
      const corners = [2*w+2,3*w-3,(h-3)*w+2,(h-2)*w-3].map(i => [...bytes.slice(4*i,4*i+3)]);
      const [x,y,width,height] = report.target;
      const [vw,vh] = report.viewport;
      const count = report.grid[1];
      const cells = [];
      for(let i=0;i<count;i++) {
        let ink=0, light=0, total=0;
        const left = Math.ceil((x+(i+.02)*width/count)*w/vw);
        const right = Math.floor((x+(i+.98)*width/count)*w/vw);
        const top = Math.ceil((y+height*.03)*h/vh);
        const bottom = Math.floor((y+height*.97)*h/vh);
        for (let row=top;row<bottom;row++) for (let col=left;col<right;col++) {
          const k=4*((h-1-row)*w+col);
          if (bytes[k]<65 && bytes[k+1]<65 && bytes[k+2]<65) ink++;
          if (bytes[k]>110 && bytes[k+1]>110 && bytes[k+2]>110) light++;
          total++;
        }
        cells.push({ ink: ink/total, light: light/total });
      }
      // Save a sparse sample of the flattened print in CSS pixel order.
      // The later screenshot contains the DOM film, with WebGL removed.
      if (white && report.cut===86) {
        const print = [];
        for(let row=Math.ceil(y)+3;row<y+height-3;row+=3) {
          for(let col=Math.ceil(x)+3;col<x+width-3;col+=3) {
            const u=Math.floor((col+.5)*w/vw), v=h-1-Math.floor((row+.5)*h/vh);
            print.push(bytes[4*(v*w+u)+1]);
          }
        }
        window.flatPrint = print;
      }
      report[key] = { corners, cells };
      return result;
    };
    window.addEventListener('pagereveal', e => {
      report.native = !!e.viewTransition;
      e.viewTransition?.ready.catch(error=>{report.skipped=error.message;});
    });
    for (const type of ['wheel','touchstart','keydown','pointerdown','pagehide','resize','scroll','webglcontextlost']) {
      window.addEventListener(type,()=>{
        if (root()?.dataset.unfolding) report.input=[type,scrollY,innerWidth,innerHeight];
      },{capture:true,passive:true});
    }
    new MutationObserver(() => {
      const stage=root().dataset.unfolding;
      report.stages.push(stage || 'done');
      (report.times??=[]).push(Math.round(performance.now()));
      if (stage==='read' && (report.last!==1 || report.white!==1)) report.errors.push('Premature reveal');
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-unfolding']});
  });
}

export async function checkTurn(page, motion = true) {
  if (motion) {
    try {
      await page.waitForFunction(() => window.paperReport?.stages.includes('done'), null, {timeout:10000});
    } catch (cause) {
      const state=await page.evaluate(()=>({
        route:location.pathname, at:Math.round(performance.now()), report:window.paperReport,
        status:document.documentElement.dataset.unfolding,
      }));
      throw new Error('Unfinished paper transition '+JSON.stringify(state), {cause});
    }
  }
  const { report, rect, alive, opacity } = await page.evaluate(() => ({
    report:window.paperReport, rect:document.querySelector('.bookmark-ink').getBoundingClientRect().toJSON(),
    alive: !!document.querySelector('.unfolding'), opacity:getComputedStyle(document.querySelector('main')).opacity,
  }));
  assert.equal(alive,false,'Temporary renderer released');
  assert.equal(opacity,'1','Live page fully visible');
  if (!motion) {
    assert.equal(report.draws,0,'Reduced motion skips the renderer');
    assert.deepEqual(report.stages,[]);
    return;
  }
  assert.deepEqual(report.stages,['prepare','paper','white','read','done'], page.url()+' '+JSON.stringify(report));
  assert.deepEqual(report.errors,[]);
  assert.ok(report.native && report.poses && report.count > 60000, 'Native navigation continued on a 3D mesh');
  assert.ok(report.first===0 && report.last===1 && report.white===1, JSON.stringify(report));
  assert.ok(report.moving>1 && report.whitening>0,JSON.stringify(report));
  const target=[rect.left,rect.top,rect.width,rect.height];
  for (const [i,expected] of target.entries()) {
    assert.ok(Math.abs(report.target[i]-expected)<1.25,'Landing '+JSON.stringify({target,reported:report.target}));
  }
  for(const key of ['orange','page']) {
    const status = report[key];
    assert.ok(status, 'Missing '+key+' render');
    for(const [r,g,b] of status.corners) {
      assert.ok(key==='orange' ? r>218 && g<120 && b<45 : Math.min(r,g,b)>216,
        key+' cropped paper '+JSON.stringify(status.corners));
    }
    for(const cell of status.cells) {
      assert.ok(cell.ink>.055, key+' ink absent '+JSON.stringify(status.cells));
      if (report.cut===86) assert.ok(cell.ink>.62 && cell.light>.015,
        key+' missing cat pose '+JSON.stringify(status.cells));
    }
  }
  if (page.url().includes('/visual-attention/')) {
    const {width, height}=page.viewportSize();
    assert.deepEqual(report.grid,width<=760 ? [2,3] : width<=height ? [2,4] : [0,8]);
    assert.ok(rect.width>.8*report.viewport[0],'Full upper strip');
    assert.equal(report.cut,86);
    // Even a correctly sized strip could land on the wrong pose. Compare
    // all the frames, excluding the orange playhead that appears on read.
    const samples=await page.evaluate(()=>window.flatPrint);
    const line=await page.locator('.playhead').boundingBox();
    const live=await sharp(await page.screenshot({scale:'css'})).extractChannel('green').raw().toBuffer();
    const delta=Array.from({length:report.grid[1]},()=>({sum:0,n:0}));
    let i=0;
    for(let row=Math.ceil(rect.top)+3;row<rect.bottom-3;row+=3) {
      for(let col=Math.ceil(rect.left)+3;col<rect.right-3;col+=3) {
        const ink=samples[i++];
        if (col>=line.x-2 && col<=line.x+line.width+2) continue;
        const cell=delta[Math.floor((col-rect.left)/rect.width*delta.length)];
        cell.sum+=Math.abs(ink-live[row*width+col]);
        cell.n++;
      }
    }
    assert.equal(i,samples.length);
    const errors=delta.map(({sum,n})=>+(sum/n).toFixed(2));
    console.log('Upper film mean difference per pose',width,errors);
    assert.ok(errors.every(error=>error<7),'Print shifted from the live film '+JSON.stringify(errors));
  } else assert.equal(report.cut, page.url().includes('/brain-dj/')?57:27);
}
