// Offline capture of the production build. Drive the browser clock to sample
// consistent frame times even on a machine running WebGL in software.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { serve } from './serve.mjs';

const {base, close} = await serve();
const detail = process.argv.includes('--detail');
const fps = 30, width = detail ? 1586 : 1440, height = detail ? 992 : 900;
const clip = detail ? {x:688,y:368,width:720,height:480} : undefined;
const name = detail ? 'paper-detail' : 'paper-motion';
const review = '.impeccable/review/';
await mkdir(review,{recursive:true});
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader','--disable-background-networking']});
let encoder;
try {
  const page = await browser.newPage({viewport:{width,height}, deviceScaleFactor:detail?2:1});
  page.on('pageerror',console.error);
  const start = Date.UTC(2026,11,17,0,0,0);
  await page.clock.install({time:new Date(start)});
  await page.clock.pauseAt(new Date(start + 2000));
  await page.goto(base + '/');
  await page.evaluate(()=>document.fonts.ready);
  for (let tries=0; tries<160 && !await page.locator('[data-renderer=three]').count(); tries++) {
    await page.clock.runFor(20);
    await page.waitForTimeout(30);
  }
  await page.locator('[data-renderer=three] canvas').waitFor({timeout:3000});
  // Browser screenshots normally leave out the OS cursor. This witness
  // follows the test mouse, is inert and is never included in the site.
  await page.evaluate((detail) => {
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
  if (detail) await page.clock.runFor(3600);
  // Keep the first stop inside the cerebellar fan and traverse it along
  // the normal of the paper before visiting the three illustrated spreads.
  const sequence = detail ? [
    [0.28,1414,734],[1.25,1186,685],[2.5,1170,590],[3.65,1202,672],
    [4.14,1200,674],[5.22,1088,521],[6.23,1132,516],[7.17,971,719],
    [8.33,929,721],[9.06,878,853],
  ] : [
    [2.37,1350,660],[3.15,1078,552],[4.3,1088,614],[5.15,1100,535],
    [6.18,663,407],[7.1,614,403],[7.93,509,302],[9.33,511,301],
    [10.05,748,245],[11.42,748,246],[12.25,1012,265],[13.9,1012,266],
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
  const frames = Number(process.argv.slice(2).find(arg=>/^\d+$/.test(arg)) || (detail ? 10 : 15.6)*fps);
  for (let i=0;i<frames;i++) {
    const time=i/fps, mouse=position(time);
    if (mouse) await page.mouse.move(...mouse);
    if (!detail && i===13.8*fps) {
      await page.mouse.down(); await page.mouse.up();
      await page.waitForURL('**/archive/visual-attention/',{timeout:4000});
      await page.evaluate(()=>document.fonts.ready);
    }
    await page.clock.runFor(Math.round(1000*(i+1)/fps)-Math.round(1000*i/fps));
    const stem = detail ? 'detail-' : 'frame-';
    const png = await page.screenshot({clip,path:i%15===0 ? review+stem+i+'.png' : undefined});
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
