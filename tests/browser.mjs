import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch } from './chrome.mjs';
import sharp from 'sharp';
import { serve } from './serve.mjs';
import { watchTurn, checkTurn } from './page-turn.mjs';

const { base, close } = await serve();
const chrome = await launch('--enable-unsafe-swiftshader');
const phone = { viewport:{width:390,height:844}, hasTouch:true, isMobile:true };
const motion = { reducedMotion:'no-preference' };
const desktop = { viewport:{width:1440,height:900}, reducedMotion:'reduce' };
const errors = [];
const heavy = /(three-(?:core|renderer)\.|scene\.|unfold\.|spread\.|leaves\.|motion\.|relief(?:-small)?\.bin|edges\.bin|folds\.bin|paper\.webp|light\.webp|fibre\.webp)/;
after(async () => { await chrome.close(); close(); assert.deepEqual(errors, []); });

async function tab(t, path = '/', options = {}, browser = chrome, before) {
  const context = await browser.newContext({ ...desktop, ...options });
  t.after(async () => { await context.close(); });
  const page = await context.newPage();
  page.setDefaultTimeout(6500);
  page.setDefaultNavigationTimeout(30000);
  page.on('pageerror', e => errors.push(t.name+' / '+e.message));
  page.on('console', m => { if (m.type()==='error') errors.push(t.name+' / '+m.text().slice(0,210)); });
  page.on('request', req => {
    if (/^https?:/.test(req.url()) && !req.url().startsWith(base+'/')) errors.push(t.name+' / '+req.url());
  });
  if (before) await before(page);
  await page.goto(base + path);
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const visible = async (p, selector) => {
  await p.locator(selector).first().waitFor({state:'visible'});
};
const attr = (p, selector, name) => p.locator(selector).getAttribute(name);
const js3d = p => p.evaluate(() => performance.getEntriesByType('resource').map(e => e.name))
  .then(urls => urls.filter(s => heavy.test(s)));
const selected = (p, id) => visible(p, '[data-id='+id+'] .subject-name[aria-current]');
async function watchGL(page) {
  // Observe calls crossing the GL boundary without touching the site or shader.
  await page.addInitScript(() => {
    window.renderCount = 0;
    const original = WebGL2RenderingContext.prototype.drawElements;
    WebGL2RenderingContext.prototype.drawElements = function (...args) {
      const result = original.apply(this, args);
      window.renderCount++;
      return result;
    };
  });
}
const draws = p => p.evaluate(() => window.renderCount);
async function rest(p) {
  for (let tries=0;tries<24;tries++) {
    const start = await draws(p);
    await p.waitForTimeout(380);
    if (start > 0 && await draws(p)===start) return;
  }
  assert.fail('the sculpture kept drawing when idle');
}

test('keyboard, saved subject, chapter link and browser history', async t => {
  const p = await tab(t);
  await p.keyboard.press('Tab');
  assert.equal(await p.locator(':focus').innerText(),'Skip to content');
  await p.keyboard.press('Enter');
  assert.equal(await attr(p,':focus','id'),'main');
  await p.locator('[data-id=audiosweep] .subject-name').press('ArrowRight');
  await selected(p,'music');
  assert.equal(new URL(p.url()).searchParams.get('subject'),'music');
  await p.keyboard.press('ArrowRight');
  await selected(p,'attention');
  await p.keyboard.press('Enter');
  await p.waitForURL('**/archive/visual-attention/');
  await p.goBack();
  await selected(p,'attention');
  assert.equal((await js3d(p)).length,0);
  await p.locator('[data-id=attention] .subject-name').press('ArrowRight');
  await selected(p,'audiosweep');
  assert.equal(new URL(p.url()).searchParams.has('subject'),false);
  await p.locator('[data-id=audiosweep] .subject-link').click();
  await p.waitForURL('**/archive/honors-thesis/');
});

// Capture the real browser compositor, including the frame that is visible
// before the geometry request completes. Freeze only the browser clock.
async function pauseEntry(page) {
  const start = Date.now();
  await page.clock.install({ time:new Date(start) });
  await page.clock.pauseAt(new Date(start+1500));
  await page.addInitScript(()=>addEventListener('pagereveal',event=>{
    window.shown=true;
    // The page waits 1.8 real seconds for the paper. Hold that wait as well.
    event.viewTransition?.ready.then(()=>document.getAnimations()
      .find(a=>a.animationName==='wait-binding')?.pause(),()=>{});
  }));
}
// Chrome skips the page transition on leaving a page it has not shown yet.
async function leave(page, link) {
  await page.waitForFunction(()=>window.shown);
  await page.locator(link).evaluate(a=>a.click());
}
async function firstDraw(page) {
  for (let i=0;i<360 && !await page.locator('[data-renderer=three] canvas').count();i++) {
    await page.clock.runFor(8);
    // CPU compilation can take several real seconds under SwiftShader.
    // Keep the virtual preflight under budget while awaiting its first draw.
    await page.waitForTimeout(100);
  }
  assert.equal(await attr(page,'.opening','data-renderer'),'three');
}
// Compare colour at a similar lightness. Exposure changes as the sheets
// turn, but the orange ink and the warm paper should keep their hue.
async function stock(png) {
  const pixels=await sharp(png).removeAlpha().raw().toBuffer();
  // Closed bookmarks are a few pixels wide. The median ignores the edge
  // pixels that blend with the white paper.
  const orange=[];
  let warmth=0, paper=0;
  for(let i=0;i<pixels.length;i+=3) {
    const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    if (r>145 && r>1.65*g) orange.push(g/r);
    else if(r>180 && r<=225) { warmth+=r-b; paper++; }
  }
  assert.ok(orange.length>150 && paper>500,'Missing orange bookmark or loose paper');
  return {orange:orange.sort((a,b)=>a-b)[orange.length>>1],warmth:warmth/paper};
}
// Compare tonal ranges in the same camera crop. The real cuts have
// different outlines from the original study, so avoid aligning pixels.
async function comparePaper(t, label, screen, clip, box) {
  const file='assets/plates/brain'+(label==='phone'?'-small':'')+'.webp';
  const {width,height}=await sharp(file).metadata();
  const left=Math.max(0,Math.round((clip.x-box.x)*width/box.width));
  const top=Math.max(0,Math.round((clip.y-box.y)*height/box.height));
  const crop=(path)=>sharp(path).extract({
    left,top,width:Math.min(width-left,Math.round(clip.width*width/box.width)),
    height:Math.min(height-top,Math.round(clip.height*height/box.height)),
  }).resize(clip.width,clip.height,{fit:'fill'}).png().toBuffer();
  const reference=await crop(file);
  const sample=async png=>{
    const pixels=await sharp(png).removeAlpha().raw().toBuffer();
    const bins=new Uint32Array(256);
    let n=0, mid=0, warmth=0, clipped=0;
    for(let i=0;i<pixels.length;i+=3) {
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(r<15 || r-b>48) continue; // Black backdrop and orange ink
      bins[g]++; n++;
      if(g>245) clipped++;
      if(g>=110 && g<=190) {mid++; warmth+=r-b;}
    }
    assert.ok(mid>10000,'Missing midtones on the paper');
    function quantile(f) {
      let covered=0;
      return bins.findIndex(count=>(covered+=count)>=n*f);
    }
    return {shadow:quantile(.10),middle:quantile(.50),highlight:quantile(.95),
      warmth:Number((warmth/mid).toFixed(2)),clipped:Number((clipped/n).toFixed(5))};
  };
  const old=await sample(reference), now=await sample(screen);
  t.diagnostic(label+' stock reference '+JSON.stringify(old)+' rendered '+JSON.stringify(now));
  assert.ok(Math.abs(now.shadow-old.shadow)<16,'Shadow detail changed');
  assert.ok(Math.abs(now.middle-old.middle)<18,'Paper midtones changed');
  assert.ok(Math.abs(now.highlight-old.highlight)<12,'Paper highlight strength changed');
  assert.ok(Math.abs(now.warmth-old.warmth)<5,'Paper became too cool or warm');
  assert.ok(now.clipped<.005,'Highlights lost the paper texture');
  if (label==='desktop') {
    // A stack of straight cuts can match the histogram. Look between the
    // individual sheets and the whole silhouette for the branching grooves.
    // Use plate coordinates so the crop excludes the background and ink.
    const scale=box.width/1586;
    const band=async (png)=>{
      const blur=sigma=>sharp(png).removeAlpha().extractChannel('green')
        .blur(sigma*scale).raw().toBuffer();
      const [near,far]=await Promise.all([blur(9),blur(40)]);
      return i=>near[i]-far[i];
    };
    // The tonal reference above is the original photograph. The supplied
    // two-hemisphere sculpture has a different arrangement of sulci.
    // Keep a copy of its render outside the web assets. Take it again only
    // when the lighting changes and relief.bin does not.
    const closed=await crop('assets/plates/whole-brain.webp');
    const [picture,model]=await Promise.all([band(closed),band(screen)]);
    let aa=0,ab=0,bb=0;
    for(let y=150;y<570;y+=3) for(let x=520;x<1140;x+=3) {
      const col=Math.round(box.x+x*scale-clip.x), row=Math.round(box.y+y*scale-clip.y);
      assert.ok(col>=0 && row>=0 && col<clip.width && row<clip.height,'Crop missed the central bank');
      const i=row*clip.width+col;
      const a=picture(i), b=model(i);
      aa+=a*a;
      ab+=a*b;
      bb+=b*b;
    }
    const similarity=ab/Math.sqrt(aa*bb);
    t.diagnostic('Central groove similarity '+similarity.toFixed(3));
    assert.ok(similarity>.88,'The folds moved away from the two-hemisphere model');
  }
}
const gray = png => sharp(png).greyscale().resize(180).raw().toBuffer();
function difference(a,b) {
  assert.equal(a.length,b.length);
  let total=0;
  for (let i=0;i<a.length;i++) total+=Math.abs(a[i]-b[i]);
  return total/a.length;
}
for (const [label,config,clip] of [
  ['desktop',motion,{x:307,y:234,width:899,height:621}],
  ['phone',{...phone,...motion},{x:0,y:211,width:390,height:396}],
]) {
  test('individual sheets join the original homepage on '+label,async t=>{
    const p=await tab(t,'/',config,chrome,async page=>{
      await pauseEntry(page);
      await watchGL(page);
    });
    const phase=()=>attr(p,'html','data-assembly');
    const frame=()=>p.screenshot({timeout:30000});
    // The name and the links share the frame with the paper.
    const brain=()=>p.screenshot({clip,timeout:30000,style:'.display-name,.introduction,.subjects{visibility:hidden}'});
    assert.equal(await phase(),'waiting');
    // CSS runs on the compositor, outside Playwright's JS clock.
    const noteAt=ms=>p.locator('.entry-note').evaluate((el,time)=>{
      const [a]=el.getAnimations();
      a.pause();
      a.currentTime=time;
      const box=el.getBoundingClientRect();
      return box.left+box.width/2;
    },ms);
    await noteAt(0);
    const empty=await gray(await frame());
    assert.equal(Math.max(...empty),0,'The first frame should be bare black');
    const middle=p.viewportSize().width/2;
    assert.ok(await noteAt(340)<middle,'The note should enter from the left');
    const early=await gray(await frame());
    assert.ok(early.some(x=>x>20),'First motion waited for WebGL');
    assert.ok(Math.abs(await noteAt(2200)-middle)<2);
    const waiting=await gray(await frame());
    assert.ok(difference(early,waiting)>.03,'A static poster replaced the entering sheet');
    const quote=p.locator('.note-air > .note-sheet .handwritten-quote');
    assert.equal(await quote.getAttribute('aria-label'),'Good things come to those who wait');
    const writtenAt=ms=>quote.locator('path').evaluateAll((paths,time)=>paths.map(path=>{
      const [a]=path.getAnimations();
      a.pause();
      a.currentTime=time;
      return parseFloat(getComputedStyle(path).strokeDashoffset);
    }),ms);
    assert.ok((await writtenAt(1500)).every(x=>x>=1),'Ink on the incoming sheet');
    const [loop,...rest]=await writtenAt(1660);
    assert.ok(loop>0 && loop<1 && rest.every(x=>x>=1),'The pen should still be tracing the G');
    const [done,bar,next]=await writtenAt(1790);
    assert.ok(Math.abs(done)<.0001 && bar>0 && bar<1 && next>=1,'The crossbar should follow the loop');
    assert.ok((await writtenAt(5400)).every(x=>Math.abs(x)<.0001),'Missing strokes on the finished note');
    const lift=await p.locator('.note-updraft').evaluate(el=>{
      const drift=el.getAnimations().find(a=>a.effect.getTiming().iterations===Infinity);
      const position=time=>{
        drift.pause();
        drift.currentTime=time;
        return new DOMMatrix(getComputedStyle(el).transform).m42/el.offsetHeight;
      };
      const heights=[position(3300),position(4400)];
      drift.play();
      return heights;
    });
    assert.ok(lift[0]<-.1 && lift[1]>.1,'The sheet did not rise and fall with the updraft');
    await p.locator('.entry-note').evaluate(el=>{
      el.getAnimations()[0].finish();
      for (const stroke of el.querySelectorAll('.hw-piece')) stroke.getAnimations()[0].finish();
    });
    await firstDraw(p);
    assert.equal(await phase(),'flying');
    const start=await gray(await frame());
    assert.equal(await p.locator('.entry-note').isVisible(),false);
    assert.ok(start.subarray(0,180).some(x=>x>20),'No orange tip at handoff');
    assert.equal(await p.locator('.introduction').evaluate(el=>getComputedStyle(el).opacity),'0');
    // Allow the GPU to finish its submitted frame before the next sample.
    await p.clock.runFor(48);
    const tip=await gray(await frame());
    await p.clock.runFor(48);
    const edges=await gray(await frame());
    assert.ok(tip.some(x=>x>30),'No motion at the start of the shot');
    assert.ok(difference(tip,edges)>.02,'The first sheet paused');
    assert.ok(edges.subarray(0,180).some(x=>x>30),'The leading tip missed the top edge');
    await p.clock.runFor(556);
    await frame();
    await p.clock.runFor(34);
    const first=await frame();
    await p.clock.runFor(504);
    await frame();
    await p.clock.runFor(34);
    const airborne=await frame();
    const folding=await gray(airborne);
    assert.ok(difference(start,folding)>12,'Paper stayed still');
    await p.clock.runFor(2370);
    assert.equal(await phase(),null);
    assert.equal(await p.locator('.masthead').evaluate(el=>getComputedStyle(el).opacity),'1');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    const final=await brain();
    assert.equal(await p.locator('.sculpture img').count(),0,'A still was mounted over WebGL');
    const posters = await p.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>/\/art\/(audiosweep(-small)?|attention|music|paper|brain(-small)?)\.webp/.test(r.name))
      .map(r=>r.name));
    assert.deepEqual(posters,[],'The live sculpture downloaded a full-brain image');
    assert.ok(difference(folding,await gray(await frame()))>10,'No transition to bound paper');
    // A bookmarked URL creates the original steady-state renderer directly.
    await p.goto(base+'/?subject=audiosweep');
    assert.equal(await phase(),null);
    await firstDraw(p);
    const direct=await brain();
    await comparePaper(t,label,direct,clip,await p.locator('.sculpture').boundingBox());
    const bound=await stock(direct);
    for (const sample of [first,airborne]) {
      const loose=await stock(sample);
      assert.ok(Math.abs(loose.orange-bound.orange)<.025,'The orange ink changed in flight');
      assert.ok(Math.abs(loose.warmth-bound.warmth)<4,'The loose paper changed colour');
    }
    const delta=difference(await gray(final),await gray(direct));
    t.diagnostic(label+' mean luma change from settled brain '+delta.toFixed(3));
    assert.ok(delta<.08,'Entrance changed the finished sculpture');
  });
}

