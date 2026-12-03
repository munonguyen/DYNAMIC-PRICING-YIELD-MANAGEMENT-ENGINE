/** Responsive UI regression checks in a disposable Chrome profile.
 * Run against local Vite only. Public API GETs may use its configured proxy;
 * all non-read HTTP requests are blocked before they leave the browser.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const origin = 'https://arenapulse.online';
const releaseManifest=JSON.parse(await readFile('docs/assets/deployment-mobile-web-2026-12-03/release-manifest.json','utf8'));
const expectedEntry=(await readFile(releaseManifest.workspace+'/dist/index.html','utf8')).match(/src="(\/assets\/[^"]+)"/)[1];
if(process.env.ARENA_UI_INTERACTIONS_ONLY||process.env.ARENA_UI_DEPTH_ONLY||process.env.ARENA_UI_SAFE_AREA_ONLY)throw Error('Public release runner allows guest route checks only');
const out = resolve(process.env.ARENA_UI_OUT || 'docs/assets/deployment-mobile-web-2026-12-03/browser-public');
const routes = (process.env.ARENA_UI_ROUTES || '/,/courts,/community,/rankings,/news,/schedule,/login,/checkout').split(',');
const widths = (process.env.ARENA_UI_INTERACTIONS_ONLY || process.env.ARENA_UI_DEPTH_ONLY || process.env.ARENA_UI_SAFE_AREA_ONLY) ? [] : (process.env.ARENA_UI_WIDTHS || '360,390,430,1440').split(',').map(Number);
const languages = (process.env.ARENA_UI_LANGS || 'vi,en').split(',');
const delay = ms => new Promise(r => setTimeout(r, ms));
const checks = [], exceptions = [], blockedWrites = [], httpFailures = [], screenshots = [];
let chrome, ws, profile, failure, fixtureModule;
await mkdir(out, { recursive: true });
const check = (name, passed, details) => checks.push({ name, passed: Boolean(passed), ...(details ? { details } : {}) });
try {
  profile = await mkdtemp(tmpdir() + '/arena-responsive-chrome-');
  chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', '--no-first-run', '--disable-extensions', '--disable-background-networking',
    '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) {
    try { port = (await readFile(profile + '/DevToolsActivePort', 'utf8')).split('\n')[0]; if (port) break; } catch {}
    await delay(100);
  }
  if (!port) throw Error('Disposable Chrome did not start');
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  let id = 0;
  const pending = new Map();
  const call = (method, params = {}) => new Promise((r, j) => {
    const n = ++id;
    const timer = setTimeout(() => { pending.delete(n); j(Error('CDP timeout: ' + method)); }, 25000);
    pending.set(n, { r, j, timer });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  ws.addEventListener('message', event => {
    const m = JSON.parse(event.data);
    if (m.id) {
      const p = pending.get(m.id);
      if (p) { clearTimeout(p.timer); pending.delete(m.id); m.error ? p.j(Error(m.error.message)) : p.r(m.result); }
    } else if (m.method === 'Runtime.exceptionThrown') {
      exceptions.push({ text: m.params.exceptionDetails.text, description: m.params.exceptionDetails.exception?.description?.slice(0, 500) });
    } else if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
      httpFailures.push({ status: m.params.response.status, path: new URL(m.params.response.url).pathname });
    } else if (m.method === 'Fetch.requestPaused') {
      const p = m.params;
      const path = new URL(p.request.url).pathname;
      if (fixtureModule && path === '/src/main.tsx') call('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/javascript' }], body: Buffer.from(fixtureModule).toString('base64') }).catch(() => {});
      else if (fixtureModule && path.startsWith('/api/')) call('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('[]').toString('base64') }).catch(() => {});
      else if (['GET', 'HEAD', 'OPTIONS'].includes(p.request.method)) call('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
      else { blockedWrites.push({ method: p.request.method, path: new URL(p.request.url).pathname }); call('Fetch.failRequest', { requestId: p.requestId, errorReason: 'BlockedByClient' }).catch(() => {}); }
    }
  });
  const ev = async expression => {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || 'Browser evaluation failed');
    return r.result?.value;
  };
  const wait = async expression => {
    for (let i = 0; i < 100; i++) { if (await ev(expression)) return; await delay(100); }
    throw Error('UI wait timed out: ' + expression.slice(0, 100));
  };
  const shot = async name => {
    const { data } = await call('Page.captureScreenshot', { format: 'png' });
    await writeFile(out + '/' + name + '.png', Buffer.from(data, 'base64')); screenshots.push(name + '.png');
  };
  await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
  await call('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); localStorage.setItem('arenapulse_lang',new URL(location.href).searchParams.get('_qa_lang')||'vi'); } catch {}` });
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of widths) for (const lang of languages) for (const route of routes) {
    const height = width === 360 ? 800 : width === 390 ? 844 : width === 430 ? 932 : 1000;
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await call('Page.navigate', { url: origin + route + '?_qa_lang=' + lang });
    await wait(`document.readyState==='complete' && !!document.querySelector('#root button')`);
    await ev('document.fonts.ready');
    await delay(1100);
    const name = `${route === '/' ? 'home' : route.slice(1)}-${width}-${lang}`;
    const geometry = await ev(`(() => {
      const visible = el => { const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'; };
      const contained = el => { for(let p=el.parentElement;p&&p!==document.body&&p!==document.documentElement;p=p.parentElement){const s=getComputedStyle(p);if(['auto','scroll','hidden','clip'].includes(s.overflowX))return true;}return false; };
      const overflow=[...document.querySelectorAll('main *')].filter(el=>visible(el)&&!contained(el)).filter(el=>{const r=el.getBoundingClientRect();return r.right>innerWidth+2||r.left < -2}).slice(0,8).map(el=>({tag:el.tagName,classes:el.className?.baseVal??el.className,text:el.textContent?.slice(0,60)}));
      const nav=document.querySelector('.mobile-bottom-nav'),n=nav?.getBoundingClientRect();
      const btns=nav?[...nav.querySelectorAll('button')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height,text:b.innerText})):[];
      return {actualPath:location.pathname,viewport:innerWidth,width:document.documentElement.scrollWidth,overflow,nav: n?{top:n.top,bottom:n.bottom,height:n.height}:null,navButtons:btns,main:document.querySelector('main')?.innerText.length,formSizes:[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,select')].filter(visible).map(el=>parseFloat(getComputedStyle(el).fontSize))};
    })()`);
    check(name+' expected release entry',await ev(`[...document.scripts].some(s=>s.src.endsWith(${JSON.stringify(expectedEntry)}))`));
    check(name + ' renders', geometry.main > 20, { mainTextLength: geometry.main });
    if (route === '/account') check(name + ' guest reaches login', geometry.actualPath === '/login', {actualPath:geometry.actualPath});
    check(name + ' no page overflow', geometry.width <= geometry.viewport, geometry);
    check(name + ' no exposed overflow', geometry.overflow.length === 0, { overflow: geometry.overflow });
    if (width < 768 && geometry.actualPath !== '/login') {
      check(name + ' bottom nav touch targets', geometry.navButtons.length > 0 && geometry.navButtons.every(b => b.w >= 44 && b.h >= 44), geometry.navButtons);
      check(name + ' nav inside viewport', geometry.nav && Math.abs(geometry.nav.bottom - height) <= 1, geometry.nav);
    }
    if (width < 768 && geometry.formSizes.length) check(name + ' phone inputs avoid focus zoom', geometry.formSizes.every(n => n >= 16), geometry.formSizes);
    if (lang === 'vi' && [360,390,1440].includes(width)) await shot(name);
    if (route === '/' && width < 768) {
      const opened = await ev(`(()=>{const b=document.querySelector('header button[aria-controls="mobile-header-navigation"]');if(!b)return false;b.click();return true})()`);
      await delay(300);
      check(name + ' menu opens', opened && await ev(`!!document.querySelector('#mobile-header-navigation')`));
      const drawer = await ev(`(()=>{const d=document.querySelector('#mobile-header-navigation');if(!d)return null;const r=d.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height,clientHeight:d.clientHeight,scrollHeight:d.scrollHeight}})()`);
      check(name + ' menu fits screen', drawer && drawer.left >= 0 && drawer.right <= width && drawer.bottom <= height - 68, drawer);
      if (lang === 'vi' && width === 390) await shot('navigation-390-vi');
      await ev(`document.querySelector('header button[aria-controls="mobile-header-navigation"]')?.click()`);
    }
    console.log(name + ': checked');
  }
  check('no unhandled application exceptions', exceptions.length === 0, exceptions);
  check('no business write requests attempted', blockedWrites.length === 0, blockedWrites);
} catch (e) { failure = e.stack || String(e); }
finally {
  const result = { status: failure || checks.some(c => !c.passed) ? 'FAIL' : 'PASS', origin, widths, languages, routes, passed: checks.filter(c => c.passed).length, failed: checks.filter(c => !c.passed).length, checks, exceptions, httpFailures, blockedWrites, screenshots, scope: 'Deployed public pages over HTTPS; isolated Chrome; no authentication or booking/payment writes. HTTP failures listed separately from layout checks.', ...(failure ? { error: failure } : {}) };
  await writeFile(out + '/validation.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ status: result.status, passed: result.passed, failed: result.failed, exceptions, error: failure, failures: checks.filter(c => !c.passed) }));
  if (ws) ws.close();
  if (chrome) { chrome.kill('SIGTERM'); await delay(400); }
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  if (result.status !== 'PASS') process.exitCode = 1;
}
