/** Responsive UI regression checks in a disposable Chrome profile.
 * Run against local Vite only. Public API GETs may use its configured proxy;
 * all non-read HTTP requests are blocked before they leave the browser.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const origin = process.env.ARENA_UI_ORIGIN || 'http://127.0.0.1:5179';
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw Error('Local UI origin required');
const out = resolve(process.env.ARENA_UI_OUT || 'docs/assets/mobile-web-2026-12-03');
const routes = (process.env.ARENA_UI_ROUTES || '/,/courts,/community,/rankings,/news,/schedule,/account,/login,/checkout,/governance').split(',');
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
  if (process.env.ARENA_UI_SAFE_AREA_ONLY) {
    const protocol=await(await fetch('http://127.0.0.1:'+port+'/json/protocol')).json();
    const supported=protocol.domains.find(d=>d.domain==='Emulation')?.commands.some(c=>c.name==='setSafeAreaInsetsOverride');
    if(!supported) throw Error('This Chrome lacks safe-area emulation');
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await call('Emulation.setSafeAreaInsetsOverride',{insets:{top:47,bottom:34,left:0,right:0}});
    await call('Page.navigate',{url:origin+'/?_qa_lang=vi'});await wait(`document.readyState==='complete'&&!!document.querySelector('.mobile-bottom-nav')`);await delay(1200);
    const g=await ev(`(()=>{const h=document.querySelector('.mobile-site-header').getBoundingClientRect(),n=document.querySelector('.mobile-bottom-nav').getBoundingClientRect(),m=document.querySelector('.web-app-content'),hero=document.querySelector('#root section')?.getBoundingClientRect();return{headerTop:h.top,headerBottom:h.bottom,navTop:n.top,navBottom:n.bottom,navPadding:getComputedStyle(document.querySelector('.mobile-bottom-nav')).paddingBottom,contentPadding:getComputedStyle(m).paddingTop,heroTop:hero?.top}})()`);
    check('notched phone header clears47px top inset',g.headerTop>=47,g);
    check('notched phone nav reserves34px home indicator',g.navPadding==='34px'&&g.navBottom<=844,g);
    check('notched phone content reserves top inset',g.contentPadding==='47px',g);
    await ev(`document.querySelector('header button[aria-controls="mobile-header-navigation"]').click()`);await delay(250);
    const d=await ev(`(()=>{const r=document.querySelector('#mobile-header-navigation').getBoundingClientRect();return{top:r.top,bottom:r.bottom}})()`);
    check('notched phone open menu clears bottom nav',d.bottom<g.navTop,d);await shot('safe-area-navigation-390');
  }
  if (process.env.ARENA_UI_DEPTH_ONLY) {
    const goto = async route => {
      await call('Emulation.setDeviceMetricsOverride',{width:360,height:844,deviceScaleFactor:1,mobile:true});
      await call('Page.navigate',{url:origin+route+'?_qa_lang=vi'});
      await wait(`document.readyState==='complete'&&!!document.querySelector('#root button')`);await delay(1200);
    };
    const depthCases=(process.env.ARENA_UI_DEPTH_CASES||'pricing,court,feeds').split(',');
    if(depthCases.includes('pricing')) {
    await goto('/');
    await ev(`document.querySelector('#public-pricing-and-contact').scrollIntoView();scrollBy(0,-90)`);
    await delay(250);
    check('phone pricing uses cards instead of wide table',await ev(`document.querySelector('#public-pricing-and-contact table').getBoundingClientRect().width===0&&document.documentElement.scrollWidth<=360`));
    await shot('pricing-cards-360-vi');
    await ev('scrollTo(0,document.body.scrollHeight)');await delay(200);await shot('footer-360-vi');
    const footerClear=await ev(`(()=>{const f=document.querySelector('footer').lastElementChild.getBoundingClientRect(),n=document.querySelector('.mobile-bottom-nav').getBoundingClientRect();return {footerBottom:f.bottom,navTop:n.top}})()`);
    check('footer contact clears bottom navigation',footerClear.footerBottom<footerClear.navTop,footerClear);
    }
    if(depthCases.includes('court')) {
    await goto('/courts');
    await wait(`!!document.querySelector('#marketplace [role=button]')`);
    await ev(`document.querySelector('#marketplace [role=button]').scrollIntoView({block:'center'})`);await delay(200);await shot('court-results-360-vi');
    await ev(`document.querySelector('#marketplace [role=button]').click()`);await delay(1000);await ev('scrollTo(0,0)');
    const title=JSON.parse(await readFile('frontend/src/shared/i18n/locales/vi.json','utf8')).courtDetail.pipelineTitle;
    const order=await ev(`(()=>{const h=document.querySelector('#marketplace h2');const p=[...document.querySelectorAll('#marketplace span')].find(s=>s.textContent.trim()===${JSON.stringify(title)});return {titleTop:h?.getBoundingClientRect().top,pipelineTop:p?.getBoundingClientRect().top}})()`);
    check('court title and price precede explanatory pipeline',Number.isFinite(order.titleTop)&&order.titleTop<order.pipelineTop,order);
    const date=await ev(`(()=>{const s=document.querySelector('.court-selected-date');return s?{text:s.innerText,width:s.clientWidth,scroll:s.scrollWidth}:null})()`);check('phone selected date remains readable',date&&date.text.trim().length>=5&&date.scroll<=date.width+1,date);
    await shot('court-detail-final-360-vi');
    }
    if(depthCases.includes('feeds')) {
    await goto('/rankings');await ev('scrollTo(0,650)');await delay(200);await shot('rankings-list-360-vi');
    await goto('/community');await ev('scrollTo(0,550)');await delay(200);await shot('community-feed-360-vi');
    await goto('/news');await ev('scrollTo(0,450)');await delay(200);await shot('news-article-360-vi');
    }
  }
  if (process.env.ARENA_UI_INTERACTIONS_ONLY) {
    const navigate = async (route, width = 360) => {
      await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
      await call('Page.navigate', { url: origin + route + (route.includes('?') ? '&' : '?') + '_qa_lang=vi' });
      await wait(`document.readyState==='complete' && !!document.querySelector('#root button')`);
      await delay(1200);
    };
    const inViewport = async selector => ev(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)return null;const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height}})()`);
    if (!process.env.ARENA_UI_FIXTURES_ONLY) {
    await navigate('/courts');
    await wait(`!!document.querySelector('[aria-controls="court-advanced-filters"]')`);
    check('phone advanced filters start collapsed', await ev(`document.querySelector('[aria-controls="court-advanced-filters"]').getAttribute('aria-expanded')==='false'`));
    await ev(`document.querySelector('[aria-controls="court-advanced-filters"]').click()`);
    await delay(250);
    check('phone advanced filters expand', await ev(`getComputedStyle(document.querySelector('#court-advanced-filters')).display!=='none'`));
    const selects = await ev(`[...document.querySelectorAll('#court-advanced-filters select')].map(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right}))`);
    check('expanded native filters fit360', selects.length > 0 && selects.every(r => r.left >= 0 && r.right <= 360), selects);
    await ev(`document.querySelector('#court-advanced-filters').scrollIntoView({block:'start'});scrollBy(0,-90)`);
    await shot('filters-expanded-360-vi');
    await ev(`document.querySelector('[aria-controls="court-advanced-filters"]').click();document.querySelector('#marketplace [role=button]')?.click()`);
    await delay(1300);
    check('court detail opens', await ev(`!!document.querySelector('[role=dialog]') || !document.querySelector('[aria-controls="court-advanced-filters"]')`));
    check('court detail page fits360', await ev(`document.documentElement.scrollWidth<=innerWidth`));
    await ev('scrollTo(0,0)'); await shot('court-detail-360-vi');
    await navigate('/rankings');
    await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cơ sở');b?.click()})()`);
    await delay(600);
    check('venue ranking tab selects', await ev(`!![...document.querySelectorAll('button[aria-pressed=true]')].find(b=>b.textContent.trim()==='Cơ sở')`));
    await ev(`(()=>{const i=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'zzzzzz-ui-no-match');i.dispatchEvent(new Event('input',{bubbles:true}));i.scrollIntoView({block:'center'})})()`);
    await delay(250);
    check('rankings search changes state', await ev(`!!document.querySelector('input[type=search][value="zzzzzz-ui-no-match"]')`));
    await shot('rankings-search-empty-360-vi');
    await navigate('/login');
    await ev(`([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Đăng ký nhanh'))?.click()`);
    await delay(250);
    check('registration form fits360', await ev(`document.querySelectorAll('input').length>=4 && document.documentElement.scrollWidth<=innerWidth`));
    await shot('registration-360-vi');

    }
    // Replace only the local entry module in this disposable browser. Real UI
    // components receive explicit synthetic data; every API request is intercepted.
    fixtureModule = `
      import React from '/node_modules/.vite/deps/react.js';
      import ReactDOMClient from '/node_modules/.vite/deps/react-dom_client.js';
      const {createRoot}=ReactDOMClient;
      import '/src/shared/i18n/index.ts'; import '/src/index.css';
      import {FairwayHeader} from '/src/web/layouts/FairwayHeader.tsx';
      import {MobileBottomTabBar} from '/src/mobile/layouts/MobileBottomTabBar.tsx';
      import {AccountCenterPage} from '/src/web/roles/user/pages/AccountCenterPage.tsx';
      import {ContactVerificationCards} from '/src/web/roles/user/components/ContactVerificationCards.tsx';
      import {FacebookReactionTrigger} from '/src/web/roles/user/components/FacebookReactionControl.tsx';
      import {marketplaceApi} from '/src/shared/api/marketplaceApi.ts';
      const h=React.createElement,noop=()=>{},q=new URLSearchParams(location.search),mode=q.get('_qa_fixture'),role=q.get('_qa_role')||'USER';
      const roles=[{roleCode:role,scope:'PLATFORM',tenantId:null}];
      const session={accessToken:'isolated-ui-fixture-no-server-auth',userId:'00000000-0000-4000-8000-000000000001',username:'ui_layout_fixture_long_username',email:'layout.fixture@example.test',fullName:'Người kiểm thử giao diện tên dài',expiresAt:'2099-01-01T00:00:00Z',roles};
      const profile={id:session.userId,username:session.username,firstName:'Người kiểm thử',lastName:'Giao diện',email:session.email,phone:'+84912345678',status:'ACTIVE',emailVerified:mode!=='email',emailVerifiedAt:null,phoneVerified:false,phoneVerifiedAt:null,emailTicketEnabled:true,emailReceiptEnabled:true,inAppNotificationsEnabled:true,defaultCheckinNote:null,lastLoginAt:null,roles};
      marketplaceApi.getAccountProfile=async()=>profile;
      marketplaceApi.getAccountNotifications=async()=>({items:[],unreadCount:0});
      marketplaceApi.getPaymentHistory=async()=>[]; marketplaceApi.getMyBookings=async()=>[];
      marketplaceApi.listMyIdentityKyc=async()=>[];
      marketplaceApi.requestAccountVerification=async(channel)=>({challengeId:'ui-fixture-only',channel,maskedTarget:channel==='EMAIL'?'l***@example.test':'+84***678',expiresInSeconds:300,deliveredViaExternalChannel:true,deliveryMessage:'Isolated layout fixture only'});
      const nav={currentPage:'account',session,activeRole:role,lessorTab:'OVERVIEW',adminTab:'OVERVIEW',onSelectLessorTab:noop,onSelectAdminTab:noop,onNavigate:noop};
      const header=h(FairwayHeader,{...nav,onSelectRole:noop,onOpenAuthModal:noop,onLogout:noop,onOpenAccountCenter:noop});
      const content=mode==='reaction'?h('div',{id:'reaction-fixture',style:{margin:'280px 16px 0',padding:16,border:'1px solid #e5e7eb',borderRadius:16,background:'white'}},h(FacebookReactionTrigger,{onReact:noop})):['email','phone'].includes(mode)?h('div',{className:'mx-4 pt-28'},h(ContactVerificationCards,{profile,email:profile.email,phone:profile.phone,phoneCountry:'VN',dateLocale:'vi-VN',onVerified:noop})):mode==='account'?h(AccountCenterPage,{session,initialTab:'PROFILE',onSessionUpdated:noop,onLogout:noop,onBackToCourts:noop}):h('main',{className:'p-4 pt-28'},'Isolated authenticated header layout');
      createRoot(document.getElementById('root')).render(h('div',{'data-ui-fixture':mode},header,content,h(MobileBottomTabBar,nav)));
    `;
    const fixtureCases=(process.env.ARENA_UI_FIXTURE_CASES||'header,account,otp,reaction').split(',');
    if(fixtureCases.includes('header')) for (const role of ['USER','MANAGER','STAFF','ADMIN','ACCOUNTANT','MODERATOR']) {
      await navigate('/?_qa_fixture=header&_qa_role=' + role);
      await wait(`!!document.querySelector('[data-ui-fixture]')`);
      const rect = await inViewport('.mobile-site-header > div');
      check(role + ' authenticated toolbar fits360', rect && rect.left >= 0 && rect.right <= 360, rect);
      const toolbarButtons=await ev(`[...document.querySelectorAll('header button')].map(b=>{const r=b.getBoundingClientRect();return {left:r.left,right:r.right,w:r.width,h:r.height}}).filter(r=>r.w>0&&r.h>0)`);
      check(role+' toolbar buttons fit pill', toolbarButtons.every(r=>r.left>=rect.left+4&&r.right<=rect.right-4),toolbarButtons);
      const navTargets = await ev(`[...document.querySelectorAll('.mobile-bottom-nav button')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height}))`);
      check(role + ' mobile role tabs have44px targets', navTargets.length && navTargets.every(r => r.w >= 44 && r.h >= 44), navTargets);
      await ev(`document.querySelector('header button[aria-expanded]:not([aria-controls])')?.click()`);
      await delay(250);
      // Account panel is the last popover; bell preview is separately exercised below.
      await ev(`(()=>{const b=[...document.querySelectorAll('header button[aria-expanded]:not([aria-controls])')];b[b.length-1]?.click()})()`);
      await delay(250);
      const panel = await inViewport('.mobile-header-popover');
      check(role + ' header popover fits360', panel && panel.left >= 0 && panel.right <= 360, panel);
      if (role === 'USER') await shot('authenticated-header-360-fixture');
    }
    if(fixtureCases.includes('account')) {
    await navigate('/?_qa_fixture=account');
    await wait(`!!document.querySelector('[data-ui-fixture=account] input[type=email]')`);
    check('authenticated account form fits360', await ev('document.documentElement.scrollWidth<=innerWidth'));
    await shot('account-profile-360-fixture');
    const headingTop=await ev(`document.querySelector('h1').getBoundingClientRect().top`);check('account heading below fixed toolbar',headingTop>=80,{top:headingTop});
    }
    if(fixtureCases.includes('otp')) for (const channel of ['email','phone']) {
      await navigate('/?_qa_fixture=' + channel);
      await wait(`!!document.querySelector('[data-ui-fixture]')`);
      await ev(`([...document.querySelectorAll('[data-ui-fixture] button')].find(b=>b.textContent.includes('Gửi mã')&&!b.disabled))?.click()`);
      await delay(250);
      const otp = await ev(`(()=>{const i=document.querySelector('input[inputmode=numeric]');if(!i)return null;const r=i.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width}})()`);
      check(channel + ' OTP layout fits360 fixture', otp && otp.left >= 0 && otp.right <= 360 && otp.width > 40, otp);
      await shot(channel + '-otp-360-fixture');
    }
    if(fixtureCases.includes('reaction')) {
    await navigate('/?_qa_fixture=reaction');
    await wait(`!!document.querySelector('#reaction-fixture button')`);
    await ev(`document.querySelector('#reaction-fixture button').dispatchEvent(new Event('touchstart',{bubbles:true}))`);
    await delay(500);
    await ev(`document.querySelector('#reaction-fixture button').dispatchEvent(new Event('touchend',{bubbles:true}))`);
    const reactions = await ev(`[...document.querySelectorAll('#reaction-fixture button[aria-pressed]')].map(b=>{const r=b.getBoundingClientRect();return {left:r.left,right:r.right,w:r.width,h:r.height}})`);
    check('long-press reaction picker opens all7 choices', reactions.length === 7, reactions);
    check('reaction picker fits360 with44px targets', reactions.length === 7 && reactions.every(r=>r.left>=0&&r.right<=360&&r.w>=44&&r.h>=44), reactions);
    await shot('reaction-picker-360-fixture');
    }
  }
  check('no unhandled application exceptions', exceptions.length === 0, exceptions);
  check('no business write requests attempted', blockedWrites.length === 0, blockedWrites);
} catch (e) { failure = e.stack || String(e); }
finally {
  const result = { status: failure || checks.some(c => !c.passed) ? 'FAIL' : 'PASS', origin, widths, languages, routes, passed: checks.filter(c => c.passed).length, failed: checks.filter(c => !c.passed).length, checks, exceptions, httpFailures, blockedWrites, screenshots, scope: 'Guest public pages on local source; isolated Chrome; no authentication or booking/payment writes. HTTP failures listed separately from layout checks.', ...(failure ? { error: failure } : {}) };
  await writeFile(out + '/validation.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ status: result.status, passed: result.passed, failed: result.failed, exceptions, error: failure, failures: checks.filter(c => !c.passed) }));
  if (ws) ws.close();
  if (chrome) { chrome.kill('SIGTERM'); await delay(400); }
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  if (result.status !== 'PASS') process.exitCode = 1;
}
