// Local fixture UI QA only. Separate scratch Chrome; no accounts or payment APIs.
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const out=resolve('docs/assets/metered-rental-2026-12-01/final-ui');
await mkdir(out,{recursive:true});
const profile=await mkdtemp(tmpdir()+'/arena-metered-review-');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[],apiRequests=[],checks=[],shots=[];
let chrome,vite,ws,cdp,ev;
const record=(name,pass,detail='')=>{checks.push({name,pass,detail});console.log(pass?'PASS':'FAIL',name,detail);};
async function wait(expr,label){for(let i=0;i<100;i++){if(await ev(expr))return;await pause(75);}throw Error('Timeout: '+label);}
async function click(text){
 const expr=`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('missing '+${JSON.stringify(text)}); b.click();return true;})()`;
 await ev(expr);await pause(75);
}
async function scenario(prefix){
 await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith(${JSON.stringify(prefix)}));if(!b)throw Error('scenario missing');b.click()})()`);await pause(150);
}
async function screenshot(name){
 const file=resolve(out,name+'.png');
 const size=await ev('({width:innerWidth,height:document.documentElement.scrollHeight})');
 const data=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,...size,scale:1}});
 await writeFile(file,Buffer.from(data.data,'base64'));shots.push(file);
}
try{
 vite=spawn(resolve('frontend/node_modules/.bin/vite'),['--host','127.0.0.1','--port','15177','--strictPort'],{cwd:resolve('frontend'),stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:15177/metered-rental-preview.html')).ok)break;}catch{}await pause(100);}
 chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let port;for(let i=0;i<100;i++){try{port=(await readFile(profile+'/DevToolsActivePort','utf8')).split('\n')[0];if(port)break;}catch{}await pause(100);}assert(port);
 const targets=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise(r=>ws.addEventListener('open',r,{once:true}));
 let nextId=1;const pending=new Map();
 ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.id&&pending.has(m.id)){const {resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);if(m.method==='Network.requestWillBeSent'&&/\/api\//.test(m.params.request.url))apiRequests.push(m.params.request.url);});
 cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=nextId++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
 await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
 await cdp('Page.navigate',{url:'http://127.0.0.1:15177/metered-rental-preview.html'});
 await wait("document.body.innerText.includes('BẢN XEM TRƯỚC')",'preview root');
 await pause(500);
 const buttons=await ev("[...document.querySelectorAll('button')].map(b=>({text:b.textContent.trim(),disabled:b.disabled}))");
 await writeFile(out+'/browser-initial-buttons.json',JSON.stringify(buttons,null,2));
 record('preview disclaimer',await ev("document.body.innerText.includes('chưa kết nối thanh toán')"));
 record('initial final amounts',await ev("['300.000','250.000','150.000','Chờ hoàn'].every(x=>document.body.innerText.includes(x))"));
 const roleButtons=buttons.filter(b=>['Khách hàng','Nhân viên START/STOP','Chủ sân Settings'].includes(b.text)).map(b=>b.text);
 for(const [width,height,mobile]of[[1440,1100,false],[390,844,true],[360,800,true]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  for(const role of roleButtons){await click(role);await ev('window.scrollTo(0,0)');await pause(80);const dimensions=await ev('({viewport:innerWidth,document:document.documentElement.scrollWidth})');record('no horizontal overflow '+role+' '+width,dimensions.document<=width,JSON.stringify(dimensions));const clipped=await ev("[...document.querySelectorAll('button,input,select')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left < -1||r.right>innerWidth+1)}).map(e=>e.textContent.trim()||e.id)");record('controls inside viewport '+role+' '+width,clipped.length===0,JSON.stringify(clipped));await screenshot('web-'+roleButtons.indexOf(role)+'-'+width);}
 }
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 if(roleButtons.includes('Khách hàng'))await click('Khách hàng');
 await scenario('6.');
 record('settled voucher immutable',await ev("(()=>{const i=document.querySelector('#metered-voucher-input');return !!i&&i.disabled})()"));
 record('settled cap immutable',await ev("[...document.querySelectorAll('[role=radio]')].every(b=>b.disabled)"));
 await scenario('1.');
 await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('OLD50'));if(b)b.click();})()");await pause(600);
 record('expired voucher feedback',await ev("document.body.innerText.includes('Mã đã hết hạn')"));
 await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('KHONGTONTAI'));if(b)b.click();})()");await pause(600);
 record('invalid voucher feedback',await ev("document.body.innerText.includes('Mã không hợp lệ')"));
 await scenario('2.');
 if(roleButtons.includes('Nhân viên START/STOP'))await click('Nhân viên START/STOP');
 await click('Bắt đầu thuê (START)');
 record('START requires explicit confirmation',await ev("!!document.querySelector('[role=dialog]') && ![...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Bắt đầu thuê (START)').disabled"));
 await click('Xác nhận Bắt đầu thuê');
 await wait("!document.querySelector('[role=dialog]')",'START committed');
 record('START cannot repeat',await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Bắt đầu thuê (START)').disabled"));
 await click('Khách hàng');
 record('START begins at zero elapsed and 21h',await ev("[...document.querySelectorAll('h3')].some(h=>h.textContent.includes('00:00:')) && document.body.innerText.includes('21:00:00')"));
 await screenshot('started-zero-390');
 await click('Nhân viên START/STOP');
 await click('Kết thúc thuê (STOP)');
 let statement=await ev("document.querySelector('[role=dialog]').innerText");
 record('immediate STOP respects minimum minute and voucher threshold',statement.includes('1 phút')&&statement.includes('1.667')&&statement.includes('398.333')&&!statement.includes('-50.000'),statement);
 record('immediate STOP labels min-spend voucher ineligible',statement.includes('Không đủ điều kiện'),statement);
 await screenshot('stop-immediate-390');
 await click('Xác nhận Kết thúc thuê (STOP)');
 await wait("!document.querySelector('[role=dialog]')",'STOP committed');
 record('STOP cannot repeat or restart',await ev("[...document.querySelectorAll('button')].filter(b=>['Bắt đầu thuê (START)','Kết thúc thuê (STOP)'].includes(b.textContent.trim())).every(b=>b.disabled)"));
 await scenario('2.');
 await click('Mô phỏng thiếu tiền trả trước');
 record('insufficient funding blocks START',await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Bắt đầu thuê (START)').disabled"));
 const clearButton=await ev("[...document.querySelectorAll('button')].find(b=>/Xóa|Reset|Bỏ cảnh báo/i.test(b.textContent))?.textContent.trim()");
 if(!clearButton)throw Error('Missing fixture guard clear');
 await click(clearButton);
 await click('Bắt đầu thuê (START)');
 record('CLEAR restores actual fixture funding',await ev("document.querySelector('[role=dialog]').innerText.includes('400.000')"));
 await scenario('2.');
 const guardButton=await ev("[...document.querySelectorAll('button')].find(x=>/mất mạng|OFFLINE/i.test(x.textContent))?.textContent.trim()");
 if(guardButton){await click(guardButton);record('offline blocks staff actions',await ev("(()=>{const bs=[...document.querySelectorAll('button')].filter(b=>['Bắt đầu thuê (START)','Kết thúc thuê (STOP)'].includes(b.textContent.trim()));return bs.length===2&&bs.every(b=>b.disabled)})()"));}
 await scenario('3.');
 await click('Kết thúc thuê (STOP)');
 statement=await ev("document.querySelector('[role=dialog]').innerText");
 record('STOP uses 3h30 server time across midnight',statement.includes('3 giờ 30 phút')&&statement.includes('350.000')&&statement.includes('100.000')&&statement.includes('00:30:00'),statement);
 await screenshot('stop-3h30-voucher-390');
 await click('Xác nhận Kết thúc thuê (STOP)');
 await wait("!document.querySelector('[role=dialog]')",'3h30 STOP committed');
 await click('Khách hàng');
 record('STOP leaves refund due without claiming paid',await ev("(()=>{const s=document.querySelector('[aria-labelledby=settlement-summary-heading]');return s.innerText.includes('100.000')&&s.innerText.includes('Trạng thái hoàn tiền: Chờ hoàn')&&!s.innerText.includes('Trạng thái hoàn tiền: Đã hoàn')})()"));
 await scenario('3.');
 if(roleButtons.includes('Khách hàng'))await click('Khách hàng');
 await ev("[...document.querySelectorAll('button')].find(b=>/^Gỡ/.test(b.textContent.trim()))?.click()");await pause(100);
 if(roleButtons.includes('Nhân viên START/STOP'))await click('Nhân viên START/STOP');
 await click('Kết thúc thuê (STOP)');
 const stopPreview=await ev("document.querySelector('[role=dialog]')?.innerText || document.body.innerText");
 record('STOP uses current voucher state',!stopPreview.includes('ARENA50')&&stopPreview.includes('350.000')&&stopPreview.includes('50.000'),stopPreview.slice(-900));
 const clippedStatement=await ev("[...document.querySelectorAll('[role=dialog] dd')].filter(e=>{const r=e.getBoundingClientRect();return r.left<0||r.right>innerWidth}).map(e=>e.textContent)");
 record('STOP statement values inside mobile viewport',clippedStatement.length===0,JSON.stringify(clippedStatement));
 await screenshot('stop-no-voucher-390');
 await scenario('1.');
 await click('Khách hàng');
 await ev("[...document.querySelectorAll('[role=radio]')].find(b=>b.innerText.startsWith('2 giờ'))?.click()");
 record('cap change preserves pending versus verified funds',await ev("document.body.innerText.includes('200.000')&&document.body.innerText.includes('23:00')&&document.body.innerText.includes('Đã xác thực thực tế: 0')"));
 await ev("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('OLD50'))?.click()");
 await scenario('4.');await pause(500);
 record('old voucher response cannot change completed scenario',await ev("document.body.innerText.includes('150.000')&&document.body.innerText.includes('Đã áp dụng')&&!document.body.innerText.includes('Mã đã hết hạn')"));
 record('no uncaught browser exception',errors.length===0,JSON.stringify(errors));
 record('preview makes no payment/application API requests',apiRequests.length===0,JSON.stringify(apiRequests));
 await writeFile(out+'/browser-dom.txt',await ev('document.body.innerText'));
}catch(error){errors.push(String(error));console.error(error.stack);process.exitCode=1;}
finally{
 await writeFile(out+'/browser-results.json',JSON.stringify({scope:'Dev fixture UI in isolated headless Chrome; not real payment or native device/camera QA',checks,errors,apiRequests,screenshots:shots},null,2)+'\n');
 if(checks.some(c=>!c.pass)||errors.length)process.exitCode=1;
 ws?.close();chrome?.kill('SIGTERM');vite?.kill('SIGTERM');
 await pause(300);await rm(profile,{recursive:true,force:true});
}
