import { launch } from './chrome.mjs';
import { AxeBuilder } from '@axe-core/playwright';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { serve } from './serve.mjs';

const { base, close } = await serve();
const browser = await launch();
const out = '.impeccable/review/';
await mkdir(out, { recursive: true });
const report = { engine: browser.version(), pages: [], links: 0, issues: [] };
const issue = (...info) => report.issues.push(info);
const links = new Set(), anchors = new Map();
const widths = [320, 375, 390, 430, 540, 760, 768, 820, 1024, 1280, 1440, 1920];
const files = (await readdir('dist',{ recursive:true })).filter(p => p.endsWith('.html'));
// A page that only sends the reader on has nothing to check.
const moved = await Promise.all(files.map(async p => (await readFile('dist/'+p,'utf8')).includes('http-equiv="refresh"')));
const routes = files.filter((_, i) => !moved[i])
  .map(p => '/' + p.replaceAll('\\','/').replace(/index\.html$/, '')).sort();
const views = new Set(routes);

try {
  const context = await browser.newContext({ reducedMotion:'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => issue('script error',page.url(),e.message));
  page.on('console', m => { if (['error','warning'].includes(m.type())) issue('console',page.url(),m.text().slice(0,200)); });
  page.on('response', r => { if (r.status() >= 400) issue('network',r.status(),r.url()); });
  for (const route of views) {
    await page.setViewportSize({width:1440, height:900});
    await page.goto(base+route,{waitUntil:'load'});
    const results = await page.evaluate(async () => {
      await document.fonts.ready;
      const ids = Array.from(document.querySelectorAll('[id]'), elt => elt.id);
      const hrefs = Array.from(document.querySelectorAll('a[href]'), elt => elt.href);
      const h1 = Array.from(document.querySelectorAll('h1'), elt => elt.textContent.trim());
      const images = [...document.images];
      await Promise.all(images.map(async img => { img.loading='eager'; await img.decode().catch(()=>{}); }));
      const broken = images.filter(img => !img.naturalWidth).map(img => img.src);
      const heavy = performance.getEntriesByType('resource').map(r => r.name)
        .filter(url=>/(relief.bin|relief-small.bin|edges.bin|paper.webp|light.webp|fibre.webp|three-core\.|three-renderer\.|scene\.|motion\.)/.test(url));
      return { ids, hrefs, h1, broken, heavy, title: document.title,
        desc: document.querySelector('meta[name=description]')?.content };
    });
    if (results.h1.length!==1 || !results.h1[0]) issue(route,'page heading',results.h1);
    if (!results.title || !results.desc) issue(route,'metadata missing');
    if (new Set(results.ids).size !== results.ids.length) issue(route,'duplicate IDs');
    if (results.broken.length) issue(route,'broken image',results.broken);
    if (results.heavy.length) issue(route,'3D download under reduced motion',results.heavy);
    // Trailed versions expose different navigation, including a pair of
    // compact arrows for the middle step on a narrow phone.
    for (const href of results.hrefs) {
      links.add(href);
      const url = new URL(href);
      if (url.origin===base && url.searchParams.has('via')) views.add(url.pathname+url.search);
    }
    anchors.set(route,new Set(results.ids));
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 761 ? 810 : 900 });
      const drift = await page.evaluate(async () => {
        await document.fonts.ready;
        const check = 'h1,h2,h3,summary,.primary a,.trail-nav a,.trail-nav p,.return,.email,.route-line,.subject-link,.subject-name,.project-lead,.lead,.copy';
        const list = [...document.querySelectorAll(check)].filter(el=>{
          const r=el.getBoundingClientRect();
          return r.width > 0 && !el.closest('.sr-only') && (r.left < -4 || r.right > innerWidth+3 || el.scrollWidth - el.clientWidth > 3 && el.clientWidth > 0);
        }).map(el=>[el.className || el.tagName, Math.ceil(el.scrollWidth - el.clientWidth)]);
        return { document:document.documentElement.scrollWidth-innerWidth, list };
      });
      if (drift.document || drift.list.length) issue(route,width,'overflow',drift);
      if (width===390 || width===1440) {
        const audit = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
        for (const v of audit.violations) issue(route,width,v.id,v.nodes.map(n=>({target:n.target, reason:n.failureSummary})));
      }
    }
    report.pages.push(route);
  }
  for (const href of links) {
    const link = new URL(href);
    if (link.origin !== base) continue;
    report.links++;
    if (anchors.has(link.pathname)) {
      if (link.hash && !anchors.get(link.pathname).has(link.hash.slice(1))) issue(href,'missing target');
    } else if (!(await page.request.get(href)).ok()) issue(href,'bad link');
  }
  report.widths = widths;
  await writeFile(out+'audit.json',JSON.stringify(report,null,2));
  console.log('Chrome',report.engine,routes.length,'routes and',views.size-routes.length,'trail views ×',widths.length,'widths,',report.links,'internal links,',report.issues.length,'issues');
  if (report.issues.length) {
    console.error(JSON.stringify(report.issues.slice(0,10),null,2));
    process.exitCode=1;
  }
} finally { await browser.close(); close(); }