test('the first visit yields immediately to a key, a press and the reduced motion preference',async t=>{
  const p=await tab(t,'/',motion,chrome,pauseEntry);
  const phase=()=>attr(p,'html','data-assembly');
  await firstDraw(p);
  await p.clock.runFor(800);
  assert.equal(await phase(),'flying');
  await p.keyboard.press('Tab');
  assert.equal(await phase(),null);
  assert.equal(await p.locator(':focus').innerText(),'Skip to content');
  assert.equal(await p.locator('.introduction').evaluate(el=>getComputedStyle(el).opacity),'1');
  await p.reload();
  assert.equal(await phase(),'waiting');
  const archive=await p.locator('.masthead .primary a').first().boundingBox();
  await p.mouse.click(archive.x+5,archive.y+15);
  assert.equal(new URL(p.url()).hash,'','An invisible link captured the skip gesture');
  assert.equal(await phase(),null);
  await firstDraw(p);
  assert.equal(await phase(),null,'Delayed WebGL restarted the interrupted entrance');
  await p.reload();
  await firstDraw(p);
  assert.equal(await phase(),'flying');
  // Chrome dispatches a real media query change outside the virtual JS clock.
  // Keep animation time frozen until the browser has applied the preference.
  await p.emulateMedia({reducedMotion:'reduce'});
  await visible(p,'[data-renderer=still] picture');
  assert.equal(await phase(),null);
  assert.equal(await attr(p,'.opening','data-renderer'),'still');
  assert.ok(await p.locator('.sculpture picture').isVisible());
});

test('an active flight survives rotation and yields to touch, scroll or a lost context',async t=>{
  const p=await tab(t,'/',{...phone,...motion},chrome,pauseEntry);
  const phase=()=>attr(p,'html','data-assembly');
  await firstDraw(p);
  await p.clock.runFor(620);
  await p.setViewportSize({width:844,height:390});
  await p.clock.runFor(48);
  const rotated=await gray(await p.screenshot({timeout:30000}));
  assert.equal(await phase(),'flying');
  assert.ok(rotated.filter(x=>x>120).length>300,'Resizing cleared the flight');
  const box=await p.locator('[data-renderer=three] canvas').boundingBox();
  assert.equal(Math.round(box.width),844);
  await p.touchscreen.tap(373,208);
  assert.equal(await phase(),null);
  assert.equal(await p.locator('.introduction').evaluate(el=>getComputedStyle(el).opacity),'1');
  await p.reload();
  await firstDraw(p);
  await p.clock.runFor(460);
  await p.evaluate(()=>window.scrollTo(0,240));
  await p.locator('html:not([data-assembly])').waitFor({state:'attached'});
  assert.equal(await p.evaluate(()=>scrollY),240,'The intro captured native scrolling');
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.reload();
  await firstDraw(p);
  assert.equal(await phase(),'flying');
  await p.locator('.sculpture canvas').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await visible(p,'[data-renderer=still] picture');
  assert.equal(await phase(),null);
  await selected(p,'audiosweep');
});

test('the hero has one heading, a full-width name and paper that covers none of the type',async t=>{
  const p=await tab(t);
  assert.deepEqual(await p.locator('h1').allTextContents(),['Abraham Padua']);
  assert.equal(await p.locator('h1 a').count(),0,'A hidden heading must not hold a keyboard stop');
  assert.equal(await attr(p,'.display-name','aria-hidden'),'true');
  assert.equal(await p.getByText('I really love the brain').count(),0);
  assert.equal(await p.locator('.opening').getByText('UC San Diego').count(),0);
  assert.ok(await p.evaluate(()=>document.fonts.check('700 20px "Instrument Sans Variable"')));
  for (const [width,height] of [[320,256],[320,568],[360,640],[375,630],[390,844],[540,810],[667,375],[740,740],
    [768,1024],[820,700],[812,375],[844,390],[1024,500],[1280,1024],[1366,640],[1440,900],[1920,820],[1920,1080],[2560,1080]]) {
    await p.setViewportSize({width,height});
    for (const id of ['music','attention','audiosweep']) {
      await p.locator('[data-id='+id+'] .subject-name').click();
      await selected(p,id);
      const seen=await p.evaluate(async()=>{
        const img=document.querySelector('.sculpture img');
        await img.decode();
        const {naturalWidth:w,naturalHeight:h}=img;
        const context=Object.assign(document.createElement('canvas'),{width:w,height:h}).getContext('2d');
        context.drawImage(img,0,0);
        const {data}=context.getImageData(0,0,w,h);
        const box=img.getBoundingClientRect();
        // Anything lighter than the black ground of the still is paper.
        const paper=(left,top,right,bottom)=>{
          const column=x=>Math.max(0,Math.min(w,Math.round((x-box.left)*w/box.width)));
          const row=y=>Math.max(0,Math.min(h,Math.round((y-box.top)*h/box.height)));
          let n=0;
          for (let y=row(top);y<row(bottom);y++) for (let x=column(left);x<column(right);x++) n+=data[4*(y*w+x)]>40;
          return n;
        };
        const type=[...document.querySelectorAll('.introduction,.subject-name,.subject-link:not([hidden])')];
        const name=[...document.querySelectorAll('.display-name svg')].map(el=>el.getBoundingClientRect());
        const last=Math.max(...type.map(el=>el.getBoundingClientRect().bottom))+scrollY;
        return {
          covered:type.filter(el=>{
            const {left,top,right,bottom}=el.getBoundingClientRect();
            return paper(left,top,right,bottom);
          }).map(el=>el.textContent),
          crossed:name.some(({left,top,right,bottom})=>paper(left,top,right,bottom)),
          wide:(name.at(-1).right-name[0].left)/innerWidth, tall:name[0].height/innerWidth,
          brain:paper(box.left,box.top,box.right,box.bottom)/(w*h),
          overflow:document.documentElement.scrollWidth-innerWidth,
          last, hero:document.querySelector('.opening').getBoundingClientRect().bottom+scrollY,
        };
      });
      const where=width+' x '+height+' '+id+' ';
      t.diagnostic(where+JSON.stringify(seen));
      assert.ok(seen.brain>.3,where+'the still was not sampled');
      assert.deepEqual(seen.covered,[],where+'paper covers the type');
      assert.equal(seen.crossed,false,where+'paper crosses the white letters');
      assert.equal(seen.overflow,0,where+'scrolls sideways');
      assert.ok(seen.last<=seen.hero && (height<570 || seen.last<=height),where+'cuts off the links');
    }
  }
});

// Opacity and pointer events of the type, once its fade is over.
const shown=(p,selector)=>p.locator(selector).evaluate(async el=>{
  await Promise.all(el.getAnimations().map(a=>a.finished));
  return [getComputedStyle(el).opacity,getComputedStyle(el).pointerEvents].join();
});
test('a slow first draw keeps the note in view and never starts a late flight', async t=>{
  const p=await tab(t,'/',motion,chrome,async page=>{
    await pauseEntry(page);
    await page.addInitScript(()=>{
      const gl=WebGL2RenderingContext.prototype;
      const check=gl.clientWaitSync;
      window.holdFrame=true;
      window.pendingDraws=0;
      gl.clientWaitSync=function(...args) {
        if (window.holdFrame) {
          window.pendingDraws++;
          return this.TIMEOUT_EXPIRED;
        }
        return check.apply(this,args);
      };
    });
  });
  for (let i=0;i<140 && !(await p.evaluate(()=>window.pendingDraws));i++) {
    await p.clock.runFor(10);
    await p.waitForTimeout(90);
  }
  assert.ok(await p.evaluate(()=>window.pendingDraws>0),'No fence before handoff');
  assert.equal(await attr(p,'html','data-assembly'),'waiting');
  await visible(p,'.entry-note:not([data-leaving])');
  assert.equal(await p.locator('.sculpture canvas').isVisible(),false);
  await p.clock.runFor(15000);
  assert.equal(await attr(p,'html','data-assembly'),null);
  await visible(p,'[data-renderer=still] picture');
  assert.equal(await shown(p,'.introduction'),'1,auto');
  await p.evaluate(()=>{window.holdFrame=false;});
  await firstDraw(p);
  assert.equal(await attr(p,'html','data-assembly'),null);
  assert.equal(await p.locator('.sculpture picture').count(),0);
});

test('on a slow connection the note hovers until the first frame and leaves before the name appears',async t=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const p=await tab(t,'/',motion,chrome,async page=>{
    await pauseEntry(page);
    await page.route('**/relief*.bin',async route=>{ await gate; await route.continue(); });
  });
  const phase=()=>attr(p,'html','data-assembly');
  try {
    assert.equal(await shown(p,'.masthead'),'0,none','A quick visit must start on black');
    await p.clock.runFor(6000);
    // The page itself has asked for every module of the sculpture.
    const asked=await p.locator('link[rel=modulepreload][href*="/_astro/"]').evaluateAll(links=>links.map(l=>l.href).join());
    for (const name of ['scene','three-core','three-renderer','motion','load-leaves']) assert.match(asked,new RegExp('/'+name+'\\.'),name);
    assert.equal(await phase(),'waiting');
    for (const selector of ['.masthead','.display-name','.introduction','.subjects']) assert.equal(await shown(p,selector),'0,none',selector);
    await visible(p,'.entry-note:not([data-leaving])');
    const sheet=await p.locator('.note-air').evaluate(el=>{
      const panels=[...el.querySelectorAll('.note-panel')];
      const depths=panels.map(s=>new DOMMatrix(getComputedStyle(s).transform).m43);
      return {aspect:el.offsetWidth/el.offsetHeight, bend:Math.max(...depths)-Math.min(...depths)};
    });
    assert.ok(sheet.aspect>1.4,'The loading sheet is not landscape');
    assert.ok(sheet.bend>2,'The sheet remained rigid');
    assert.equal(await p.locator('.entry-note :is(img,image,svg:not(.handwritten-quote))').count(),0);
    await p.addStyleTag({content:'.entry-note[data-leaving]{animation-play-state:paused !important}'});
    assert.equal(await p.locator('.sculpture picture').count(),0,'The still replaced the loader');
  } finally {release();}
  const leaving=p.locator('.entry-note[data-leaving]');
  for(let i=0;i<250 && !await leaving.count();i++){
    await p.clock.runFor(16);
    await p.waitForTimeout(100);
  }
  assert.equal(await phase(),'waiting');
  const right=await leaving.evaluate(el=>{
    const [a]=el.getAnimations();
    a.currentTime=710;
    const x=el.getBoundingClientRect().left;
    a.finish();
    return x;
  });
  assert.ok(right>p.viewportSize().width*0.8,'The paper did not blow to the right');
  await firstDraw(p);
  assert.equal(await phase(),'flying','A late file cancelled the entrance');
  assert.equal(await shown(p,'.display-name'),'0,none');
  await p.clock.runFor(3600);
  assert.equal(await phase(),null);
  assert.equal(await shown(p,'.masthead'),'1,auto');
  const files=await p.evaluate(()=>performance.getEntriesByType('resource').map(e=>e.name).filter(name=>/relief|leap|light|fibre|three-|scene/.test(name)));
  assert.equal(new Set(files).size,files.length,'A file was fetched twice: '+files.join());
});

