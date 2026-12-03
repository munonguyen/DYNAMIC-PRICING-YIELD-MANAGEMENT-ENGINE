const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const ts = require(process.cwd() + '/mobile/node_modules/typescript');
const checks = [];
const check = (name, ok) => { assert(ok, name); checks.push({ name, passed: true }); };
function cjs(source, imports = {}) {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(js, { module, exports: module.exports, require: p => { if (!(p in imports)) throw Error('Unexpected import: ' + p); return imports[p]; }, URL, URLSearchParams, Set, Promise, Date, Number, Error, AbortController, setTimeout, clearTimeout, process: { env: {} }, fetch: (...args) => global.testFetch(...args), console: { log() {}, warn() {}, error() {} } });
  return module.exports;
}
const helper = cjs(fs.readFileSync('mobile/src/services/turnstileChallenge.ts', 'utf8'));
const id = 'f41af6c7-634c-4878-9068-624f411d65a0';
const ticket = 'eyJ2IjoxLCJjbGFpbSI6ImxheW91dC1maXh0dXJlIn0.' + 'b'.repeat(43);
const fragment = '#challenge=' + id + '&ticket=' + ticket;
const startValue = { challengeId: id, proof: 'a'.repeat(43), challengeUrl: 'https://arenapulse.online/auth/turnstile.html' + fragment, expiresInSeconds: 300 };
async function runHelper(overrides = {}) {
  let time = 0, opens = [], polls = 0, sleeps = [];
  const options = { apiBaseUrl: 'https://arenapulse.online/api/v1', language: 'vi', start: async () => ({ ...startValue }), status: async () => ({ verified: ++polls >= 2, expiresInSeconds: 300 }), openUrl: async url => { opens.push(url); }, now: () => time, sleep: async ms => { sleeps.push(ms); time += ms; }, ...overrides };
  const result = await helper.completeNativeTurnstileChallenge(options);
  return { result, opens, polls, sleeps };
}
function pageCase({ width = 288, enabled = true, hash = fragment, search = '', statuses = [204] } = {}) {
  const elems = {}, events = {}, requests = [], renders = [], scripts = [];
  let resetCount = 0, removeCount = 0;
  const make = key => ({ id: key, textContent: '', hidden: false, clientWidth: width, attrs: {}, handlers: {}, replaceChildren() {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(k, fn) { this.handlers[k] = fn; }, remove() {} });
  const doc = { title: '', body: { dataset: {} }, documentElement: {}, getElementById(key) { return elems[key] ||= make(key); }, createElement: () => make('script'), head: { appendChild(s) { scripts.push(s); queueMicrotask(() => s.onload()); } } };
  const turnstile = { render(node, options) { renders.push(options); return 'widget-' + renders.length; }, reset() { resetCount++; }, remove() { removeCount++; } };
  const win = { addEventListener(name, fn) { events[name] = fn; } };
  doc.head.appendChild = s => { scripts.push(s); queueMicrotask(() => { win.turnstile = turnstile; s.onload(); }); };
  const context = { document: doc, window: win, navigator: { language: 'vi-VN' }, location: { hash, search, pathname: '/auth/turnstile.html' }, history: { replaceState() {} }, URLSearchParams, atob, Array, Promise, Number, String, Error, AbortController, setTimeout, clearTimeout, ResizeObserver: class { observe() {} }, fetch: async (path, options) => { requests.push({ path, options }); if (path.endsWith('/config')) return { status: 200, ok: true, json: async () => ({ enabled, siteKey: 'public-sitekey', action: 'login' }) }; const status = statuses.shift() ?? 204; return { status, ok: status >= 200 && status < 300, json: async () => ({}) }; } };
  vm.runInNewContext(fs.readFileSync('frontend/public/auth/turnstile.js', 'utf8'), context);
  return { elems, requests, renders, scripts, doc, win, counts: () => ({ resetCount, removeCount }) };
}
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
(async () => {
  let result = await runHelper();
  check('native proof remains bound to exact challenge ID', result.result.turnstileChallengeId === id && result.result.turnstileProof === startValue.proof);
  check('native opens only challenge URL, never proof/password', result.opens[0] === startValue.challengeUrl && !result.opens[0].includes(startValue.proof));
  check('native polls after opening then yields verified proof', result.polls === 2 && result.sleeps[0] === 1000);
  for (const [label, url] of [ ['external origin','https://evil.example/auth/turnstile.html'+fragment], ['HTTP','http://arenapulse.online/auth/turnstile.html'+fragment], ['different path','https://arenapulse.online/login'+fragment], ['query','https://arenapulse.online/auth/turnstile.html?proof=leak'+fragment], ['extra fragment','https://arenapulse.online/auth/turnstile.html'+fragment+'&proof=leak'], ['different challenge','https://arenapulse.online/auth/turnstile.html#challenge=00000000-0000-0000-0000-000000000000&ticket='+ticket] ]) {
    await assert.rejects(runHelper({ start: async () => ({ ...startValue, challengeUrl: url }) }), /Chưa thể/); check('native rejects '+label+' URL', true);
  }
  for (const [label, suffix] of [
    ['missing ticket','#challenge='+id], ['empty ticket','#challenge='+id+'&ticket='],
    ['unsigned ticket','#challenge='+id+'&ticket=unsigned'], ['empty signature','#challenge='+id+'&ticket=payload.'],
    ['extra signature component','#challenge='+id+'&ticket=a.b.c'], ['invalid padding','#challenge='+id+'&ticket=a=.b'],
    ['duplicate ticket',fragment+'&ticket=a.b'], ['duplicate challenge',fragment+'&challenge='+id],
    ['encoded ticket separator','#challenge='+id+'&ticket=a%2Eb'],
    ['oversized ticket','#challenge='+id+'&ticket='+('a'.repeat(2048))+'.b'],
  ]) {
    await assert.rejects(runHelper({ start: async () => ({ ...startValue, challengeUrl: 'https://arenapulse.online/auth/turnstile.html'+suffix }) }), /Chưa thể/);
    check('native rejects '+label+' format', true);
  }
  await assert.rejects(runHelper({ openUrl: async () => { throw Error('native browser unavailable'); } }), /Không mở được/); check('native browser failure is localized', true);
  let clock = 0;
  await assert.rejects(runHelper({ now: () => clock, status: async () => ({ verified: false, expiresInSeconds: 300 }), sleep: async ms => { clock += ms; } }), /hết hạn/); check('native waiting ends at300 seconds', clock <= 300000);
  await assert.rejects(runHelper({ status: async () => ({ verified: true, expiresInSeconds: 0 }) }), /hết hạn/); check('native rejects expired verified status', true);
  await assert.rejects(runHelper({ status: async () => ({ verified: 'true', expiresInSeconds: 100 }) }), /Chưa thể/); check('native rejects malformed verification flag', true);
  let transient = 0;
  const recovered = await runHelper({ status: async () => { if (++transient === 1) throw { status: 0 }; return { verified: true, expiresInSeconds: 290 }; } }); check('native tolerates bounded transient network failure', recovered.result.turnstileChallengeId === id);

  class MobileApiError extends Error { constructor(message, status, fields, code) { super(message); this.status=status; this.code=code; } }
  let helperCalls = 0, opens = 0, solveOptions;
  const i18n = { __esModule: true, default: { t: key => key }, getCurrentMobileLanguage: () => 'vi' };
  const api = cjs(fs.readFileSync('mobile/src/services/apiClient.ts', 'utf8'), {
    '@react-native-async-storage/async-storage': {}, 'react-native': { Platform: { OS: 'android' }, Linking: { openURL: async () => { opens++; } } }, '@/i18n': i18n,
    '@/utils/errorMessages': { MobileApiError, parseMobileApiError: async res => { const b=await res.json(); return new MobileApiError(b.message, res.status, undefined, b.code); } },
    './protectedAuthentication': cjs(fs.readFileSync('mobile/src/services/protectedAuthentication.ts','utf8')),
    './turnstileChallenge': { completeNativeTurnstileChallenge: async options => { helperCalls++; solveOptions=options; assert.equal(options.apiBaseUrl, 'https://arenapulse.online/api/v1'); return { turnstileChallengeId: id, turnstileProof: startValue.proof }; } },
  }).mobileApiClient;
  const calls = []; const replies = [];
  global.testFetch = async (url, options) => { calls.push({ url, body: options.body ? JSON.parse(options.body) : null }); const r=replies.shift(); assert(r,'Unexpected request'); return { status: r.status, ok: r.status>=200&&r.status<300, json: async()=>r.body }; };
  replies.push({ status: 200, body: { accessToken:'session-ok' } }); await api.login(' player ', 'not-printed');
  check('ordinary login does not create/open challenge', helperCalls === 0 && calls.length === 1 && api.getAccessToken()==='session-ok');
  replies.push({ status:403, body:{ code:'AUTH_TURNSTILE_REQUIRED',message:'required' } }, { status:200, body:{accessToken:'protected-session'} }); await api.login(' player ', 'not-printed');
  check('required challenge retries credentials once with proof', helperCalls===1 && calls.length===3 && calls[2].body.turnstileProof===startValue.proof && calls[2].body.username==='player');
  replies.push({status:401,body:{code:'AUTH_INVALID_CREDENTIALS',message:'invalid'}}); await assert.rejects(api.login('player','bad')); check('invalid credentials never trigger challenge fallback',helperCalls===1);
  replies.push({status:403,body:{code:'AUTH_TURNSTILE_REQUIRED',message:'required'}},{status:403,body:{code:'AUTH_TURNSTILE_REQUIRED',message:'required'}}); await assert.rejects(api.login('player','bad')); check('second challenge rejection does not recurse/retry again',helperCalls===2 && replies.length===0);

  let p=pageCase(); await flush();
  check('native page renders compact widget below300px',p.renders[0].size==='compact' && p.doc.body.dataset.state==='ready');
  check('native page binds action and UUID as cData',p.renders[0].action==='login_native' && p.renders[0].cData===id && p.renders[0]['response-field']===false);
  await p.renders[0].callback('fixture-token'); await flush();
  check('native page only becomes complete after server204',p.doc.body.dataset.state==='complete' && p.requests[1].path==='/api/v1/auth/turnstile/native/complete');
  const sent=JSON.parse(p.requests[1].options.body);check('browser completion carries UUID, signed ticket and widget token only',Object.keys(sent).sort().join(',')==='challengeId,challengeTicket,turnstileToken' && sent.challengeId===id && sent.challengeTicket===ticket);
  p=pageCase({width:342}); await flush(); check('native page uses flexible widget on wider card',p.renders[0].size==='flexible');
  p=pageCase({enabled:false});await flush();check('disabled config renders no fake widget or completion',p.renders.length===0&&p.scripts.length===0&&p.doc.body.dataset.state==='error');
  p=pageCase({hash:'#challenge='+id+'&proof=leak'});await flush();check('invalid fragment sends no API/provider request',p.requests.length===0&&p.renders.length===0&&p.doc.body.dataset.state==='error');
  for (const [label, hash, search] of [
    ['missing ticket','#challenge='+id,''], ['empty ticket','#challenge='+id+'&ticket=',''],
    ['unsigned ticket','#challenge='+id+'&ticket=unsigned',''], ['empty signature','#challenge='+id+'&ticket=payload.',''],
    ['extra signature component','#challenge='+id+'&ticket=a.b.c',''], ['invalid padding','#challenge='+id+'&ticket=a=.b',''],
    ['duplicate ticket',fragment+'&ticket=a.b',''], ['duplicate challenge',fragment+'&challenge='+id,''],
    ['encoded ticket separator','#challenge='+id+'&ticket=a%2Eb',''],
    ['oversized ticket','#challenge='+id+'&ticket='+('a'.repeat(2048))+'.b',''], ['query',fragment,'?proof=leak'],
  ]) {
    const invalid=pageCase({hash,search});await flush();
    check('browser page rejects '+label+' before API/provider calls',invalid.requests.length===0&&invalid.renders.length===0&&invalid.doc.body.dataset.state==='error');
  }
  p=pageCase({statuses:[403,204]});await flush();await p.renders[0].callback('first-token');await flush();check('rejected completion keeps page unverified and resets token',p.doc.body.dataset.state==='error'&&p.counts().resetCount===1);
  await p.renders[0].callback('fresh-token');await flush();check('fresh challenge can complete after a rejection',p.doc.body.dataset.state==='complete'&&JSON.parse(p.requests[2].options.body).turnstileToken==='fresh-token');
  p=pageCase();await flush();p.renders[0]['expired-callback']();check('expired widget never shows success',p.doc.body.dataset.state==='error'&&!p.elems['retry-verification'].hidden);
  p=pageCase();await flush();p.renders[0]['error-callback']();p.elems['retry-verification'].handlers.click();await flush();check('retry re-renders widget without duplicate provider script',p.renders.length===2&&p.scripts.length===1&&p.counts().removeCount>=1);
  const old=p.renders[0];await old.callback('stale-token');await flush();check('stale-generation widget callback cannot submit',p.requests.every(r=>r.path.endsWith('/config')));
  p.elems['language-en'].handlers.click();check('native page can switch to English',p.doc.documentElement.lang==='en'&&p.elems['verification-title'].textContent==='Security verification');


  calls.length=0;
  replies.push({status:200,body:{enabled:true,registrationEnabled:true}},
    {status:403,body:{code:'AUTH_TURNSTILE_REQUIRED'}},
    {status:201,body:{id:'pending-native',status:'PENDING_VERIFICATION'}});
  const pending=await api.register({username:' new-player ',password:'fixture-pass',email:'new@example.test',firstName:'New',lastName:'Player'});
  check('native registration returns pending identity without fabricated session',pending.status==='PENDING_VERIFICATION');
  check('native signup never calls login or repeats email verification challenge',calls.every(c=>!c.url.endsWith('/auth/login')&&!c.url.endsWith('/auth/email/challenge')));
  check('native signup retries exactly once with private proof',calls.length===3&&calls[2].body.turnstileProof===startValue.proof&&calls[2].body.username==='new-player');
  replies.push({status:200,body:startValue});await solveOptions.start();
  check('native signup selects server registration purpose',calls.at(-1).body.action==='register');
  calls.length=0;replies.push({status:200,body:{enabled:true,registrationEnabled:true}},{status:409,body:{code:'AUTH_USERNAME_TAKEN'}});
  const solves=helperCalls;await assert.rejects(api.register({username:'duplicate',password:'fixture-pass',email:'d@example.test',firstName:'D',lastName:'Player'}));
  check('duplicate signup does not solve captcha again or call login',helperCalls===solves&&calls.length===2);
  const regTicket=Buffer.from(JSON.stringify({action:'register'})).toString('base64url')+'.'+'b'.repeat(43);
  p=pageCase({hash:'#challenge='+id+'&ticket='+regTicket});await flush();
  check('signup browser page fails closed when registration gate is disabled',p.renders.length===0&&p.doc.body.dataset.state==='error');
  const report={status:'PASS',passed:checks.length,checks,scope:'Isolated native helper/API and signed-ticket browser-page logic fixtures. Client checks format only; ticket MAC is verified only by the backend. No live Cloudflare token, browser app opening or production writes'};fs.writeFileSync('docs/assets/registration-turnstile-2026-12-03/native-validation.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,passed:report.passed}));
})().catch(error=>{console.error(error);process.exitCode=1});
