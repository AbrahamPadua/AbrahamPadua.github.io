// Offline capture of the production build. Drive the browser clock to sample
// consistent frame times even on a machine running WebGL in software.
import { launch } from './chrome.mjs';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { serve } from './serve.mjs';

const {base, close} = await serve();
const detail = process.argv.includes('--detail');
const phone = process.argv.includes('--phone');
const arrival = process.argv.includes('--arrival');
const returning = process.argv.includes('--return');
const pulling = process.argv.includes('--pull');
const selected = process.argv.find(arg=>arg.startsWith('--bookmark='))?.split('=')[1];
const sheets = {
  audiosweep:[418,343,'honors-thesis'],
  music:[731,260,'brain-dj'],
  attention:[1048,282,'visual-attention'],
};
if (selected && !sheets[selected]) throw Error('Unknown bookmark');
const fps = 30;
const [width,height] = phone ? [390,844] : detail ? [1586,992] : [1440,900];
const clip = detail ? {x:620,y:498,width:720,height:480} : undefined;
const name = selected ? 'paper-'+selected : pulling ? 'paper-pull' :
  returning ? 'paper-return' : arrival ? (phone ? 'paper-assembly-phone' : 'paper-assembly') :
  phone ? 'paper-phone' : detail ? 'paper-detail' : 'paper-motion';