test('on a fresh visit the sections below wait for the paper, and for nothing else',async t=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const hold=page=>page.route('**/relief*.bin',async route=>{ await gate; await route.continue().catch(()=>{}); });
  // Without a pause, only the end of the wait lets the sections in.
  const busy=async page=>{ await hold(page); await page.addInitScript(()=>{ window.requestIdleCallback=()=>0; }); };
  const phase=p=>attr(p,'html','data-assembly');
  const options={...phone,...motion};
  const heights=p=>p.evaluate(async ()=>{
    const list=[...document.querySelectorAll('.turn ~ section, .closing')], height=el=>Math.round(el.getBoundingClientRect().height);
    // The first layout of a section asks for its fonts.
    list.forEach(height);
    await document.fonts.ready;
    return list.map(height);
  });
  const laid=async p=>new Set(await p.locator(':is(.turn ~ section, .closing) h2').evaluateAll(list=>list.map(el=>el.closest('section,footer').offsetHeight>0 && el.checkVisibility({contentVisibilityAuto:true}))));
  const [yes,no]=[new Set([true]),new Set([false])];
  try {
    const real=await heights(await tab(t,'/?subject=music',options));
    const p=await tab(t,'/',options,chrome,busy);
    assert.equal(await phase(p),'waiting');
    assert.deepEqual(await laid(p),no);
    await p.emulateMedia({media:'print'});
    assert.deepEqual(await laid(p),yes,'A section was missing on paper');
    await p.emulateMedia({media:'screen'});
    await p.keyboard.press('Shift');
    assert.deepEqual(await laid(p),yes,'A key left a section out');
    assert.deepEqual(await heights(p),real);
    await p.reload();
    assert.equal(await phase(p),'waiting');
    assert.deepEqual(await laid(p),yes,'A reload may return to a place further down');
    // A screen reader may send a click and nothing before it.
    const link=await tab(t,'/',options,chrome,busy);
    await link.locator('.index-list a[href="#toolbox"]').evaluate(el=>el.click());
    await link.waitForFunction(()=>Math.abs(document.querySelector('#toolbox').getBoundingClientRect().top)<2);
    assert.deepEqual(await heights(link),real);
    const idle=await tab(t,'/',options,chrome,hold);
    await idle.waitForFunction(()=>[...document.querySelectorAll(':is(.turn ~ section, .closing) h2')].every(el=>el.checkVisibility({contentVisibilityAuto:true})));
    assert.equal(await phase(idle),'waiting');
    // The archive fonts come only after the wait.
    await idle.keyboard.press('Shift');
    assert.deepEqual(await heights(idle),real);
    const late=await tab(t,'/',options,chrome,busy);
    assert.deepEqual(await laid(late),no);
    release();
    // The archive fonts lay the page out again. They have to be in use before the flight.
    await late.waitForFunction(()=>document.documentElement.dataset.assembly==='waiting' && getComputedStyle(document.documentElement).getPropertyValue('--serif').includes('Newsreader'),null,{timeout:22000});
    await late.locator('html[data-assembly=flying]').waitFor({state:'attached',timeout:22000});
    assert.deepEqual(await laid(late),yes,'The flight has to stop for a section');
  } finally {release();}
});

test('an entrance opened in the background waits for its first visible frame',async t=>{
  const p=await tab(t,'/',motion,chrome,async page=>{
    await pauseEntry(page);
    await page.addInitScript(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));
  });
  await p.clock.runFor(16000);
  assert.equal(await attr(p,'html','data-assembly'),'waiting');
  await p.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await firstDraw(p);
  assert.equal(await attr(p,'html','data-assembly'),'flying');
});

test('a download making progress can take longer than 15 seconds in total',async t=>{
  const outlines=Promise.withResolvers(), light=Promise.withResolvers();
  const p=await tab(t,'/',motion,chrome,async page=>{
    await pauseEntry(page);
    await page.route('**/relief*.bin',async route=>{ await outlines.promise; await route.continue(); });
    await page.route('**/light.webp',async route=>{ await light.promise; await route.continue(); });
  });
  try {
    await p.clock.runFor(12000);
    const request=p.waitForRequest('**/light.webp');
    outlines.resolve();
    await request;
    await p.clock.runFor(4000);
    assert.equal(await attr(p,'html','data-assembly'),'waiting');
    assert.equal(await p.locator('.sculpture picture').count(),0);
    const archive=await p.evaluate(()=>performance.getEntriesByType('resource')
      .filter(e=>/newsreader|stock\.webp/.test(e.name)).map(e=>e.name));
    assert.deepEqual(archive,[],'Archive downloads competed with the entrance');
  } finally {outlines.resolve(); light.resolve();}
  await firstDraw(p);
  assert.equal(await attr(p,'html','data-assembly'),'flying');
});

test('a geometry fetch that never ends yields to the still',async t=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const p=await tab(t,'/',motion,chrome,async page=>{
    await pauseEntry(page);
    await page.route('**/relief*.bin',async route=>{ await gate; await route.continue(); });
  });
  try {
    // Advance a full idle interval after the renderer starts. The
    // outlines stay blocked even as other files reset the timer.
    await p.clock.runFor(1600);
    await p.clock.fastForward(15000);
    assert.equal(await attr(p,'html','data-assembly'),null);
    assert.equal(await shown(p,'.masthead'),'1,auto');
    assert.ok(await p.locator('.sculpture picture').isVisible());
    assert.equal(await shown(p,'.subjects'),'1,auto');
  } finally {release();}
  await firstDraw(p);
  assert.equal(await attr(p,'html','data-assembly'),null,'The fallback must not rewind to loose sheets');
});

test('stationary hover, parallax, release, scroll, idle, motion preference and context loss', async t => {
  const p = await tab(t, '/', motion, chrome, async page=>{
    await watchGL(page);
    await page.clock.install();
  });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
  await rest(p);
  const pre = await draws(p);
  const frame = () => p.screenshot({timeout:20000,clip:{x:408,y:243,width:637,height:414}});
  // Freeze the moving pose during screenshot readback. With software
  // rendering the readback itself can outlast the whole hover animation.
  await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()) + 500));
  const idle = await frame();
  await p.mouse.move(733,472);
  await p.clock.runFor(305);
  const turning = await frame();
  await p.clock.resume();
  assert.ok(!turning.equals(idle));
  await rest(p);
  const open = await frame();
  assert.ok(!open.equals(idle) && !open.equals(turning));
  assert.ok(await draws(p) >= pre+3);
  await p.mouse.move(926,536,{steps:6});
  await rest(p);
  assert.ok(!(await frame()).equals(open));
  await p.mouse.move(60,510);
  await p.waitForTimeout(800);
  await p.mouse.wheel(0,290);
  await p.waitForFunction(()=>scrollY>200);
  await p.evaluate(()=>window.scrollTo(0,innerHeight*2.5));
  await rest(p);
  const quiet = await draws(p);
  await p.waitForTimeout(450);
  assert.equal(await draws(p),quiet);
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.waitForFunction(n=>window.renderCount>n,quiet);
  await p.locator('[data-id=music] .subject-name').click();
  await selected(p,'music');
  await p.emulateMedia({reducedMotion:'reduce'});
  await visible(p,'[data-renderer=still] picture');
  assert.equal(await attr(p,'.sculpture img','src'),'/art/music.webp');
  assert.ok(await p.locator('.sculpture canvas').isHidden());
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.locator('.sculpture canvas').evaluate(el=>el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await visible(p,'[data-renderer=still] picture');
  await p.locator('[data-id=attention] .subject-name').click();
  assert.equal(await attr(p,'.sculpture img','src'),'/art/attention.webp');
});

test('phone cut edges request smoothing within the device budget', async t=>{
  for (const [cores,memory,expected] of [[8,8,true],[8,2,false],[2,8,false]]) {
    const p=await tab(t,'/?subject=audiosweep',{...phone,...motion},chrome,async page=>{
      await page.addInitScript(([cores,memory])=>{
        Object.defineProperty(navigator,'deviceMemory',{value:memory});
        Object.defineProperty(navigator,'hardwareConcurrency',{value:cores});
        const original=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,options) {
          if (type==='webgl2' && this.closest('.sculpture') && options) {
            window.requestedSmoothing=options.antialias;
          }
          return original.call(this,type,options);
        };
      },[cores,memory]);
    });
    await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
    assert.equal(await p.evaluate(()=>window.requestedSmoothing),expected);
    await p.close();
  }
});

test('no WebGL keeps all three subjects and avoids the 3D chunks', async t => {
  const browser = await launch('--disable-webgl');
  try {
    const p = await tab(t,'/',motion,browser);
    assert.equal(await p.evaluate(()=>!!document.createElement('canvas').getContext('webgl2')),false);
    await p.waitForTimeout(500);
    for (const id of ['music','attention','audiosweep']) {
      await p.locator('[data-id='+id+'] .subject-name').click();
      await selected(p,id);
      await p.locator('.sculpture img').evaluate(img=>img.decode());
      assert.equal(await attr(p,'.sculpture img','src'),'/art/'+id+'.webp');
    }
    assert.deepEqual(await js3d(p),[]);
  } finally { await browser.close(); }
});

test('the outlines have the connection to themselves before the pictures load', async t => {
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const pictures=[];
  const p=await tab(t,'/',motion,chrome,async page=>{
    // The page also uses leap.webp elsewhere, so watch the other two.
    page.on('request',req=>{ if (/art\/(light|fibre)\.webp/.test(req.url())) pictures.push(req.url()); });
    await page.route('**/relief*.bin',async route=>{ await gate; await route.continue(); });
  });
  try {
    await p.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>/scene\./.test(e.name)));
    await p.waitForTimeout(400);
    assert.deepEqual(pictures,[]);
  } finally { release(); }
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  assert.equal(new Set(pictures).size,2);
});

test('a paper worker that will not load or cannot read the outlines keeps the still', async t => {
  for (const [file, answer] of [['**/leaves.worker*',{status:404,body:''}],['**/relief*.bin',{body:'not paper'}]]) {
    // Both failures log to the console, which tab() would report as an error.
    const context=await chrome.newContext({...desktop,...motion});
    t.after(()=>context.close());
    const p=await context.newPage();
    // Stay short of the entrance limit, which shows the still as well.
    await pauseEntry(p);
    await p.route(file,route=>route.fulfill(answer));
    await p.goto(base+'/');
    for (let i=0;i<100 && await attr(p,'.opening','data-renderer')!=='still';i++) {
      await p.clock.runFor(8);
      await p.waitForTimeout(50);
    }
    assert.equal(await attr(p,'.opening','data-renderer'),'still',file);
    assert.equal(await attr(p,'html','data-assembly'),null);
    await visible(p,'.sculpture picture');
    assert.equal(await p.locator('.opening canvas').isVisible(),false);
  }
});

test('a startup script that does not load leaves the still and the type at once', async t => {
  const context=await chrome.newContext({...desktop,...motion});
  t.after(()=>context.close());
  const p=await context.newPage();
  // The clock stands still, so no time limit can help.
  await pauseEntry(p);
  await p.route('**/Opening*.js',route=>route.fulfill({status:404,body:''}));
  await p.goto(base+'/');
  assert.equal(await attr(p,'html','data-assembly'),null);
  assert.equal(await shown(p,'.masthead'),'1,auto');
  await visible(p,'.sculpture picture');
});

test('Save-Data skips the renderer', async t => {
  const p = await tab(t,'/?subject=music',motion,chrome,async p=>{
    await p.addInitScript(()=>Object.defineProperty(navigator,'connection',{value:{saveData:true}}));
  });
  await selected(p,'music');
  await p.goto(base+'/');
  await p.waitForTimeout(700);
  assert.equal(await attr(p,'html','data-assembly'),null);
  assert.equal(await p.locator('link[rel=preload][href*="/art/"]').count(),0);
  assert.deepEqual(await js3d(p),[]);
});

test('a bookmark hovered during loading opens, dismisses and leaves keyboard navigation intact', async t => {
  let release;
  const gate=new Promise(resolve=>{ release=resolve; });
  const p=await tab(t,'/',motion,chrome,async page=>{
    await watchTurn(page);
    await page.route('**/relief*.bin',async route=>{
      await gate;
      await route.continue();
    });
  });
  await p.mouse.move(452,421);
  await p.waitForTimeout(250);
  release();
  await p.locator('[data-renderer=three][data-expanded]').waitFor({timeout:22000});
  await p.keyboard.press('Escape');
  assert.equal(await attr(p,'.opening','data-expanded'),null);
  await p.mouse.move(666,381);
  await selected(p,'music');
  await p.mouse.wheel(0,160);
  await selected(p,'audiosweep');
  assert.equal(new URL(p.url()).search,'');
  await p.mouse.move(50,470);
  await p.evaluate(()=>scrollTo(0,0));
  await visible(p,'.opening:not([data-departed])');
  // Delay the destination styles too. The transition opt-in must already
  // be present when Chrome checks the incoming document.
  await p.route('**/*.css',async route=>{
    await new Promise(resolve=>setTimeout(resolve,240));
    await route.continue();
  });
  await p.locator('[data-id=audiosweep] .subject-link').press('Enter');
  await p.waitForURL('**/archive/honors-thesis/');
  await checkTurn(p);
});

test('an unfolding yields to Escape and ordinary reading, including Back and Forward', async t=>{
  const p=await tab(t,'/?subject=attention',motion);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.locator('[data-id=attention] .subject-link').press('Enter');
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'[data-unfolding=paper] .unfolding');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.unfolding').count(),0);
  assert.equal(await p.locator('main').evaluate(el=>getComputedStyle(el).opacity),'1');
  await p.locator('[data-action=align]').click();
  await visible(p,'.experiment[data-aligned]');
  await p.goBack();
  await selected(p,'attention');
  assert.equal(await attr(p,'.opening','data-turning'),null);
  await p.goForward();
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'.experiment');
  assert.equal(await p.locator('[data-unfolding],.unfolding').count(),0);
});

