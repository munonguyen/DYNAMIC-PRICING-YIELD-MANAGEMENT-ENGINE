import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
const R=process.argv[2],origin='https://arenapulse.online',out=R+'/browser-public';await mkdir(out,{recursive:true});
const expected=(await readFile(R+'/frontend/dist/index.html','utf8')).match(/src="(\/assets\/[^\"]+)"/)[1];
const checks=[],errors=[],httpFailures=[],blocked=[],shots=[];let ws,chrome,profile,failure;const delay=ms=>new Promise(r=>setTimeout(r,ms));
const check=(name,ok,details)=>{checks.push({name,passed:!!ok,...(details?{details}:{})});if(!ok)throw Error(name)};
try{
 profile=await mkdtemp(tmpdir()+'/arena-release-chrome-');chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<100;i++){try{port=(await readFile(profile+'/DevToolsActivePort','utf8')).split('\n')[0];if(port)break}catch{}await delay(100)}if(!port)throw Error('Scratch Chrome failed to start');
 const tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let id=0;const pending=new Map();const call=(method,params={})=>new Promise((resolve,reject)=>{const myId=++id,timer=setTimeout(()=>{pending.delete(myId);reject(Error('CDP timeout '+method))},25000);pending.set(myId,{resolve,reject,timer});ws.send(JSON.stringify({id:myId,method,params}))});
 ws.addEventListener('message',async event=>{const m=JSON.parse(event.data);if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}}
 else if(m.method==='Runtime.exceptionThrown')errors.push({text:m.params.exceptionDetails.text,type:m.params.exceptionDetails.exception?.className});
 else if(m.method==='Network.responseReceived'&&m.params.response.status>=400){const u=new URL(m.params.response.url);httpFailures.push({status:m.params.response.status,path:u.pathname})}
 else if(m.method==='Fetch.requestPaused'){const p=m.params;if(['GET','HEAD','OPTIONS'].includes(p.request.method))await call('Fetch.continueRequest',{requestId:p.requestId}).catch(()=>{});else{blocked.push({method:p.request.method,path:new URL(p.request.url).pathname});await call('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'}).catch(()=>{})}}
 });
 const ev=async code=>{const x=await call('Runtime.evaluate',{expression:code,returnByValue:true,awaitPromise:true});if(x.exceptionDetails)throw Error('Browser evaluate failed');return x.result?.value};
 const wait=async code=>{for(let i=0;i<160;i++){const x=await ev(code);if(x)return x;await delay(150)}throw Error('UI wait timed out: '+code.slice(0,100))};
 const shot=async name=>{const x=await call('Page.captureScreenshot',{format:'png'});await writeFile(out+'/'+name+'.png',Buffer.from(x.data,'base64'));shots.push(name+'.png')};
 await call('Page.enable');await call('Runtime.enable');await call('Network.enable');await call('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
 await call('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.clear();localStorage.setItem('arenapulse_lang',new URL(location.href).searchParams.get('_qa_lang')||'vi')}catch{}"});
 for(const width of [1440,390])for(const lang of ['vi','en']){
  const locale=JSON.parse(await readFile(R+'/frontend/src/shared/i18n/locales/'+lang+'.json','utf8')),forgot=locale.auth.forgotPassword;
  await call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600});await call('Page.navigate',{url:origin+'/login?_qa_lang='+lang});
  await wait(`document.querySelector('#root')?.children.length>0 && [...document.scripts].some(s=>s.src.endsWith(${JSON.stringify(expected)}))`);
  await wait(`!![...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(forgot)})`);
  check('new login entry rendered '+width+' '+lang,true);
  const geometry=await ev('({viewport:innerWidth,width:document.documentElement.scrollWidth})');check('login no horizontal overflow '+width+' '+lang,geometry.width<=geometry.viewport,geometry);
  await wait(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Google'));return !!b&&!b.disabled&&b.getBoundingClientRect().width>0})()`);
  check('Google sign-in visible and enabled '+width+' '+lang,await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Google'));return !!b&&!b.disabled&&b.getBoundingClientRect().width>0})()`));
  if(lang==='vi')await shot('login-'+width);
  await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(forgot)}).click()`);
  await wait(`!!document.querySelector('#password-reset-email')`);
  check('password reset email form opened '+width+' '+lang,await ev(`document.querySelector('#password-reset-email').type==='email' && !!document.querySelector('#password-reset-title')`));
  const resetgeometry=await ev('({viewport:innerWidth,width:document.documentElement.scrollWidth})');check('reset no horizontal overflow '+width+' '+lang,resetgeometry.width<=resetgeometry.viewport,resetgeometry);
  check('reset does not expose OTP or password fields before challenge '+width+' '+lang,await ev(`!document.querySelector('#password-reset-code')&&!document.querySelector('#password-reset-new')`));
  if(lang==='vi')await shot('password-reset-'+width);
  const back=locale.auth.passwordReset.backToLogin;
  const backClicked=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(back)});if(!b)return false;b.click();return true})()`);
  check('back to login control works '+width+' '+lang,backClicked);await wait(`!document.querySelector('#password-reset-email')&&!!document.querySelector('input[type=password]')`);
 }
 await call('Page.navigate',{url:origin+'/?_qa_lang=vi'});await wait(`!!document.querySelector('#root')?.children.length`);await delay(500);check('public homepage renders',await ev(`document.body.innerText.length>150`));
 check('no unhandled browser application exceptions',errors.length===0,{count:errors.length});check('browser made no business write requests',blocked.length===0,{count:blocked.length});
}catch(e){failure=e.stack||String(e)}
finally{
 const result={status:failure?'FAIL':'PASS',passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,checks,screenshots:shots,appRuntimeExceptions:errors,httpFailures,blockedNonReadRequests:blocked,browser:'Separate throwaway Chrome profile; no user profile/cookies; destroyed after run',scope:'Public login/reset UI navigation in Vietnamese/English at 1440 and390px; no login, registration, OTP requests or payment actions',...(failure?{error:failure}:{})};await writeFile(out+'/validation.json',JSON.stringify(result,null,2));console.log(JSON.stringify({status:result.status,passed:result.passed,failed:result.failed,httpFailures,error:failure,screenshots:shots}));if(ws)ws.close();if(chrome){chrome.kill('SIGTERM');await delay(400)}if(profile)await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});if(failure)process.exitCode=1;
}