const review = '.impeccable/review/';
await mkdir(review,{recursive:true});
const browser = await launch('--enable-unsafe-swiftshader');
let encoder;
try {
  const page = await browser.newPage({viewport:{width,height}, isMobile:phone, hasTouch:phone,
    deviceScaleFactor:detail||phone?2:1});
  page.on('pageerror',console.error);
  const start = Date.UTC(2026,11,17,0,0,0);
  await page.clock.install({time:new Date(start)});
  await page.clock.pauseAt(new Date(start + 2000));
  // The navigation fade is native CSS and has its own clock. Pause it
  // at navigation to sample the live view-transition, then let GSAP roll.
  if (returning) await page.addInitScript(() => {
    window.addEventListener('pagereveal', event => event.viewTransition?.ready.then(() => {
      for (const a of document.getAnimations()) {
        if (a.animationName==='leave-article' || a.animationName==='wait-binding') {
          a.pause();
          a.currentTime=0;
        }
      }
    }));
  });
  await page.goto(base + (returning ? '/archive/visual-attention/' : arrival ? '/' : '/?subject=audiosweep'));
  await page.evaluate(()=>document.fonts.ready);
  const leadFrames=[];
  if (arrival) {
    // Sample the real CSS animations with a fixed hover duration. Let the
    // renderer trigger the exit, then sample the bookmark at the handoff.
    await page.addStyleTag({content:'.entry-note,.note-air,.hw-piece,.arrival-tip{animation-play-state:paused !important}'});
    const note=page.locator('.entry-note');
    const sampleNote=async (count,offset)=>{
      for (let i=0;i<count;i++) {
        await note.evaluate((el,[time,total])=>{
          el.getAnimations()[0].currentTime=time;
          for (const a of el.querySelector('.note-air').getAnimations()) {
            a.currentTime=a.animationName==='note-release' ? time : total;
          }
          for (const panel of el.querySelectorAll('.note-updraft,.note-panel')) {
            for (const a of panel.getAnimations()) {
              a.pause();
              a.currentTime=el.hasAttribute('data-leaving') ? time : total;
            }
          }
          // Hold the final readable frame until we have sampled the updraft.
          if (!el.hasAttribute('data-leaving')) {
            for (const stroke of el.querySelectorAll('.hw-piece')) {
              const a=stroke.getAnimations()[0];
              a.currentTime=Math.min(total,a.effect.getComputedTiming().endTime-.01);
            }
          }
          const tip=el.nextElementSibling.getAnimations()[0];
          if (tip) tip.currentTime=time;
        },[1000*i/fps,1000*(offset+i)/fps]);
        leadFrames.push(await page.screenshot());
        if (!offset) await page.clock.runFor(33);
      }
    };
    const hold=Math.round(6.2*fps);
    await sampleNote(hold,0);
    await note.evaluate(el=>{
      for (const stroke of el.querySelectorAll('.hw-piece')) stroke.getAnimations()[0].finish();
    });
    for (let i=0;i<300 && !await page.locator('.entry-note[data-leaving]').count();i++){
      await page.clock.runFor(16);
      await page.waitForTimeout(70);
    }
    await page.locator('.entry-note[data-leaving]').waitFor({timeout:3000});
    await sampleNote(24,hold);
    await note.evaluate(el=>el.getAnimations()[0].finish());
  }
  for (let tries=0; !returning && tries<160 && !await page.locator('[data-renderer=three]').count(); tries++) {
    await page.clock.runFor(20);
    await page.waitForTimeout(30);
  }
  if (!returning) await page.locator('[data-renderer=three] canvas').waitFor({timeout:3000});
  // Browser screenshots normally leave out the OS cursor. This witness
  // follows the test mouse, is inert and is never included in the site.
  const showPointer = () => page.evaluate((detail) => {
    const arrow = document.createElement('div');
    arrow.style.cssText='position:fixed;top:0;left:0;width:20px;height:25px;pointer-events:none;z-index:10000;display:none';
    if (detail) arrow.style.width='12px';
    arrow.innerHTML='<svg viewBox="0 0 20 25"><path d="M1 1L1 20L6.5 15L10.5 24L14 22L10 14L18 14Z" fill="white" stroke="black" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.append(arrow);
    window.addEventListener('pointermove',e=>{
      arrow.style.display='block';
      arrow.style.transform='translate('+e.clientX+'px,'+e.clientY+'px)';
    });
  },detail);
  if (!phone && !arrival && !returning) await showPointer();
  if (arrival && !await page.locator('html[data-assembly=flying]').count()) throw Error('No assembly');
  const touch = phone && !arrival && await page.context().newCDPSession(page);
  async function dragFilm(i) {
    const n = i-5*fps;
    const type = n===0 ? 'touchStart' : n===30 ? 'touchEnd' : 'touchMove';
    const x = 78 + 116 * (1-Math.cos(Math.PI*n/29));
    await touch.send('Input.dispatchTouchEvent',{type,touchPoints:n===30?[]:[{x,y:484}]});
  }
  // Cross the margins, settle into the fan, leave two previews on plain
  // paper, then follow the contact print and drag the lower film into sync.
  const sequence = pulling ? [
    [0,1265,623],[.42,734,502],[.57,734,502],[1.03,1072,447],
    [1.28,1093,486],[1.63,1068,520],[1.76,1068,520],
    [2.4,1001,735],[2.66,1001,735],[3.07,1118,852],
    [3.24,1146,841],[3.46,1146,841],[4.16,907,384],
    [4.98,937,384],[5.45,692,500],[5.83,648,474],
    [6.1,648,474],[6.86,546,660],[7.46,546,660],
  ] : detail ? [
    [0.28,1323,853],[1.25,1102,805],[2.5,1087,713],[3.65,1118,793],
    [4.14,1116,795],[5.22,1007,647],[6.23,1050,642],[7.17,894,838],
    [8.33,853,840],[9.06,804,968],
  ] : [
    [2.4,57,517],[3.13,76,848],[4.54,1258,853],[5.24,1270,483],
    [6.04,1000,663],[7.04,1012,724],[7.84,1023,647],[8.5,750,599],
    [9.12,682,366],[10.28,674,374],[10.9,769,596],[11.66,773,593],
    [12.46,452,421],[13.6,450,427],[14.3,596,575],[15.05,767,589],
    [15.84,897,386],[16.65,939,418],[17,939,418],
    [19.3,1013,299],[19.94,668,642],[20,668,642],[20.92,978,642],[22,978,642],
  ];
  const position = time => {
    const end = sequence.findIndex(s=>s[0] > time);
    if (end < 1) return;
    const a = sequence[end-1], b = sequence[end];
    const t = .5-.5*Math.cos(Math.PI*(time-a[0])/(b[0]-a[0]));
    return [a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
  };
  if (returning) {
    await page.clock.runFor(50);
    await page.waitForTimeout(260);
  }
  const article = returning ? await page.screenshot({ timeout:60000 }) : undefined;
  encoder = spawn('ffmpeg', ['-hide_banner','-loglevel','error','-y','-f','image2pipe',
    '-framerate',String(fps),'-vcodec','png','-i','pipe:0','-an','-pix_fmt','yuv420p',
    '-c:v','libx264','-threads','3','-preset','medium','-crf','16','-movflags','+faststart',review+name+'.mp4'],
    {stdio:['pipe','ignore','inherit'], windowsHide:true});
  const done = once(encoder,'exit');
  const duration=selected ? 4.1 : pulling ? 7.45 : returning ? 3 : arrival ? 11 : phone ? 7 : detail ? 10 : 22;
  const frames = Number(process.argv.slice(2).find(arg=>/^\d+$/.test(arg)) || Math.round(duration*fps));
  const plate = selected && await page.locator('.sculpture').boundingBox();
  async function bookmark(i) {
    const [u,v,slug]=sheets[selected];
    if (i===4) await page.mouse.move(plate.x+plate.width*u/1586,plate.y+plate.height*v/992);
    if (i!==32) return;
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForURL('**/archive/'+slug+'/');
    await page.evaluate(()=>document.fonts.ready);
    await page.locator('[data-unfolding=paper]').waitFor({timeout:15000});
  }
  async function pull(i) {
    const pos=position(i/fps);
    if(pos) await page.mouse.move(...pos);
    if([17,80,149].includes(i)) await page.mouse.down();
    if([49,98,180].includes(i)) {
      const id=await page.locator('.opening').getAttribute('data-pulling');
      if(!id || (i===180 && id!=='183')) throw Error('Unexpected grab on frame '+i+': '+id);
      console.log('Lifted leaf',id);
      await page.mouse.up();
    }
  }
  const click = (phone ? 2 : 17)*fps, drag = click + Math.round(2.3*fps);
  async function interact(i) {
    const time=i/fps, mouse=!phone && position(time);
    if (phone && i===fps) {
      const target=await page.locator('[data-id=attention] .subject-name').boundingBox();
      await page.touchscreen.tap(target.x+target.width/2,target.y+target.height/2);
    }
    if (!detail && !phone && i===drag) await showPointer();
    if (mouse && (detail || i<=click || i>=drag)) await page.mouse.move(...mouse);
    if (!detail && i===click) {
      if (phone) await page.touchscreen.tap(212,326);
      else { await page.mouse.down(); await page.mouse.up(); }
      await page.waitForURL('**/archive/visual-attention/',{timeout:8000});
      await page.evaluate(()=>document.fonts.ready);
      // The destination uses the same Three.js geometry as the hero.
      // Leave the virtual clock stopped while its assets are decoding.
      for(let tries=0; tries<200; tries++) {
        if (await page.locator('[data-unfolding=paper] canvas.unfolding').count()) break;
        await page.waitForTimeout(40);
      }
      if (!await page.locator('canvas.unfolding').count()) throw Error('No live paper');
    }
    if (phone && i>=5*fps && i<=6*fps) await dragFilm(i);
    if (!detail && i===20*fps) await page.mouse.down();
    if (!detail && i===(phone ? 6*fps : Math.round(20.92*fps))) {
      if (!phone) await page.mouse.up();
      if (!await page.locator('.experiment[data-aligned]').count()) throw Error('Film did not align');
    }
  }
  const returnAt=12, foldAt=returnAt+8;
  for (let i=0;i<frames;i++) {
    if (returning && i===returnAt) {
      await page.locator('.return').evaluate(a=>a.click());
      await page.waitForURL('**/?subject=attention');
      await page.evaluate(()=>document.fonts.ready);
      // The transition pseudo-elements use the compositor clock. Wait on
      // the host so the page clock remains at the first article frame.
      for (let tries=0;tries<120;tries++) {
        if (await page.locator('[data-refolding=prepare] canvas.refolding').count()) break;
        await page.waitForTimeout(40);
      }
    }
    if (returning && i>=returnAt && i<=foldAt) {
      await page.evaluate(ms=>{
        const animation=document.getAnimations().find(a=>a.animationName==='leave-article');
        if (!animation) throw Error('Missing browser fade');
        if (ms>=240) animation.finish();
        else animation.currentTime=ms;
      }, (i-returnAt)*1000/fps);
      if (i===foldAt) await page.locator('[data-refolding=paper]').waitFor();
    }
    if (pulling) await pull(i);
    else if (selected) await bookmark(i);
    else if (!arrival && !returning) await interact(i);
    const tick = returning ? i-foldAt : arrival ? i-leadFrames.length : i+1;
    if (tick>0) await page.clock.runFor(Math.round(1000*tick/fps)-Math.round(1000*(tick-1)/fps));
    const stem = arrival || returning || pulling || selected ? name+'-' : phone ? 'phone-' : detail ? 'detail-' : 'frame-';
    const sample=i%15===0 || (!arrival && !detail && i>click && i<drag && i%3===0);
    const still = returning && i<returnAt ? article : leadFrames[i];
    const png = still ?? await page.screenshot({clip,timeout:60000,path:sample ? review+stem+i+'.png' : undefined});
    if (!encoder.stdin.write(png)) await once(encoder.stdin,'drain');
    if (i%60===0) console.log('Sampled frame',i);
  }
  encoder.stdin.end();
  const [code] = await done;
  if (code) throw Error('ffmpeg returned '+code);
  console.log('Encoded',frames,'frames');
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser.close(); close();
}