// Watch the return shader itself. An ordinary page crossfade would leave
// the URL and selected subject correct without folding any paper.
async function watchReturn(page) {
  await pauseEntry(page);
  await page.addInitScript(() => {
    const record = window.returnFrames = [];
    const gl = WebGL2RenderingContext.prototype;
    const draw = gl.drawElements;
    gl.drawElements = function(...args) {
      if (this.canvas.classList.contains('refolding')) {
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const get = name => this.getUniform(program, this.getUniformLocation(program,name));
        record.push({
          cut:get('uCut'), roll:get('uUnroll'), white:get('uWhite'),
          target:[...get('uTarget')], grid:[...get('uFilmGrid')], count:args[1],
        });
      }
      return draw.apply(this,args);
    };
  });
}
for (const [id,slug,cut,config,route] of [
  ['audiosweep','honors-thesis',27,motion,'.return'],
  ['music','brain-dj',57,motion,'.route-line a'],
  ['attention','visual-attention',86,{...phone,...motion},'back'],
]) {
  test('the article print folds into '+id+' on return home',async t=>{
    const start = route==='back' ? '/?subject='+id : '/archive/'+slug+'/';
    const p=await tab(t,start,config,chrome,watchReturn);
    if (route==='back') await p.goto(base+'/archive/'+slug+'/');
    await p.evaluate(()=>document.fonts.ready);
    const box=await p.locator('.bookmark-ink').boundingBox();
    if (route==='back') await p.goBack();
    else await leave(p,route);
    await p.waitForURL(url=>url.pathname==='/');
    await p.locator('[data-refolding=paper] canvas.refolding').waitFor({timeout:24000});
    await selected(p,id);
    assert.equal(await attr(p,'html','data-assembly'),null);
    let elapsed=0;
    for(const ms of [130,160,310,310,360,430]) {
      await p.clock.runFor(ms);
      elapsed+=ms;
      const sample=await p.screenshot({timeout:20000});
      // The orange stock must never show through the monochrome cat
      // contact print, including on software WebGL with interpolated IDs.
      if (cut===86 && elapsed===290) {
        const strip=await sharp(sample).extract({
          left:Math.ceil(box.x)+5, top:Math.ceil(box.y)+8,
          width:Math.floor(box.width)-10, height:Math.floor(box.height)-16,
        }).removeAlpha().raw().toBuffer();
        let orange=0;
        for(let i=0;i<strip.length;i+=3) if (strip[i]>90 && strip[i]>1.55*strip[i+1]) orange++;
        assert.ok(orange<strip.length/3000,'Orange gaps in the returning film strip: '+orange);
      }
    }
    const frames=await p.evaluate(()=>window.returnFrames);
    const first=frames[0],last=frames.at(-1);
    assert.equal(first.cut,cut);
    assert.equal(first.roll,1);
    assert.equal(first.white,1);
    assert.equal(first.grid[1],cut===86?3:1);
    assert.ok(first.target.every((v,i)=>Math.abs(v-[box.x,box.y,box.width,box.height][i])<1));
    assert.ok(frames.some(f=>f.white>0 && f.white<1));
    assert.ok(frames.some(f=>f.roll>0 && f.roll<1 && f.count>first.count));
    assert.ok(frames.every((f,i)=>!i || (f.roll<=frames[i-1].roll && f.white<=frames[i-1].white)));
    assert.ok(frames.every(f=>f.white===0 || f.roll===1));
    assert.equal(last.roll,0);
    assert.equal(await p.locator('[data-refolding],canvas.refolding').count(),0);
    assert.equal(await p.evaluate(()=>scrollY),0);
  });
}

test('returning via the name respects input and motion preferences', async t=>{
  const p=await tab(t,'/archive/visual-attention/',motion,chrome,pauseEntry);
  await leave(p,'.signature a');
  await p.waitForURL(base+'/');
  await p.locator('[data-refolding=paper]').waitFor({timeout:24000});
  await p.keyboard.press('Escape');
  await selected(p,'audiosweep');
  assert.equal(await p.locator('[data-refolding],canvas.refolding,[data-assembly]').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.goto(base+'/archive/visual-attention/');
  await p.locator('.return').evaluate(a=>a.click());
  await p.waitForURL(base+'/?subject=attention');
  await selected(p,'attention');
  assert.equal(await p.locator('[data-refolding],canvas.refolding,[data-assembly]').count(),0);
  assert.deepEqual(await js3d(p),[]);
});

// Advance the browser clock between actual GPU draws. A framebuffer
// readback on a busy machine can outlast the phase we want to inspect.
async function sampleUnfold(p) {
  await visible(p,'[data-unfolding=paper] .unfolding');
  for (let i=0;i<43;i++) await p.clock.fastForward(50);
  await p.clock.resume();
}

test('stalled frames retain the paper, colour change and full-resolution print', async t=>{
  const p=await tab(t,'/?subject=attention',motion,chrome,async page=>{
    await watchTurn(page);
    await page.clock.install();
  });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()) + 500));
  await p.locator('[data-id=attention] .subject-link').press('Enter');
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'[data-unfolding=paper] .unfolding');
  // Each wake is later than the whole fade. Jump straight to that
  // tick so intermediate paints cannot sneak in between these samples.
  for (let i=0;i<13;i++) await p.clock.fastForward(680);
  const report=await p.evaluate(()=>window.paperReport);
  assert.ok(report.minPixels<report.firstPixels,'Render cost did not adapt to stalled frames');
  assert.ok(report.stages.includes('done'),'A stalled turn kept the article covered');
  await p.clock.resume();
  await checkTurn(p);
});

test('a slow document swap preserves the print and rejects a mismatched source', async t=>{
  for (const delayed of [true,false]) {
    const p=await tab(t,'/?subject=music',motion,chrome,async page=>{
      await watchTurn(page);
      if (delayed) await page.clock.install();
      await page.addInitScript(delayed=>{
        const save=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value) {
          if (key==='paper-arrival') {
            const request=JSON.parse(value);
            // Change only the measurement's age or source. Both tabs
            // still use a real cross-document navigation and renderer.
            if (delayed) request.at-=16000;
            else request.from='different-entry';
            value=JSON.stringify(request);
          }
          return save.call(this,key,value);
        };
      },delayed);
    });
    await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
    if (delayed) await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()) + 500));
    await p.locator('[data-id=music] .subject-link').press('Enter');
    await p.waitForURL('**/archive/brain-dj/');
    if (delayed) await sampleUnfold(p);
    await p.waitForFunction(()=>window.paperReport?.native);
    await checkTurn(p,delayed);
    if (!delayed) assert.deepEqual(await js3d(p),[]);
  }
});

test('a bookmark works with blocked session storage and no extra renderer', async t=>{
  const p=await tab(t,'/?subject=music',motion,chrome,async page=>{
    await page.addInitScript(()=>{
      const save=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,...args) {
        if (key==='paper-arrival') throw new DOMException('Storage unavailable','SecurityError');
        return save.call(this,key,...args);
      };
    });
  });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.locator('[data-id=music] .subject-link').press('Enter');
  await p.waitForURL('**/archive/brain-dj/');
  await visible(p,'.project .byline');
  assert.equal(await p.locator('[data-unfolding],.unfolding').count(),0);
  assert.deepEqual(await js3d(p),[]);
});

test('a phone tap turns pages then releases them, and vertical touch still scrolls', async t => {
  const p = await tab(t,'/',{...phone,...motion},chrome,async page=>{
    await watchGL(page);
    await page.clock.install();
  });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:20000});
  await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
  assert.ok(await draws(p)>3);
  await rest(p);
  const clip={x:36,y:242,width:340,height:267};
  await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()) + 500));
  const still = await p.screenshot({clip});
  await p.touchscreen.tap(174,341);
  for (let i=0;i<9;i++) await p.clock.fastForward(50);
  assert.ok(!(await p.screenshot({clip})).equals(still));
  await p.clock.resume();
  await rest(p);
  assert.ok((await p.screenshot({clip})).equals(still));
  await swipe(p,[197,568],[196,296]);
  await p.waitForFunction(()=>scrollY>30);
});

test('a tap on each illustrated page follows its link with and without WebGL', async t=>{
  for(const pref of [motion, {reducedMotion:'reduce'}]) {
    const p=await tab(t,'/',{...phone,...pref},chrome,watchTurn);
    for (const [id,x,y,entry] of [
      ['audiosweep',117,374,'honors-thesis'],
      ['music',201,294,'brain-dj'],
      ['attention',212,326,'visual-attention'],
    ]) {
      if (pref===motion) {
        await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
        await p.waitForFunction(()=>!document.documentElement.hasAttribute('data-assembly'));
      }
      if (id!=='audiosweep') {
        await p.locator('[data-id='+id+'] .subject-name').tap();
        await selected(p,id);
        if (pref===motion) await p.waitForTimeout(1000);
        else await p.locator('.sculpture img').evaluate(img=>img.decode());
      }
      // Verify the colour under the fingertip as well as the event target.
      const pixels=await sharp(await p.screenshot({clip:{x:x-24,y:y-24,width:48,height:48}}))
        .removeAlpha().raw().toBuffer();
      let orange=0;
      for(let k=0;k<pixels.length;k+=3) {
        if(pixels[k]>120 && pixels[k]>1.8*pixels[k+1] && pixels[k+2]<65) orange++;
      }
      assert.ok(orange>80,id+' page is away from its tap target');
      await p.touchscreen.tap(x,y);
      await p.waitForURL('**/archive/'+entry+'/');
      await checkTurn(p, pref===motion);
      if(id!=='attention') {
        await p.goBack();
        await selected(p,id);
      }
    }
  }
});

test('the four-frame portrait tablet print settles on the interactive page', async t=>{
  const p=await tab(t,'/?subject=attention',{...phone,...motion,
    viewport:{width:820,height:1180},deviceScaleFactor:2},chrome,async page=>{
      await watchTurn(page);
      await page.clock.install();
    });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.clock.pauseAt(new Date(await p.evaluate(()=>Date.now()) + 500));
  await p.locator('[data-id=attention] .subject-link').press('Enter');
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'[data-unfolding=paper] .unfolding');
  await p.evaluate(()=>window.dispatchEvent(new Event('resize')));
  await sampleUnfold(p);
  await checkTurn(p);
});

test('actual viewport changes release the moving paper and preserve the page', async t=>{
  const p=await tab(t,'/?subject=attention',motion);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.locator('[data-id=attention] .subject-link').press('Enter');
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'[data-unfolding=paper] .unfolding');
  await p.setViewportSize({width:980,height:1070});
  await p.waitForFunction(()=>!document.querySelector('[data-unfolding],.unfolding'),null,{timeout:1250});
  assert.equal(await p.locator('main').evaluate(el=>getComputedStyle(el).opacity),'1');
  await p.locator('[data-action=align]').click();
  await visible(p,'.experiment[data-aligned]');
});

test('a stalled paper asset releases the article and the temporary canvas', async t=>{
  const p=await tab(t,'/?subject=attention',motion);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  await p.route('**/relief*.bin',async route=>{
    await gate;
    await route.continue();
  });
  const requested=p.waitForRequest('**/relief*.bin');
  try {
    await p.locator('[data-id=attention] .subject-link').press('Enter');
    await p.waitForURL('**/archive/visual-attention/');
    await requested;
    await p.waitForFunction(()=>!document.querySelector('[data-unfolding],.unfolding'),null,{timeout:3500});
    assert.equal(await p.locator('main').evaluate(el=>getComputedStyle(el).opacity),'1');
    await p.locator('[data-action=align]').click();
    await visible(p,'.experiment[data-aligned]');
  } finally {
    release();
  }
  await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('[data-unfolding],.unfolding').count(),0);
});

async function swipe(p, start, end) {
  const input = await p.context().newCDPSession(p);
  const dispatch = (type, touchPoints) => input.send('Input.dispatchTouchEvent',{type,touchPoints});
  await dispatch('touchStart',[{x:start[0],y:start[1]}]);
  for (let i=1;i<=9;i++) {
    const phase=.5-.5*Math.cos(Math.PI*i/9);
    await dispatch('touchMove',[{
      x:start[0]+(end[0]-start[0])*phase, y:start[1]+(end[1]-start[1])*phase,
    }]);
    await p.waitForTimeout(22);
  }
  await dispatch('touchEnd',[]);
  await input.detach();
}

test('phone navigation, menu dismissal and chapter links',async t=>{
  const p=await tab(t,'/',phone);
  await p.locator('.menu summary').tap();
  await visible(p,'.menu[open] nav');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.menu summary').evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator('.menu[open]').count(),0);
  await p.locator('[data-id=music] .subject-name').tap();
  await selected(p,'music');
  await p.locator('[data-id=music] .subject-link').tap();
  await p.waitForURL('**/archive/brain-dj/');
  await p.locator('.menu summary').tap();
  await p.locator('.menu a[href="/#library"]').tap();
  await p.waitForURL('**/#library');
  await p.waitForFunction(()=>Math.abs(document.querySelector('#library').getBoundingClientRect().top)<15);
  assert.equal(await p.locator('.menu[open]').count(),0);
});

test('without motion the library is a photograph with a list of all books, and books link to coursework', async t=>{
  const p=await tab(t,'/#library');
  await p.locator('.night-still img').evaluate(img=>img.decode());
  assert.deepEqual(await js3d(p),[]);
  const list=p.locator('.shelf-list');
  const books=[...new Set(await list.locator('a').evaluateAll(links=>links.map(a=>a.href)))];
  assert.ok(books.length>=103);
  // The years run from now to the first, after what is being read and before
  // the books from earlier.
  const [now,...years]=await list.locator('h3').allTextContents();
  assert.equal(now,'Reading');
  assert.equal(years.pop(),'Older');
  assert.deepEqual(years,[...years].sort().reverse());
  for (const url of books) assert.ok((await p.request.get(url)).ok(),url);
  // The address of the old library page leads here. Chrome looks for an icon
  // on that bare page, so read it instead of opening it.
  assert.match(await (await p.request.get(base+'/library/')).text(),/http-equiv="refresh" content="0;url=\/#library"/);
  await p.locator('#currently a[href="/library/when-breath-becomes-air/"]').click();
  await p.waitForURL('**/library/when-breath-becomes-air/');
  const cover=await p.locator('.cover img').evaluate(async img=>{
    await img.decode();
    return [img.naturalWidth,img.naturalHeight];
  });
  assert.deepEqual(cover,[474,700]);
  await p.locator('a[href="/#course-cogs-107b"]').click();
  await p.waitForURL('**/#course-cogs-107b');
  await visible(p,'#course-cogs-107b[open] .course-body');
  await p.locator('#course-cogs-107b .course-more a').click();
  await p.waitForURL('**/library/when-breath-becomes-air/');
  await p.goBack();
  await visible(p,'#course-cogs-107b[open]');
});

