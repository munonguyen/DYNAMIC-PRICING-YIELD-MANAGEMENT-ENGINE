import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const evidence=process.env.ARENA_TURNSTILE_RELEASE_EVIDENCE||process.cwd()+'/docs/assets/deployment-turnstile-2026-12-03';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const report={status:'STARTED',scope:'Real public Web and Cloudflare widget; only synthetic nonexistent-username login attempts; no account creation, real account credentials, OTP, booking or payment writes.',checks:[],screenshots:[],appExceptions:[],challengeSolved:false};
let browser,ws,profile,call;
function check(name,ok){report.checks.push({name,passed:!!ok});if(!ok)throw Error(name);}
try{
 profile=await mkdtemp(tmpdir()+'/arena-turnstile-public-');
 browser=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let port;
 for(let i=0;i<100;i++){try{port=(await readFile(profile+'/DevToolsActivePort','utf8')).split('\n')[0];if(port)break}catch{}await pause(100)}
 if(!port)throw Error('Disposable browser did not start');
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let seq=0;const pending=new Map();
 call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error('Browser command timed out: '+method))},20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))});
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}else if(m.method==='Runtime.exceptionThrown'){report.appExceptions.push(m.params.exceptionDetails.text)}});
 const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error('Public application evaluation failed');return result.result?.value};
 const until=async(expression,seconds=25)=>{for(let i=0;i<seconds*5;i++){if(await evaluate(expression))return true;await pause(200)}return false};
 await call('Page.enable');await call('Runtime.enable');await call('Network.enable');
 await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('arenapulse_lang',new URL(location.href).searchParams.get('_release_lang')||'vi')}catch{}`});
 await call('Emulation.setDeviceMetricsOverride',{width:390,height:1050,deviceScaleFactor:1,mobile:true});
 await call('Page.navigate',{url:'https://arenapulse.online/login'});
 check('production login renders security widget',await until(`!!document.querySelector('[data-turnstile-widget]')&&!!window.turnstile&&['ready','verified','complete'].includes(document.querySelector('[data-turnstile-state]')?.dataset.turnstileState)`,35));
 check('production mobile layout has no horizontal overflow',await evaluate('document.documentElement.scrollWidth<=innerWidth'));
 check('Google sign-in remains available',await evaluate(`![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Google')).disabled`));
 const solved=await until(`(()=>{try{return !!window.turnstile?.getResponse()}catch{return false}})()`,65);report.challengeSolved=solved;
 if(solved){
  const validation=await evaluate(`(async()=>{const token=window.turnstile.getResponse();const body={username:'release_check_'+crypto.randomUUID().replaceAll('-',''),password:'SyntheticUnknownAccount!2026',turnstileToken:token};const first=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const a=await first.json();const second=await fetch('/api/v1/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const b=await second.json();return {firstStatus:first.status,firstCode:a.code,replayStatus:second.status,replayCode:b.code}})()`);
  report.realTokenValidation=validation;
  check('real Cloudflare token reaches credential validation',validation.firstStatus===401&&validation.firstCode==='AUTH_INVALID_CREDENTIALS');
  check('real token replay is rejected',validation.replayStatus===403&&validation.replayCode==='AUTH_TURNSTILE_INVALID');
 }else{
  report.realTokenValidation={status:'not-verified',reason:'Managed challenge did not automatically complete in the disposable browser; no CAPTCHA bypass or fake callback attempted.'};
 }
 for(const [width,mobile,language] of [[390,true,'vi'],[1440,false,'vi'],[360,true,'en']]){
  await call('Emulation.setDeviceMetricsOverride',{width,height:1050,deviceScaleFactor:1,mobile});
  if(language==='en'){await call('Page.navigate',{url:'https://arenapulse.online/login?_release_lang=en'});check('English production login renders widget',await until(`!!document.querySelector('[data-turnstile-widget]')&&!!window.turnstile&&['ready','verified','complete'].includes(document.querySelector('[data-turnstile-state]')?.dataset.turnstileState)`,35));}
  await pause(900);check('layout fits '+width+' '+language,await evaluate('document.documentElement.scrollWidth<=innerWidth'));
  const shot=await call('Page.captureScreenshot',{format:'png'});const name='public-login-'+width+'-'+language+'.png';await writeFile(evidence+'/'+name,Buffer.from(shot.data,'base64'));report.screenshots.push(name);
 }
 check('no unhandled application exceptions',report.appExceptions.length===0);report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.message;process.exitCode=1;if(call){try{const shot=await call('Page.captureScreenshot',{format:'png'});await writeFile(evidence+'/public-diagnostic.png',Buffer.from(shot.data,'base64'));report.screenshots.push('public-diagnostic.png')}catch{}}}
finally{
 await writeFile(evidence+'/browser-public.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({status:report.status,checks:report.checks.length,challengeSolved:report.challengeSolved,error:report.error,realTokenValidation:report.realTokenValidation}));
 if(ws)ws.close();if(browser){browser.kill('SIGTERM');await pause(1200)}if(profile)await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:250});
}
