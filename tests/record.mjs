// Offline capture of the production build. Drive the browser clock to sample
// consistent frame times even on a machine running WebGL in software.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { serve } from './serve.mjs';

const {base, close} = await serve();
const detail = process.argv.includes('--detail');
const phone = process.argv.includes('--phone');
const arrival = process.argv.includes('--arrival');
const fps = 30;
const [width,height] = phone ? [390,844] : detail ? [1586,992] : [1440,900];
const clip = detail ? {x:688,y:368,width:720,height:480} : undefined;
const name = arrival ? (phone ? 'paper-assembly-phone' : 'paper-assembly') :
  phone ? 'paper-phone' : detail ? 'paper-detail' : 'paper-motion';
const review = '.impeccable/review/';
await mkdir(review,{recursive:true});
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
let encoder;
try {
  const page = await browser.newPage({viewport:{width,height}, isMobile:phone, hasTouch:phone,
    deviceScaleFactor:detail||phone?2:1});
  page.on('pageerror',console.error);
  const start = Date.UTC(2026,11,17,0,0,0);
  await page.clock.install({time:new Date(start)});
  await page.clock.pauseAt(new Date(start + 2000));
  await page.goto(base + (arrival ? '/' : '/?subject=audiosweep'));
  await page.evaluate(()=>document.fonts.ready);
  for (let tries=0; tries<160 && !await page.locator('[data-renderer=three]').count(); tries++) {
    await page.clock.runFor(20);
    await page.waitForTimeout(30);
  }
  await page.locator('[data-renderer=three] canvas').waitFor({timeout:3000});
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
  if (!phone && !arrival) await showPointer();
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
  const sequence = detail ? [
    [0.28,1414,734],[1.25,1186,685],[2.5,1170,590],[3.65,1202,672],
    [4.14,1200,674],[5.22,1088,521],[6.23,1132,516],[7.17,971,719],
    [8.33,929,721],[9.06,878,853],
  ] : [
    [2.4,102,401],[3.13,122,742],[4.54,1342,748],[5.24,1355,366],
    [6.04,1076,552],[7.04,1088,614],[7.84,1100,535],[8.5,818,485],
    [9.12,748,245],[10.28,739,253],[10.9,838,482],[11.66,842,479],
    [12.46,510,302],[13.6,508,308],[14.3,659,461],[15.05,835,475],
    [15.84,970,265],[16.65,1013,299],[17,1013,299],
    [19.3,1013,299],[19.94,668,642],[20,668,642],[20.92,978,642],[22,978,642],
  ];
  const position = time => {
    const end = sequence.findIndex(s=>s[0] > time);
    if (end < 1) return;
    const a = sequence[end-1], b = sequence[end];
    const t = .5-.5*Math.cos(Math.PI*(time-a[0])/(b[0]-a[0]));
    return [a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
  };
  encoder = spawn('ffmpeg', ['-hide_banner','-loglevel','error','-y','-f','image2pipe',
    '-framerate',String(fps),'-vcodec','png','-i','pipe:0','-an','-pix_fmt','yuv420p',
    '-c:v','libx264','-threads','3','-preset','medium','-crf','16','-movflags','+faststart',review+name+'.mp4'],
    {stdio:['pipe','ignore','inherit'], windowsHide:true});
  const done = once(encoder,'exit');
  const frames = Number(process.argv.slice(2).find(arg=>/^\d+$/.test(arg)) || (arrival ? 4 : phone ? 7 : detail ? 10 : 22)*fps);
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
      if (phone) await page.touchscreen.tap(214,362);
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
  for (let i=0;i<frames;i++) {
    if (!arrival) await interact(i);
    const tick = arrival ? i : i+1;
    if (tick) await page.clock.runFor(Math.round(1000*tick/fps)-Math.round(1000*(tick-1)/fps));
    const stem = arrival ? name+'-' : phone ? 'phone-' : detail ? 'detail-' : 'frame-';
    const sample=i%15===0 || (!arrival && !detail && i>click && i<drag && i%3===0);
    const png = await page.screenshot({clip,path:sample ? review+stem+i+'.png' : undefined});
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