test('without motion every book is behind one stop for the keyboard',async t=>{
  const p=await tab(t,'/#library'), list=p.locator('.shelf-list');
  // Shut, the list is one stop for the keyboard, in view at the foot of the photograph.
  const focus=()=>p.evaluate(()=>{
    const {top,bottom}=document.activeElement.getBoundingClientRect(), panel=document.querySelector('.shelf-list > div').getBoundingClientRect();
    return {text:document.activeElement.innerText,listed:!!document.activeElement.closest('.shelf-list'),
      seen:top>-1 && bottom<innerHeight+1,inside:top>panel.top-1 && bottom<panel.bottom+1};
  });
  await p.keyboard.press('Tab');
  const summary=await focus();
  assert.match(summary.text,/^All books/);
  assert.ok(summary.seen);
  await p.keyboard.press('Tab');
  assert.equal((await focus()).listed,false);
  // Open, it scrolls inside itself and the page keeps its height.
  await p.keyboard.press('Shift+Tab');
  const tall=()=>p.evaluate(()=>document.documentElement.scrollHeight), height=await tall();
  await p.keyboard.press('Enter');
  await visible(p,'.shelf-list[open] a');
  assert.equal(await tall(),height);
  for (let i=0;i<30;i++) await p.keyboard.press('Tab');
  const link=await focus();
  assert.ok(link.listed && link.seen && link.inside,JSON.stringify(link));
  await list.locator('a').first().press('Enter');
  await p.waitForURL('**/library/when-breath-becomes-air/');
});

const staged={timeout:40000,state:'attached'};
test('the lamp wakes and the shelf is one stop for the keyboard',async t=>{
  const p=await tab(t,'/#library',motion);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.locator('[aria-label=Lamp][aria-pressed=true]').waitFor(staged);
  assert.equal(await p.locator('.library .hits > button[data-book][aria-label$="Reading now"]').count(),3);
  const shelf=p.locator('.library .hits [role=group] button');
  assert.ok(await shelf.count()>=103);
  // One stop for the keyboard. The arrows move it along and down.
  assert.equal(await p.locator('.library .hits [role=group] button[tabindex="0"]').count(),1);
  const first=await shelf.first().boundingBox();
  await shelf.first().focus();
  await p.keyboard.press('ArrowDown');
  const below=await p.evaluate(()=>{
    const {top,left}=document.activeElement.getBoundingClientRect();
    return {top,left,stops:document.querySelectorAll('.library .hits [role=group] button[tabindex="0"]').length};
  });
  assert.ok(below.top>first.y+first.height && Math.abs(below.left-first.x)<90 && below.stops===1);
});

// The bookcase in view, by its paw.
const current=p=>p.locator('.paws button').evaluateAll(paws=>paws.findIndex(paw=>paw.hasAttribute('aria-current')));
const inView=(p,slug)=>p.waitForFunction(slug=>{
  const book=document.querySelector(`.hits [data-book=${slug}]`)?.getBoundingClientRect();
  return book && book.left>0 && book.right<innerWidth && book.top>0 && book.bottom<innerHeight;
},slug,staged);

// The first frames on a software renderer can hold up a click.
const slow={timeout:20000};
test('the bookcases move one at a time by button, paw, key and sideways scroll',async t=>{
  const p=await tab(t,'/#library',motion);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  const last=await p.locator('.paws button').count()-1, y=await p.evaluate(()=>scrollY);
  assert.ok(last>=2);
  assert.equal(await current(p),0);
  assert.equal(await attr(p,'[data-step="-1"]','aria-disabled'),'true');
  await inView(p,'the-minds-eye');
  await p.locator('[data-step="1"]').click(slow);
  assert.equal(await current(p),1);
  await inView(p,'a-thousand-brains');
  await p.locator('.paws button').last().click(slow);
  assert.equal(await current(p),last);
  assert.equal(await attr(p,'[data-step="1"]','aria-disabled'),'true');
  await inView(p,'artemis-fowl');
  // The view follows the keyboard from one case to another.
  await p.locator('.library .hits [role=group] button[tabindex="0"]').focus();
  await p.keyboard.press('End');
  assert.equal(await current(p),last);
  await p.keyboard.press('Home');
  assert.equal(await current(p),0);
  await inView(p,'digital-minimalism');
  // Short of the threshold it springs back. Past it one gesture moves one
  // case, however long the momentum lasts.
  const wheel=(...steps)=>p.locator('.library .night-view').evaluate((view,steps)=>{
    for (const deltaX of steps) view.dispatchEvent(new WheelEvent('wheel',{deltaX,deltaY:1,bubbles:true,cancelable:true}));
  },steps);
  await wheel(20,30,20);
  await p.waitForTimeout(900);
  assert.equal(await current(p),0);
  await inView(p,'digital-minimalism');
  await wheel(...Array.from({length:40},(_,i)=>90*0.92**i));
  assert.equal(await current(p),1);
  await inView(p,'a-thousand-brains');
  await p.waitForTimeout(300);
  await wheel(-90,-90,-60);
  assert.equal(await current(p),0);
  assert.equal(await p.evaluate(()=>scrollY),y);
  // Up and down still belong to the page.
  await p.mouse.move(700,450);
  await p.mouse.wheel(0,160);
  await p.waitForFunction(y=>scrollY>y,y);
});

test('a swipe has a threshold, moves one bookcase and never brings out the book under it',async t=>{
  const p=await tab(t,'/#library',{...phone,...motion});
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  const cdp=await p.context().newCDPSession(p), y=await p.evaluate(()=>scrollY);
  const drag=async(...points)=>{
    const [first,...rest]=points;
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[first]});
    for (const point of rest) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
      await p.waitForTimeout(90);
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const across=(...xs)=>drag(...xs.map(x=>({x,y:220})));
  await across(300,288,276,264,258);
  await p.waitForTimeout(900);
  assert.equal(await current(p),0);
  await across(330,310,280,240,190,120,60);
  assert.equal(await current(p),1);
  await p.waitForTimeout(1200);
  await across(60,90,130,180,240);
  assert.equal(await current(p),0);
  assert.equal(await p.evaluate(()=>scrollY),y);
  assert.equal(await p.locator('.hits .out').count(),0);
  await drag({x:200,y:620},{x:201,y:590},{x:202,y:520},{x:202,y:430});
  await p.waitForFunction(y=>scrollY>y+40,y);
  assert.equal(await current(p),0);
});

test('the page follows the keyboard to a book below the window, and only then',async t=>{
  for (const options of [{},phone]) {
    const p=await tab(t,'/#library',{...options,...motion});
    await p.locator('.library[data-stage=ready]').waitFor(staged);
    // Stand the room so that its lower part is below the window, as Tab from above does.
    const stand=share=>p.evaluate(share=>{
      const {top}=document.querySelector('.library').getBoundingClientRect();
      scrollBy(0,top-innerHeight*share);
      return scrollY;
    },share);
    // The page moves at the key press. The view may slide on after it.
    const press=async key=>{
      await p.keyboard.press(key);
      const y=await p.evaluate(()=>[scrollX,scrollY]);
      await p.waitForFunction(()=>{
        const {left,right}=document.activeElement.getBoundingClientRect(), settled=window.lastLeft===left;
        window.lastLeft=left;
        return settled && left>0 && right<innerWidth;
      },undefined,{...staged,polling:500});
      const book=await p.evaluate(()=>{
        const {top,bottom}=document.activeElement.getBoundingClientRect();
        return {top,bottom,h:innerHeight,y:[scrollX,scrollY]};
      });
      assert.deepEqual(book.y,y);
      assert.ok(book.top>0 && book.bottom<book.h,key+' '+JSON.stringify(book));
      return book;
    };
    const first=p.locator('.library .hits [role=group] button').first();
    const low=await stand(.42);
    await first.evaluate(button=>button.focus({preventScroll:true}));
    const last=await press('End');
    assert.ok(last.y[1]>low,'The page did not follow');
    assert.ok(last.h-last.bottom<60,'The page went further than it had to');
    // Back at the top of the room the first book is above the window.
    const high=await stand(-.6);
    const top=await press('Home');
    assert.ok(top.y[1]<high && top.top<60,JSON.stringify(top));
    // With the whole room in view the page keeps its place, at any book.
    const whole=await stand(0);
    for (const key of ['ArrowDown','ArrowDown','End','ArrowUp','Home']) assert.equal((await press(key)).y[1],whole,key);
    // A pointer never moves the page.
    const y=await stand(.42);
    await p.locator('.paws button').last().evaluate(button=>button.click());
    await p.locator('.library .hits [role=group] button').last().evaluate(button=>button.click());
    await p.waitForTimeout(1500);
    assert.equal(await p.evaluate(()=>scrollY),y);
  }
});

// Wait for a slide to end, then use the mouse by hand. A Playwright click can
// scroll the book to the very edge of the window first.
const spine=async(p,slug)=>{
  await inView(p,slug);
  const place=await p.waitForFunction(slug=>{
    const {left,top,width,height}=document.querySelector(`.hits [data-book=${slug}]`).getBoundingClientRect();
    const settled=window.lastLeft===left;
    window.lastLeft=left;
    return settled && [left+width/2,top+height/2];
  },slug,{...staged,polling:500});
  return place.jsonValue();
};
test('a book comes out once the pointer has rested on it, or on a click, and never leaves the page',async t=>{
  const p=await tab(t,'/#library',motion);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.locator('[data-step="1"]').click(slow);
  const book=await spine(p,'a-thousand-brains'), out=p.locator('.hits .out');
  // A book the pointer only passes over stays in its row.
  await p.mouse.move(...book);
  await p.waitForTimeout(900);
  await p.mouse.move(700,20);
  await p.waitForTimeout(2000);
  assert.equal(await out.count(),0);
  const from=Date.now();
  await p.mouse.move(...book);
  await out.waitFor(staged);
  assert.ok(Date.now()-from>=1500,'It came out too soon');
  assert.equal(await out.getAttribute('data-book'),'a-thousand-brains');
  // The whole jacket belongs to the book, also where it covers its neighbours.
  const edge=await out.evaluate(button=>{
    const {left,right,top,height}=button.getBoundingClientRect(), y=top+height/2;
    const mine=x=>document.elementFromPoint(x,y)===button;
    return [right+12,left-12].filter(mine).map(x=>[x,y])[0];
  });
  assert.ok(edge,'The jacket is not part of the button');
  await p.mouse.click(...edge);
  await p.waitForTimeout(400);
  assert.equal(await out.count(),1);
  assert.equal(new URL(p.url()).pathname,'/');
  // It goes back when the pointer leaves. A click does not wait.
  await p.mouse.move(700,20);
  await p.waitForFunction(()=>!document.querySelector('.hits .out'),undefined,staged);
  await p.waitForTimeout(1200);
  await p.mouse.click(...book);
  await out.waitFor(staged);
  assert.equal(await p.locator('.library .hits a').count(),0);
  assert.equal(await p.locator('.open-book').count(),0);
});

// No notes are published yet, so these are added to the script on its way.
const noted=page=>page.route('**/*.js',async route=>{
  const response=await route.fetch(), script=await response.text();
  await route.fulfill({response,body:script.replace(/isbn:([`'"])(?:9780226826677|9780593544853)\1/g,'$&,notes:["First note.","Second note."]')});
});
test('a book with notes opens at them and goes back to its place',async t=>{
  const p=await tab(t,'/#library',motion,chrome,noted);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  assert.equal(await p.locator('.hits [aria-haspopup=dialog]').count(),2);
  const open=p.locator('.open-book'), gone={...staged,state:'detached'};
  const book=await spine(p,'the-craft-of-research-fifth-edition'), y=await p.evaluate(()=>scrollY);
  // This book leans at the end of its shelf. The pointer can leave its narrow spine while the book is on its way out.
  await p.mouse.click(...book);
  await p.mouse.move(700,20);
  await open.waitFor(staged);
  assert.deepEqual(await open.locator('.page > *').allTextContents(),
    ['The Craft of Research, Fifth Edition','Booth, Colomb, Williams, Bizup and FitzGerald','First note.','Second note.']);
  assert.equal(await p.evaluate(()=>document.activeElement.className),'page');
  assert.equal(new URL(p.url()).pathname,'/');
  await p.waitForTimeout(1600);
  // The cover lies to the left of the page, and the page behind keeps still.
  const [board,page]=await Promise.all(['.board','.page'].map(part=>open.locator(part).boundingBox()));
  assert.ok(Math.abs(board.x+board.width-page.x)<2,'The cover is not open');
  await p.mouse.wheel(0,300);
  await p.waitForTimeout(300);
  assert.equal(await p.evaluate(()=>scrollY),y);
  await open.getByRole('button',{name:'Close'}).click();
  await open.waitFor(gone);
  await p.waitForFunction(()=>!document.querySelector('.hits .out'),undefined,staged);
  // By keyboard it opens with Enter, shuts with Escape and keeps its place.
  await p.locator('.hits [data-book=the-craft-of-research-fifth-edition]').focus();
  await p.keyboard.press('Enter');
  await open.waitFor(staged);
  await p.keyboard.press('Escape');
  await open.waitFor(gone);
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.book),'the-craft-of-research-fifth-edition');
  // A click beside the book shuts it, too.
  await p.keyboard.press('Enter');
  await open.waitFor(staged);
  await p.waitForTimeout(1600);
  await p.mouse.click(20,450);
  await open.waitFor(gone);
});

test('the page of a book leads to its bookcase',async t=>{
  const p=await tab(t,'/library/the-firm/',motion);
  await p.locator('.back-shelf').click();
  await p.waitForURL('**/#library',staged);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await inView(p,'the-firm');
});

test('the cats load only once their sections are near',async t=>{
  const p=await tab(t,'/',motion);
  const loaded=()=>p.evaluate(()=>performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname).filter(name=>/pierre|tommy/.test(name)));
  await p.waitForTimeout(1500);
  assert.deepEqual(await loaded(),[]);
  await p.keyboard.press('Shift');
  await p.evaluate(()=>document.querySelector('#contact').scrollIntoView({behavior:'instant'}));
  await p.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/art/tommy-food.webp')),undefined,staged);
  // A pointer near Tommy could be food.
  await p.locator('.closing .cat').hover();
  assert.equal(await p.locator('.landing').textContent(),'Food?');
});

test('the cat follows along and can be teased',async t=>{
  const p=await tab(t,'/#library',motion);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  const cat=p.locator('.library .cat');
  const inside=()=>p.waitForFunction(()=>{
    const {left,right,top,bottom}=document.querySelector('.library .cat').getBoundingClientRect();
    return left>=-4 && right<=innerWidth+4 && top>0 && bottom<innerHeight;
  },undefined,staged);
  await inside();
  // His box has its place on the shelf to itself.
  assert.deepEqual(await p.evaluate(()=>{
    const cat=document.querySelector('.library .cat').getBoundingClientRect();
    return [...document.querySelectorAll('.hits [role=group] [data-book]')].filter(book=>{
      const {left,right,top,bottom}=book.getBoundingClientRect();
      return left<cat.right && right>cat.left && top<cat.bottom && bottom>cat.top;
    }).map(book=>book.dataset.book);
  }),[]);
  for (let k=1;k<await p.locator('.paws button').count();k++) {
    await p.locator('[data-step="1"]').click(slow);
    await p.waitForTimeout(1500);
    await inside();
    await cat.evaluate(button=>button.click());
  }
});

test('Pierre plays from his films only where there is memory for them, and the model stands in',async t=>{
  for (const [memory,broken,count] of [[4,false,0],[8,true,8],[8,false,8]]) {
    const p=await tab(t,'/#library',motion,chrome,async page=>{
      await page.addInitScript(memory=>Object.defineProperty(navigator,'deviceMemory',{value:memory}),memory);
      if (broken) await page.route('**/art/pierre-turn.webp',route=>route.fulfill({contentType:'image/webp',body:'broken'}));
    });
    await p.locator('.library[data-stage=ready]').waitFor(staged);
    await p.waitForTimeout(4000);
    const films=await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/\/art\/pierre-/.test(r.name)).length);
    assert.equal(films,count);
    // Whoever plays him, the view gets to the window and the button is on him there.
    await p.locator('[data-step="1"]').click(slow);
    await p.waitForFunction(()=>{
      const {left,right}=document.querySelector('.library .cat').getBoundingClientRect();
      return document.querySelectorAll('.paws button')[1].getAttribute('aria-current')==='true' && left>=-4 && right<=innerWidth/2;
    },undefined,staged);
    await p.close();
  }
});

test('on a phone Pierre leads from his box to the first bookcase and back',async t=>{
  for (const [memory,count] of [[2,0],[4,7]]) {
    const p=await tab(t,'/#library',{...phone,...motion},chrome,page=>page.addInitScript(memory=>Object.defineProperty(navigator,'deviceMemory',{value:memory}),memory));
    await p.locator('.library[data-stage=ready]').waitFor(staged);
    await p.waitForTimeout(4000);
    assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/\/art\/(small-)?pierre-/.test(r.name)).length),count);
    for (const k of [1,2,0]) {
      await p.locator('.paws button').nth(k).tap(slow);
      // The button to reach for him comes along to wherever he sits.
      await p.waitForFunction(k=>{
        const {left,right,top}=document.querySelector('.library .cat').getBoundingClientRect(), view=document.querySelector('.library').getBoundingClientRect();
        return document.querySelectorAll('.paws button')[k].getAttribute('aria-current')==='true' && left>=-4 && right<=innerWidth+4 && (k ? top-view.top<120 : top-view.top>250);
      },k,staged);
    }
    await p.close();
  }
});

test('on a phone a tap brings a book out and opens one with notes',async t=>{
  const p=await tab(t,'/#library',{...phone,...motion},chrome,noted);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  // A phone gets the small jackets, and no bed, which it never shows.
  const files=await p.evaluate(()=>performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname));
  assert.ok(files.includes('/covers/sheet-small.webp'));
  assert.ok(!files.includes('/covers/sheet.webp') && !files.includes('/art/bed.bin'));
  // It also gets the small set of Pierre's films, and none of the large ones.
  await p.waitForFunction(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/art/small-pierre-')).length===7,undefined,staged);
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/art/pierre-')).length),0);
  const book=p.locator('.hits [data-book=homo-deus]');
  await book.tap(slow);
  await p.locator('.hits .out[data-book=homo-deus]').waitFor(staged);
  await book.tap(slow);
  await p.waitForTimeout(400);
  assert.equal(new URL(p.url()).pathname,'/');
  assert.equal(await p.locator('.open-book').count(),0);
  await p.locator('.hits [data-book=slow-productivity]').tap(slow);
  await p.locator('.open-book').waitFor(staged);
  await p.waitForTimeout(1600);
  const {x,width}=await p.locator('.open-book .page').boundingBox();
  assert.ok(x>=0 && x+width<=390,'The notes do not fit on a phone');
});

test('a change of layout frees the images of the layout before it',async t=>{
  const p=await tab(t,'/#library',motion,chrome,page=>page.addInitScript(()=>{
    // How many images each canvas holds on the graphics card.
    window.held=new WeakMap();
    for (const [name,step] of [['createTexture',1],['deleteTexture',-1]]) {
      const original=WebGL2RenderingContext.prototype[name];
      WebGL2RenderingContext.prototype[name]=function(...args){
        window.held.set(this.canvas,(window.held.get(this.canvas)??0)+step);
        return original.apply(this,args);
      };
    }
  }));
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  const cases=()=>p.locator('.paws button').count();
  const reshape=async width=>{
    const before=await cases();
    await p.setViewportSize({width,height:900});
    await p.waitForFunction(n=>document.querySelectorAll('.paws button').length!==n,before,staged);
  };
  const counts=[];
  for (let trip=0;trip<3;trip++) {
    await reshape(700);
    await reshape(1440);
    // The window and the box are uploaded when they come into view.
    for (const n of [1,2]) {
      await p.locator('.paws button').nth(n).click(slow);
      await p.waitForTimeout(1500);
    }
    counts.push(await p.evaluate(()=>window.held.get(document.querySelector('.library canvas'))));
  }
  t.diagnostic('Images held after each trip: '+counts);
  assert.ok(counts[2]<=counts[0],'Images held after each trip: '+counts);
});

test('turning a phone back before the wide jackets arrive keeps its own bookcases',async t=>{
  let release;
  const gate=new Promise(resolve=>{ release=resolve; });
  const wide='**/covers/sheet.webp';
  const p=await tab(t,'/#library',{...phone,...motion},chrome,page=>page.route(wide,async route=>{
    await gate;
    await route.continue();
  }));
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  const cases=()=>p.locator('.paws button').count();
  const before=await cases();
  const asked=p.waitForRequest(wide);
  await p.setViewportSize({width:844,height:390});
  await asked;
  await p.setViewportSize({width:390,height:844});
  await p.waitForTimeout(400);
  const arrived=p.waitForResponse(wide);
  release();
  await (await arrived).finished();
  // Printing the late jackets takes a moment.
  await p.waitForTimeout(2500);
  assert.equal(await cases(),before);
});

test('every book stands inside its bookcase at each width',async t=>{
  // The links have 100 px to a unit, so these are the insides of the three cases.
  for (const [width,height,inside] of [[390,844,435],[768,1024,660],[1440,900,885]]) {
    const p=await tab(t,'/#library',{...motion,viewport:{width,height}});
    await p.locator('.library[data-stage=ready]').waitFor(staged);
    const shelf=p.locator('.hits [role=group] button');
    assert.ok(await shelf.count()>90);
    assert.deepEqual(await shelf.evaluateAll((links,inside)=>links
      .filter(({style})=>parseFloat(style.left)<0 || parseFloat(style.left)+parseFloat(style.width)>inside)
      .map(a=>a.dataset.book),inside),[],width+' wide');
  }
});

test('the library follows a change of motion preference without a reload',async t=>{
  const p=await tab(t,'/#library',{...motion,viewport:{width:1440,height:900}},chrome,watchGL);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.evaluate(()=>{ window.same=true; });
  // The books are announced once, by the room or by the list.
  assert.ok(await p.locator('.shelf-list').isHidden());
  await p.emulateMedia({reducedMotion:'reduce'});
  await visible(p,'.night-still img');
  assert.ok(await p.locator('.library .night-view').isHidden());
  await visible(p,'.shelf-list summary');
  // The room rests behind the photograph.
  await p.waitForTimeout(300);
  const quiet=await draws(p);
  await p.waitForTimeout(1500);
  assert.equal(await draws(p),quiet);
  // It comes back at the size the window has by then.
  await p.setViewportSize({width:1280,height:800});
  await p.waitForTimeout(300);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.waitForFunction(()=>document.querySelector('.night-view canvas').width===1280);
  await p.waitForFunction(n=>window.renderCount>n,quiet);
  assert.equal(await p.evaluate(()=>window.same),true);
});

test('reduced motion chosen before the library is ready keeps the photograph',async t=>{
  // Before it is near, nothing of the room loads.
  const far=await tab(t,'/',{...motion,viewport:{width:1440,height:400}});
  assert.equal(await far.locator('.night-view canvas').count(),0);
  await far.emulateMedia({reducedMotion:'reduce'});
  await far.keyboard.press('Shift');
  await far.locator('#library').evaluate(el=>el.scrollIntoView());
  await visible(far,'.night-still img');
  await far.waitForTimeout(1200);
  assert.equal(await far.locator('.night-view canvas').count(),0);
  await far.emulateMedia({reducedMotion:'no-preference'});
  await far.locator('.library[data-stage=ready]').waitFor(staged);
  await far.context().close();

  // On its way, the room gets ready out of sight.
  let release;
  const gate=new Promise(resolve=>{ release=resolve; });
  const p=await tab(t,'/#library',motion,chrome,async page=>{
    await watchGL(page);
    await page.route('**/covers/sheet.webp',async route=>{
      await gate;
      await route.continue();
    });
  });
  await p.locator('.library[data-stage=dark] canvas').waitFor(staged);
  assert.ok(await p.locator('.shelf-list').isHidden());
  await p.emulateMedia({reducedMotion:'reduce'});
  await visible(p,'.night-still img');
  await p.waitForTimeout(300);
  const before=await draws(p);
  release();
  await p.waitForFunction(n=>window.renderCount>n,before,{timeout:30000});
  await rest(p);
  assert.equal(await attr(p,'.library','data-stage'),'still');
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.waitForFunction(()=>document.querySelector('.night-view canvas').width===1440);
  assert.ok(await p.locator('.hits [data-book]').count()>90);
});

// How bright the lamp and the books under it are on the screen, from 0 to 255.
const bright=async p=>{
  const {channels}=await sharp(await p.screenshot({clip:{x:150,y:200,width:420,height:400},...slow})).removeAlpha().stats();
  return channels.reduce((sum,{mean})=>sum+mean,0)/3;
};
const photographed=async p=>{
  await p.waitForFunction(()=>{
    const still=document.querySelector('.night-still'), img=still.querySelector('img');
    return img.checkVisibility() && img.complete && img.naturalWidth && getComputedStyle(still).opacity==='1';
  },undefined,staged);
  assert.ok(await bright(p)>40,'The photograph is not on the screen');
};
// Until the room has covered the photograph.
const covered=p=>p.locator('.night-still').waitFor({...staged,state:'hidden'});
test('a visitor who is there before the room sees the photograph, then the room with its lamp on',async t=>{
  for (const back of [false,true]) {
    // A slow connection.
    let release;
    const gate=new Promise(resolve=>{ release=resolve; });
    const p=await tab(t,back?'/library/the-firm/':'/#library',motion,chrome,page=>page.route('**/covers/sheet.webp',async route=>{
      await gate;
      await route.continue();
    }));
    if (back) await p.locator('.back-shelf').click(slow);
    await photographed(p);
    assert.equal(await attr(p,'.library','data-stage'),'dark');
    assert.ok(await p.locator('.night-pager').isHidden(),'The pager has nothing to turn yet');
    release();
    await p.locator('.library[data-stage=ready]').waitFor(staged);
    // Neither the change nor the lamp leaves the section dark for a moment.
    const seen=[];
    for (const until=Date.now()+2200;Date.now()<until;) seen.push(await bright(p));
    if (!back) assert.ok(Math.min(...seen)>40,'It went dark: '+seen.map(Math.round));
    assert.equal(await attr(p,'[aria-label=Lamp]','aria-pressed'),'true');
    await covered(p);
    if (back) await inView(p,'the-firm');
    await p.context().close();
  }
});

test('a room that is ready first is dark until the visitor gets there',async t=>{
  const p=await tab(t,'/',motion);
  // A script scrolls here with no input before it. A key lays out the whole page first.
  await p.keyboard.press('Shift');
  await p.evaluate(()=>{
    scrollTo({top:document.querySelector('.library').offsetTop-innerHeight*1.5,behavior:'instant'});
  });
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  assert.equal(await attr(p,'[aria-label=Lamp]','aria-pressed'),'false');
  await p.locator('#library').evaluate(el=>el.scrollIntoView({behavior:'instant'}));
  await p.locator('[aria-label=Lamp][aria-pressed=true]').waitFor(staged);
  await p.waitForTimeout(2600);
  assert.ok(await bright(p)>40,'The lamp did not wake');
  assert.equal(await attr(p,'.library','data-photo'),null,'The photograph was there first');
});

test('the photograph stands in while the graphics card has dropped the room',async t=>{
  const p=await tab(t,'/#library',motion,chrome,noted);
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.evaluate(()=>{ window.card=document.querySelector('.library canvas').getContext('webgl2').getExtension('WEBGL_lose_context'); });
  const lose=()=>p.evaluate(()=>window.card.loseContext()), restore=()=>p.evaluate(()=>window.card.restoreContext());
  const open=p.locator('.open-book');
  // With a book open in front of the room.
  await p.mouse.click(...await spine(p,'the-craft-of-research-fifth-edition'));
  await open.waitFor(staged);
  await lose();
  await p.locator('.library[data-stage=still]').waitFor(staged);
  await p.keyboard.press('Escape');
  await open.waitFor({...staged,state:'detached'});
  await photographed(p);
  assert.ok(await p.locator('.night-pager').isHidden(),'The pager has nothing to turn');
  await p.locator('.shelf-list').waitFor(staged);
  await restore();
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await covered(p);
  assert.ok(await bright(p)>40,'The room did not come back');
  // On the way to another bookcase, and with a book on its way out.
  await p.locator('[data-step="1"]').click(slow);
  await lose();
  await photographed(p);
  await restore();
  await inView(p,'a-thousand-brains');
  await p.locator('[data-step="-1"]').click(slow);
  await p.mouse.click(...await spine(p,'the-craft-of-research-fifth-edition'));
  await lose();
  await photographed(p);
  await restore();
  await p.locator('.library[data-stage=ready]').waitFor(staged);
  await p.waitForTimeout(1500);
  assert.equal(await open.count(),0);
});

test('no WebGL leaves the photograph and the list',async t=>{
  const browser=await launch('--disable-webgl');
  try {
    const p=await tab(t,'/#library',motion,browser);
    await p.locator('.library[data-stage=still]').waitFor({timeout:20000});
    assert.ok(await p.locator('.night-still img').isVisible());
    assert.ok(await p.locator('.shelf-list summary').isVisible());
    assert.ok(await p.locator('.shelf-list a').count()>=103);
  } finally { await browser.close(); }
});

test('curriculum supports search, filters, clearing, publication status and anchors',async t=>{
  const p=await tab(t,'/#curriculum');
  const count=()=>p.locator('.course:visible').count();
  const toggle=p.locator('.expand-courses');
  assert.equal(await count(),6);
  await toggle.click();
  assert.equal(await count(),await p.locator('.course').count());
  assert.ok(await count() > 40);
  await p.locator('select[name=status]').selectOption('Audited');
  assert.equal(await count(),2);
  await p.locator('select[name=format]').selectOption('Online');
  assert.equal(await count(),0);
  assert.equal(await p.locator('.catalogue-footer [role=status]').innerText(),'No matches');
  await toggle.click();
  await p.locator('.find-course input').fill('cs   50');
  assert.equal(await count(),1);
  assert.equal(await attr(p,'#course-cs50','data-status'),'Coursework');
  await p.locator('#course-cs50 summary').press('Space');
  await visible(p,'#course-cs50[open]');
  await p.locator('.find-course input').fill('Automation');
  assert.equal(await count(),1);
  await p.locator('#course-automation summary').click();
  assert.equal(await p.locator('#course-automation li').count(),6);
  await p.locator('.find-course input').fill('nonsense');
  await p.evaluate(()=>{location.hash='#course-math-109';});
  await visible(p,'#course-math-109[open]');
  assert.equal(await p.locator('.find-course input').inputValue(),'');
  assert.equal(await p.locator('#course-math-109 .course-status').textContent(),'Audited');
  assert.equal(await p.locator('.course').filter({hasText:/libertarian/i}).count(),0);
});

test('follow each curated trail to the end and return to the index',async t=>{
  const p=await tab(t,'/#thoughts');
  const starters=await p.locator('.thoughts nav > a').evaluateAll(links=>links.map(a=>a.href));
  assert.equal(starters.length,4);
  for (const start of starters) {
    await p.goto(start);
    const id=new URL(start).searchParams.get('via');
    const pages=new Set();
    while(new URL(p.url()).searchParams.has('via')){
      assert.ok(!pages.has(p.url()) && pages.size<8);
      pages.add(p.url());
      const nav=p.locator('.trail-nav:visible');
      assert.equal(await nav.getAttribute('data-trail'),id);
      const next=nav.locator('div a').last();
      const target=await next.evaluate(a=>a.href);
      await next.click();
      await p.waitForURL(target);
    }
    assert.equal(new URL(p.url()).hash,'#thoughts');
    assert.equal(pages.size,id==='echolocation'?3:2);
  }
});

test('a compact trail shows the position and can go back one entry', async t=>{
  const p=await tab(t,'/archive/sona/?via=echolocation',{...phone,viewport:{width:320,height:640}});
  const nav=p.locator('.trail-nav:visible');
  assert.match(await nav.innerText(),/2 \/ 3/);
  assert.ok((await nav.boundingBox()).y < 100);
  for (const el of await nav.locator('div a').all()) {
    const {width,height}=await el.boundingBox();
    assert.ok(width>=44 && height>=44);
  }
  await nav.locator('[rel=prev]').tap();
  await p.waitForURL('**/archive/cogs-101a/?via=echolocation');
  await p.locator('.related a').tap();
  await p.waitForURL('**/archive/sona/?via=echolocation');
  await nav.locator('.exit-path').tap();
  await p.waitForURL('**/#thoughts');
});

test('cat frames align by keyboard or mouse, announce bounds and reset', async t=>{
  const p=await tab(t,'/archive/visual-attention/');
  const lower=p.locator('.lower');
  const value=()=>lower.getAttribute('aria-valuenow');
  assert.equal(await value(),'-2');
  await lower.press('Home');
  assert.equal(await value(),'-4');
  assert.equal(await attr(p,'[data-action=left]','aria-disabled'),'true');
  await lower.press('End');
  assert.equal(await value(),'4');
  await lower.press('ArrowLeft');
  assert.equal(await value(),'3');
  await p.locator('[data-action=align]').click();
  assert.equal(await value(),'0');
  await p.locator('[data-action=reset]').click();
  const {x,y,width,height}=await lower.boundingBox();
  await p.mouse.move(x+width*.28,y+height*.5);
  await p.mouse.down();
  await p.mouse.move(x+width*.53,y+height*.5,{steps:6});
  await p.mouse.up();
  assert.equal(await value(),'0');
  await visible(p,'.experiment[data-aligned]');
});

test('horizontal touch can move the lower film strip',async t=>{
  const p=await tab(t,'/archive/visual-attention/',phone);
  const lower=p.locator('.lower');
  await lower.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await lower.boundingBox();
  await swipe(p,[x+width*.14,y+height/2],[x+width*.81,y+height/2]);
  assert.equal(await lower.getAttribute('aria-valuenow'),'0');
  // Give Chrome time to finish the drag before starting a distinct tap.
  await p.waitForTimeout(400);
  await p.locator('[data-action=reset]').tap();
  assert.equal(await lower.getAttribute('aria-valuenow'),'-2');
  await p.locator('[data-action=right]').tap();
  assert.equal(await lower.getAttribute('aria-valuenow'),'-1');
});

test('sound only starts on request, stops, completes and respects reduced motion',async t=>{
  const p=await tab(t,'/archive/sona/',motion);
  const play=p.locator('.pulse button');
  const status=p.locator('.pulse [role=status]');
  const state=()=>attr(p,'.pulse .wave','visibility');
  assert.equal(await play.textContent(),'Play with sound');
  assert.equal(await state(),'hidden');
  await play.click();
  await p.waitForFunction(()=>document.querySelector('.pulse .wave').getAttribute('visibility')==='visible');
  assert.match(await status.textContent(),/Playing/);
  await play.click();
  assert.equal(await status.textContent(),'Stopped');
  await p.emulateMedia({reducedMotion:'reduce'});
  await play.press('Enter');
  await p.waitForTimeout(420);
  assert.equal(await state(),'hidden');
  await p.waitForFunction(()=>document.querySelector('.pulse [role=status]').textContent.includes('Finished'));
  assert.equal(await play.textContent(),'Play with sound');
});

test('the desktop header ends with the CV and stays on one row',async t=>{
  const p=await tab(t,'/',{viewport:{width:761,height:900}});
  const nav=p.locator('.primary a');
  assert.deepEqual(await nav.allTextContents(),['Archive','Research','Contact','CV']);
  const file=await p.request.get(base+await nav.last().getAttribute('href'));
  assert.equal(file.headers()['content-type'],'application/pdf');
  assert.equal((await file.body()).subarray(0,4).toString(),'%PDF');
  for (const path of ['/','/archive/sona/']) {
    await p.goto(base+path);
    const boxes=await nav.evaluateAll(list=>list.map(el=>el.getBoundingClientRect().toJSON()));
    assert.equal(new Set(boxes.map(b=>b.top)).size,1,path+' wraps the links');
    assert.ok(boxes.every(b=>b.height===44 && b.width>=24),path+' has a link that is hard to hit');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  }
});

test('contact includes the PDF, responsive cat, email fallback, colophon and return',async t=>{
  const p=await tab(t,'/#contact',phone);
  const email=await attr(p,'.email','href');
  assert.match(email,/^mailto:/);
  // Never write to the real system clipboard in a test.
  await p.evaluate(()=>{ Object.defineProperty(navigator.clipboard,'writeText',{value:async()=>{throw Error('Denied');}}); });
  await p.locator('.copy').click();
  assert.equal(await p.locator('.copy').textContent(),email.slice(7));
  // Tommy goes over a little further with each rub, then gets up again.
  // A tap while he moves waits for him to finish.
  await p.locator('.closing .cat.here').waitFor(staged);
  for (const [answer,action] of [['Purring.','rub'],['The belly, too.','roll'],['Again.','belly'],['','up']]) {
    await p.locator('.closing .cat').tap();
    await p.waitForFunction(([answer,action])=>document.querySelector('.landing').textContent===answer
      && document.querySelector('.closing .cat').dataset.frame?.startsWith(action),[answer,action],staged);
  }
  await p.locator('.colophon summary').tap();
  await visible(p,'.colophon[open] p');
  const file=await p.request.get(base+await attr(p,'.contact-line a[href$=pdf]','href'));
  assert.equal((await file.body()).subarray(0,4).toString(),'%PDF');
  await p.locator('.closing a[href="#top"]').tap();
  await p.waitForFunction(()=>scrollY===0);
});

test('printing gives dark words on white with nothing over them, also after scrolling',async t=>{
  const p=await tab(t,'/?subject=audiosweep',motion);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
  await p.emulateMedia({media:'print'});
  // The hero is neither pinned nor followed by the empty stretch it is pinned for.
  assert.equal(await p.locator('.opening').evaluate(el=>getComputedStyle(el).position),'static');
  assert.equal(await p.locator('.archive-intro').evaluate(el=>getComputedStyle(el).marginTop),'0px');
  for (const selector of ['.masthead p','.display-name','.introduction','.mind p','.closing a[href$=pdf]','.closing a[href*=github]'])
    assert.ok(await p.locator(selector).isVisible(),selector);
  assert.equal(await p.locator('canvas:visible,button:visible,input:visible,.cat:visible,.shelf-list:visible').count(),0);
  await p.locator('.email').scrollIntoViewIfNeeded();
  const covered=await p.locator('.email').evaluate(email=>{
    const {left,top,width,height}=email.getBoundingClientRect();
    return Array.from({length:60},(_,i)=>document.elementFromPoint(left+width*(i%20+.5)/20,top+height*(Math.floor(i/20)+.5)/3))
      .filter(hit=>!hit?.closest('.email')).length;
  });
  assert.equal(covered,0,'Something lies over the email address');
  for (const path of ['','archive/sona/','archive/visual-attention/','archive/cogs-189/','library/when-breath-becomes-air/']) {
    if (path) await p.goto(base+'/'+path);
    const pale=await p.evaluate(()=>{
      const light=color=>{ const [r,g,b]=color.match(/[\d.]+/g).map(Number); return (.2126*r+.7152*g+.0722*b)/255; };
      const solid=el=>{ for (;el;el=el.parentElement) { const {backgroundColor}=getComputedStyle(el); if (backgroundColor!=='rgba(0, 0, 0, 0)') return light(backgroundColor); } return 1; };
      const words=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT), found=[];
      while (words.nextNode()) {
        const el=words.currentNode.parentElement;
        if (!words.currentNode.data.trim() || el.closest('.sr-only') || !el.checkVisibility({opacityProperty:true,visibilityProperty:true})) continue;
        const style=getComputedStyle(el);
        if (light(el.closest('svg') ? style.fill : style.color)>.4 || solid(el)<.9) found.push(words.currentNode.data.trim());
      }
      return found;
    });
    assert.deepEqual(pale,[],'Pale words or a dark ground on /'+path);
  }
});

test('no script still exposes the work, book, courses, topics, menu and links',async t=>{
  const p=await tab(t,'/',{ ...phone,javaScriptEnabled:false });
  assert.ok(await p.locator('.sculpture canvas').isHidden());
  assert.ok(await p.locator('.night-still img').isVisible());
  assert.ok(await p.locator('.night-view').isHidden());
  assert.ok(await p.locator('.shelf-list a').count()>=103);
  await p.locator('.shelf-list summary').click();
  await visible(p,'.shelf-list a');
  assert.ok(await p.locator('.course:visible').count()>40);
  await p.locator('.menu summary').click();
  await visible(p,'.menu[open] nav');
  await p.locator('.menu summary').click();
  await p.locator('.subject[data-id=attention] .subject-name').click();
  await p.waitForURL('**/archive/visual-attention/');
  await visible(p,'.related a');
  assert.ok(await p.locator('.sync-controls').isHidden());
  await p.goBack();
  await p.locator('#course-cogs-107b summary').click();
  await p.locator('#course-cogs-107b .course-more a').click();
  await p.waitForURL('**/library/when-breath-becomes-air/');
  await visible(p,'.cover img');
});

// Record the state of the sheet with the time of each change.
const watchLeaf = page => page.addInitScript(() => {
  window.leafLog = [];
  new MutationObserver(list => list.forEach(({target}) => window.leafLog.push([target.dataset.leaf, performance.now()])))
    .observe(document, {subtree:true, attributes:true, attributeFilter:['data-leaf']});
});
const leafStates = p => p.evaluate(() => window.leafLog.map(([state]) => state));

test('the sheets leave once past the threshold, one waits for its place and lands, and scrolling stays free', async t => {
  for (const options of [{}, phone]) {
    const p = await tab(t, '/?subject=audiosweep', {...options, ...motion}, chrome, async page => {
      await watchGL(page);
      await watchLeaf(page);
    });
    await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
    await p.locator('.turn[data-leaf=waiting]').waitFor({state:'attached'});
    const size = await p.evaluate(() => [innerWidth, document.documentElement.scrollHeight]);
    await p.evaluate(() => scrollTo(0, innerHeight * .3));
    await p.waitForTimeout(400);
    assert.equal(await attr(p,'.turn','data-leaf'),'waiting','The scroll-driven fan comes first');
    await p.evaluate(() => scrollTo(0, innerHeight * .5));
    await p.locator('.turn[data-leaf=falling]').waitFor({state:'attached'});
    // Native scrolling keeps working and the page keeps its size.
    const goal = await p.evaluate(() => { scrollTo(0, innerHeight * .62); return innerHeight * .62; });
    assert.ok(Math.abs(await p.evaluate(() => scrollY) - goal) < 2);
    assert.deepEqual(await p.evaluate(() => [innerWidth, document.documentElement.scrollHeight]), size);
    // The loose sheet hangs in the air until its place on the page is in view.
    await p.waitForTimeout(2600);
    assert.equal(await attr(p,'.turn','data-leaf'),'falling','The sheet waits for its place');
    const arrived = await p.evaluate(() => {
      const top = document.querySelector('.leaf').getBoundingClientRect().top;
      scrollBy({top:top - innerHeight * .5, behavior:'instant'});
      return performance.now();
    });
    await p.locator('.turn[data-leaf=landed]').waitFor({state:'attached'});
    const log = await p.evaluate(() => window.leafLog);
    // A software-rendered frame can straddle the end of the fall.
    const took = log.find(([state]) => state === 'landed')[1] - arrived;
    assert.ok(took < 2000 + 450, 'fall took ' + took);
    await p.waitForFunction(() => !document.querySelector('.falling-leaf,.leaf-shade,[data-cascade]'));
    assert.equal(await p.locator('.leaf').evaluate(el => getComputedStyle(el).opacity),'1');
    await rest(p);
    // Small steps back and forth gather the brain but never replay the fall.
    for (const y of [.35,.6,.4,.7]) {
      await p.evaluate(y => scrollTo(0, innerHeight * y), y);
      await p.waitForTimeout(500);
    }
    await p.waitForFunction(() => !document.querySelector('[data-cascade]'));
    assert.deepEqual(await leafStates(p),['waiting','falling','landed']);
    await rest(p);
  }
});

test('the hanging sheet stops drawing when nobody scrolls, then goes home or falls as before', async t => {
  const p = await tab(t, '/?subject=audiosweep', motion, chrome, async page => {
    await watchGL(page);
    await watchLeaf(page);
  });
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  const hang = async () => {
    await p.locator('.turn[data-leaf=waiting]').waitFor({state:'attached'});
    await p.evaluate(() => scrollTo(0, innerHeight * .6));
    await p.locator('.turn[data-leaf=falling]').waitFor({state:'attached'});
    // The hero's own scroll is over here, its place is still below.
    await p.evaluate(() => scrollTo(0, innerHeight * 1.2));
    await rest(p);
    assert.equal(await attr(p,'.turn','data-leaf'),'falling','It rests in the air');
  };
  const settled = () => p.waitForFunction(() => !document.querySelector('.falling-leaf,.leaf-shade,[data-cascade]'));
  await hang();
  // A small scroll moves it again, then it comes to rest again.
  const still = await draws(p);
  await p.evaluate(() => scrollBy({top:20, behavior:'instant'}));
  await p.waitForFunction(n => window.renderCount > n + 20, still);
  await rest(p);
  await p.evaluate(() => scrollTo(0, innerHeight * .3));
  await settled();
  assert.deepEqual(await leafStates(p),['waiting','falling','waiting']);
  await rest(p);
  await hang();
  // Longer than a whole fall. None of it may count as time in flight.
  await p.waitForTimeout(2200);
  const arrived = await p.evaluate(() => {
    const top = document.querySelector('.leaf').getBoundingClientRect().top;
    scrollBy({top:top - innerHeight * .5, behavior:'instant'});
    return performance.now();
  });
  await p.locator('.turn[data-leaf=landed]').waitFor({state:'attached'});
  const took = (await p.evaluate(() => window.leafLog)).at(-1)[1] - arrived;
  assert.ok(took > 1300 && took < 2000 + 450, 'fall took ' + took);
  await settled();
  await rest(p);
});

test('a fast scroll still shows the brain coming apart', async t => {
  const p = await tab(t, '/?subject=audiosweep', motion);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  await p.locator('.turn[data-leaf=waiting]').waitFor({state:'attached'});
  await p.evaluate(() => {
    window.apart = 0;
    let last = performance.now();
    requestAnimationFrame(function look(now) {
      const hero = document.elementFromPoint(innerWidth / 2, innerHeight / 4)?.closest('.opening');
      if (hero?.dataset.cascade === 'leaving') window.apart += now - last;
      last = now;
      requestAnimationFrame(look);
    });
  });
  const input = await p.context().newCDPSession(p);
  await input.send('Input.synthesizeScrollGesture',{x:720,y:450,yDistance:-1100,speed:3000,gestureSourceType:'mouse'});
  await p.waitForTimeout(1800);
  const apart = await p.evaluate(() => window.apart);
  assert.ok(apart > 1000, 'The brain was seen coming apart for ' + apart + ' ms');
});

test('anchors, a restored scroll and still editions show the sheet at rest', async t => {
  const p = await tab(t, '/?subject=audiosweep', motion, chrome, watchLeaf);
  await p.locator('.turn[data-leaf=waiting]').waitFor({state:'attached', timeout:22000});
  await p.evaluate(() => { location.hash = 'archive'; });
  await p.locator('.turn[data-leaf=landed]').waitFor({state:'attached'});
  assert.deepEqual(await leafStates(p),['waiting','landed']);
  assert.equal(await p.locator('.falling-leaf').count(),0);
  // Tabbing back to a link under the page brings the introduction into view.
  await p.locator('.index-list a').first().focus();
  await p.keyboard.press('Shift+Tab');
  assert.ok(await p.locator('.opening :focus').count());
  await p.waitForFunction(() => scrollY === 0);
  await p.evaluate(() => scrollTo(0, innerHeight * 1.05));
  await p.reload();
  await p.waitForFunction(() => scrollY > innerHeight);
  assert.equal(await p.locator('.leaf').evaluate(el => getComputedStyle(el).opacity),'1');
  for (const options of [{}, {javaScriptEnabled:false}]) {
    const still = options.javaScriptEnabled === false
      ? await (await chrome.newContext({...desktop, ...options})).newPage() : await tab(t, '/', options);
    if (options.javaScriptEnabled === false) { await still.goto(base); t.after(() => still.context().close()); }
    const leaf = still.locator('.leaf');
    await leaf.scrollIntoViewIfNeeded();
    assert.ok(await leaf.isVisible());
    assert.equal(await leaf.count(),1);
    assert.match(await leaf.innerText(),/Utak\s*\/\s*Brain/);
    assert.equal(await still.locator('.turn').getAttribute('data-leaf'),null);
    assert.equal(await still.locator('.falling-leaf').count(),0);
  }
});

test('a hero that goes still further down the page never moves what is being read', async t => {
  // Do without scroll anchoring, which hides the jump in Chrome.
  const loose = page => page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
    document.documentElement.style.overflowAnchor = 'none';
  }));
  const place = p => p.locator('#currently').evaluate(el => Math.round(el.getBoundingClientRect().top + scrollY));
  const up = async (p, distance) => {
    await p.mouse.move(720, 450);
    await p.mouse.wheel(0, -distance);
  };
  for (const where of ['falling','landed']) {
    const p = await tab(t, '/?subject=audiosweep', motion, chrome, loose);
    await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
    await p.locator('.turn[data-leaf=waiting]').waitFor({state:'attached'});
    await p.evaluate(where => scrollTo(0, where === 'falling' ? innerHeight * .62
      : document.querySelector('#currently').offsetTop), where);
    await p.locator('.turn[data-leaf='+where+']').waitFor({state:'attached'});
    const before = await place(p);
    await p.locator('.sculpture canvas').evaluate(el => el.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
    await p.locator('[data-renderer=still] picture').waitFor({state:'attached'});
    assert.equal(await place(p), before, where);
    assert.equal(await p.locator('.falling-leaf,.leaf-shade,[data-cascade],[data-leaf]').count(),0);
    assert.equal(await p.locator('.leaf').evaluate(el => getComputedStyle(el).opacity),'1');
    await p.close();
  }
  // Motion allowed again: the sculpture returns without its extra scroll.
  const p = await tab(t, '/#currently', motion, chrome, loose);
  await p.waitForFunction(() => scrollY);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.locator('.turn[data-still]').waitFor({state:'attached'});
  await p.emulateMedia({reducedMotion:'no-preference'});
  const before = await place(p);
  await up(p, 2000);
  await p.locator('[data-renderer=three] canvas').waitFor({timeout:22000});
  assert.equal(await place(p), before);
  await p.close();
  const browser = await launch('--disable-webgl');
  try {
    const still = await tab(t, '/#archive', motion, browser, loose);
    await still.waitForFunction(() => scrollY);
    const before = await place(still);
    await up(still, 450);
    await still.locator('[data-renderer=still] picture').waitFor({state:'attached'});
    assert.equal(await place(still), before);
    // From the top the page is short, as nothing further down has been read.
    const top = await tab(t, '/', motion, browser);
    await top.locator('.turn[data-still]').waitFor({state:'attached'});
  } finally { await browser.close(); }
});

test('forced colors keep the introduction out of the archive and the drawing on its sheet', async t => {
  for (const options of [{colorScheme:'light'}, {...phone, colorScheme:'dark'}]) {
    const p = await tab(t, '/#archive', {...options, ...motion, forcedColors:'active'});
    await p.locator('.opening[data-renderer]').waitFor(staged);
    await p.locator('.turn[data-leaf=waiting]').waitFor({state:'detached'});
    const [clip, drawing] = await p.evaluate(() => {
      const page = document.querySelector('.archive-intro').getBoundingClientRect();
      const top = Math.max(0, Math.ceil(document.querySelector('.paper-edge').getBoundingClientRect().bottom));
      const {x, y, width, height} = document.querySelector('.leaf img').getBoundingClientRect();
      return [{x:0, y:top, width:innerWidth, height:Math.floor(Math.min(innerHeight, page.bottom)) - top}, {x, y, width, height}];
    });
    assert.ok(clip.height > 300);
    // The page looks the same whether or not anything lies underneath it.
    // Chrome may draw the slanted sheet again, a shade or two apart.
    const pixels = async () => sharp(await p.screenshot({clip})).raw().toBuffer();
    const over = await pixels();
    await p.locator('.opening').evaluate(el => { el.style.visibility = 'hidden'; });
    const alone = await pixels();
    assert.ok(over.every((v, i) => Math.abs(v - alone[i]) < 9), 'The introduction shows through the archive');
    // The sheet keeps its own paper, or the pencil is dark on dark.
    const {channels} = await sharp(await p.screenshot({clip:drawing})).stats();
    assert.ok(channels[1].mean > 120, 'The drawing has no paper');
  }
});

test('a phone fetches only its own paper, and the end of the entrance moves nothing', async t => {
  const p = await tab(t, '/', {...phone,...motion}, chrome, page => page.addInitScript(() => {
    window.moved = 0;
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.moved += entry.value;
    }).observe({ type:'layout-shift', buffered:true });
  }));
  await p.locator('.opening[data-renderer=three]').waitFor({timeout:30000});
  await p.waitForFunction(() => !document.documentElement.dataset.assembly, null, {timeout:30000});
  await p.waitForTimeout(600);
  const files = (await js3d(p)).filter(url => url.includes('relief')).map(url => url.split('/').at(-1));
  assert.deepEqual([...new Set(files)].filter(name => name.endsWith('.bin')), ['relief-small.bin']);
  const moved = await p.evaluate(() => window.moved);
  assert.ok(moved < .05, 'layout shift of ' + moved);
});

test('nothing holds up the first paint, and the page lists every module it starts with', async t => {
  for (const path of ['/','/archive/sona/','/library/immune/']) {
    const p = await tab(t, path);
    const { sheets, late } = await p.evaluate(() => {
      const listed = new Set([...document.querySelectorAll('link[rel=modulepreload],script[type=module]')].map(e => e.href || e.src));
      return {
        sheets: [...document.querySelectorAll('link[rel=stylesheet]:not([media=print])')].length,
        // Before the room or the brain asks for anything, all scripts were in the page.
        late: performance.getEntriesByType('resource').filter(e => e.initiatorType === 'other' && /\.js$/.test(e.name) && !listed.has(e.name)).map(e => e.name),
      };
    });
    assert.equal(sheets, 0, path);
    assert.deepEqual(late, [], path);
  }
});
