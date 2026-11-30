/** Real checkout + staff scanner components, real local Spring HTTP API and PostgreSQL.
 * Only bank callbacks and camera media are synthetic. Never point this at production. */
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {createHash,createHmac} from 'node:crypto';
import assert from 'node:assert/strict';
const fixture=JSON.parse(await readFile(process.argv[2],'utf8'));
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture.api),'Local API only');
const root=resolve('frontend'), out=resolve('docs/assets/payment-roleplay');
await mkdir(out,{recursive:true});
const profile=await mkdtemp(tmpdir()+'/arenapulse-roleplay-browser-');
const files=['__qa-roleplay.html','__qa-roleplay.tsx','__qa-roleplay-data.json'];
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const results=process.env.ARENA_ROLEPLAY_RESUME_RESULTS==='1' ? JSON.parse(await readFile(out+'/browser-results.json','utf8').catch(()=>'{"cases":[]}')).cases : [],exceptions=[];let chrome,vite,ws,cdp,evaluate;
const api=async(path,token,body,expected=200)=>{
 const r=await fetch(fixture.api+path,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:token.startsWith('Basic ')?token:'Bearer '+token}:{}),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const raw=await r.text();assert.equal(r.status,expected,path+': '+raw);return raw?JSON.parse(raw):null;
};
const status=c=>api('/api/v1/bookings/'+c.hold.reservationId+'/payment-status',c.user.accessToken);
const bankToken=async()=>{const t=await api('/api/v1/payments/vietqr/api/token_generate','Basic '+Buffer.from('fixture-vietqr-callback:fixture-vietqr-callback-secret').toString('base64'),{});return t.access_token;};
const hmac=(text,key,algorithm='sha256')=>createHmac(algorithm,key).update(text).digest('hex');
async function credit(c,s,provider=c.provider,balance=false){
 const p=balance?s.balancePayment:s;const reference=balance?p.reference:p.providerReference;const amount=balance?p.amount:p.requestedAmount;
 if(provider==='VIETQR_NAPAS'){
  const q=balance?p.qr:p.paymentQr;const tx='browser-'+c.id+'-'+Date.now();
  await api('/api/v1/payments/vietqr/bank/api/transaction-sync',await bankToken(),{bankaccount:'10000001',amount,transType:'C',content:q.transfer.content,transactionid:tx,transactiontime:Date.now(),referencenumber:tx,orderId:reference});
 } else if(provider==='MOMO_WALLET'){
  const extraData=Buffer.from(c.hold.reservationId).toString('base64'),time=Date.now();
  const b={partnerCode:'ARENA_MOMO_TEST',orderId:reference,requestId:reference,amount,orderInfo:'Dat san',orderType:'momo_wallet',transId:time,resultCode:0,message:'Fixture',payType:'qr',responseTime:time,extraData};
  const raw='accessKey=arena-momo-fixture-access&amount='+amount+'&extraData='+extraData+'&message=Fixture&orderId='+reference+'&orderInfo=Dat san&orderType=momo_wallet&partnerCode=ARENA_MOMO_TEST&payType=qr&requestId='+reference+'&responseTime='+time+'&resultCode=0&transId='+time;
  b.signature=hmac(raw,'arena-momo-fixture-secret');await api('/api/v1/payments/momo/ipn',null,b,204);
 } else {
  const params={vnp_TmnCode:'ARENA_TEST',vnp_TxnRef:reference,vnp_Amount:String(amount*100),vnp_ResponseCode:'00',vnp_TransactionStatus:'00',vnp_TransactionNo:String(Date.now())};
  const raw=new URLSearchParams(Object.entries(params).sort(([a],[b])=>a.localeCompare(b))).toString();
  const signed=raw+'&vnp_SecureHash='+hmac(raw,'arena-test-vnpay-fixture-key','sha512');
  const returned=await api('/api/v1/payments/vnpay/return?'+signed);
  assert.equal((await status(c)).paidAmount,0,'Browser return must not collect');
  const ipn=await api('/api/v1/payments/vnpay/ipn?'+signed);assert.equal(ipn.RspCode,'00');
  assert.equal((await api('/api/v1/payments/vnpay/ipn?'+signed)).RspCode,'02');
 }
}
function tlv(data){const o={};let i=0;while(i<data.length){const tag=data.slice(i,i+2),n=Number(data.slice(i+2,i+4));assert(Number.isInteger(n)&&n>=0&&i+4+n<=data.length,'TLV bounds');o[tag]=data.slice(i+4,i+4+n);i+=n+4;}assert.equal(i,data.length);return o;}
function verifyVietQr(data,amount,content){
 const fields=tlv(data);assert.equal(fields['54'],String(amount));assert.equal(fields['53'],'704');assert.equal(fields['58'],'VN');
 const merchant=tlv(fields['38']);assert.equal(merchant['00'],'A000000727');assert.equal(merchant['02'],'QRIBFTTA');
 const account=tlv(merchant['01']);assert.equal(account['00'],'970422');assert.equal(account['01'],'10000001');assert.notEqual(account['01'],'9990001122');assert.equal(tlv(fields['62'])['08'],content);
 let crc=65535;for(const b of Buffer.from(data.slice(0,-4))){crc^=b<<8;for(let i=0;i<8;i++)crc=(crc&32768)?(crc<<1)^0x1021:crc<<1;crc&=65535;}
 assert.equal(fields['63'],crc.toString(16).toUpperCase().padStart(4,'0'));return {amount,bankBin:account['00'],account:account['01'],content,crc:fields['63']};
}
try{
 await writeFile(root+'/'+files[2],JSON.stringify(fixture));
 await writeFile(root+'/'+files[0],'<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__qa-roleplay.tsx"></script></body></html>');
 await writeFile(root+'/'+files[1],`
import React from 'react';import{createRoot}from'react-dom/client';import'/src/index.css';
import{BookingPipelineAndQrSection}from'/src/web/roles/user/components/BookingPipelineAndQrSection';
import{QrCheckInScannerModal}from'/src/web/roles/staff/components/QrCheckInScannerModal';
import{marketplaceApi}from'/src/shared/api/marketplaceApi';import jsQR from'jsqr';
const f=await(await fetch('/__qa-roleplay-data.json')).json();const p=new URLSearchParams(location.search),c=f.cases.find(x=>x.id===p.get('case')),staff=p.get('role')==='staff';
localStorage.setItem('arenapulse_lang','vi');marketplaceApi.setAccessToken(staff?f.staffToken:c.user.accessToken);
window.__roleplay={ready:false,confirmed:false,decode:async data=>{const img=new Image();img.src=data;await img.decode();const can=document.createElement('canvas');can.width=img.width;can.height=img.height;const ctx=can.getContext('2d');ctx.drawImage(img,0,0);return jsQR(ctx.getImageData(0,0,can.width,can.height).data,can.width,can.height)?.data;}};
const h=c.hold;const listing={groupId:h.groupId,groupCode:'PB',groupName:'Sân kiểm thử thanh toán',tenantId:'00000000-0000-0000-0000-000000000001',venueName:'ArenaPulse QA',venueAddress:'Môi trường kiểm thử cô lập',city:'HCM',district:'1',sportCode:'PICKLEBALL',sportName:'Pickleball',basePrice:h.lockedPrice,minPrice:h.lockedPrice,maxPrice:h.lockedPrice,depositPercent:c.percent,slotMinutes:60,checkinMode:'QR_STAFF',balancePaymentMode:c.mode,upcomingSlots:[],addOnServices:[]};
const quote={groupId:h.groupId,slotStart:h.slotStart,slotEnd:h.slotEnd,currentPrice:h.lockedPrice,priceLockToken:'already-held-through-real-booking-service',expiresAt:h.holdExpiresAt,audit:{basePrice:h.lockedPrice,timeMultiplier:1,matrixMultiplier:1,contextMultiplier:1,rawPrice:h.lockedPrice,clampedPrice:h.lockedPrice,occupancyPercentage:0,leadHours:24,calculatedAt:new Date().toISOString()}};
createRoot(document.getElementById('root')).render(staff?<QrCheckInScannerModal open allowedModes={['SCANNER']} providerOrders={[]} activeVenueName="ArenaPulse QA" onClose={()=>{}} onConfirmCheckIn={()=>{window.__roleplay.confirmed=true;}}/>:<BookingPipelineAndQrSection activeListing={listing} activeQuote={quote} session={c.user} venueAnnouncements={[]} onBackToCourts={()=>{}} onOpenAnnouncementsPage={()=>{}} holdResult={h} cancelResult={null} busyStep={null} countdownLabel="09:45" onHoldSlot={async()=>{throw Error('Fixture already has a real hold')}} courtPicker={{selection:null,onSelect:()=>{},revision:0}} onCancelBooking={async()=>{}} onResetFlow={()=>{}}/>);window.__roleplay.ready=true;
`);
 vite=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5188','--strictPort'],{cwd:root,env:{...process.env,VITE_API_TARGET:fixture.api},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch('http://127.0.0.1:5188/@vite/client')).ok)break;}catch{}await delay(100);}
 chrome=spawn(process.env.ARENA_CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
 let debugPort;for(let i=0;i<100;i++){try{debugPort=(await readFile(profile+'/DevToolsActivePort','utf8')).split('\n')[0];if(debugPort)break;}catch{}await delay(100);}assert(debugPort);
 const targets=await(await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let next=1;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')exceptions.push(m.params.exceptionDetails);};
 cdp=(method,params={})=>new Promise((r,j)=>{const id=next++;pending.set(id,{resolve:r,reject:j});ws.send(JSON.stringify({id,method,params}));});
 evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
 const wait=async(expression,label)=>{for(let i=0;i<150;i++){if(await evaluate(expression))return;await delay(100);}throw Error('Timeout '+label);};
 const button=text=>`[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(text)}))`;
 const click=async text=>{await wait(`!!${button(text)}`,'button '+text);assert(!await evaluate(`${button(text)}.disabled`),'Button disabled '+text);await evaluate(`${button(text)}.click()`);await delay(100);};
 const input=async(selector,value)=>evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 const open=async(c,role='user')=>{await cdp('Page.navigate',{url:'http://127.0.0.1:5188/__qa-roleplay.html?case='+c.id+'&role='+role});await wait('window.__roleplay?.ready','component');await delay(500);};
 const screenshot=async(name,selector)=>{
  if(selector)await evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
  await delay(650);let options={format:'png'};
  if(selector){const r=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}})()`);options={...options,clip:r,captureBeyondViewport:true};}
  const r=await cdp('Page.captureScreenshot',options);const path=out+'/'+name+'.png';await writeFile(path,Buffer.from(r.data,'base64'));return{path,data:'data:image/png;base64,'+r.data};
 };
 const ticketSelector="svg:has(title)";
 const actualTicketSvg=()=>evaluate(`(()=>{const e=[...document.querySelectorAll('svg')].find(e=>e.querySelector('title')?.textContent==='Vé QR nhận sân');if(!e)return false;e.id='roleplay-ticket-svg';return true})()`);
 for(const c of fixture.cases){
  await open(c);
  await wait("document.body.innerText.includes('Đang dùng email trong hồ sơ đã xác thực')", 'verified profile email');
  await input('#booker-phone', '912345678');
  if(c.provider==='DIRECT')await click('Thanh toán tại sân');
  if(c.id==='full')await click('Trả đủ tiền sân');
  if(c.provider==='MOMO_WALLET')await click('Ví MoMo');
  if(c.provider==='VNPAY_ESCROW')await click('Cổng VNPAY');
  await evaluate("(()=>{const e=document.querySelector('input[name=escrowRulesAccepted]');if(e&&!e.checked)e.click()})()");
  if(c.provider==='DIRECT')await click('Xác nhận đặt sân · Trả tại quầy');else await click(c.provider==='VNPAY_ESCROW'?'Thanh toán qua VNPAY ·':'Tạo mã QR ·');
  let s;for(let i=0;i<100;i++){s=await status(c);if(s.paymentStatus===(c.provider==='DIRECT'?'NO_DEPOSIT':'PENDING'))break;await delay(100);}
  let paymentDetails=null;
  if(c.provider!=='DIRECT'){
   assert.equal(s.paymentStatus,'PENDING');assert.equal(s.paidAmount,0);assert.equal(s.reservationStatus,'HELD');
   await wait("!!document.querySelector('section[aria-label=\"Quét QR thanh toán\"] svg:has(title)')",'payment QR');
   const shot=await screenshot('payment-'+c.id,'section[aria-label="Quét QR thanh toán"] svg:has(title)');
   s=await status(c);const decoded=await evaluate(`window.__roleplay.decode(${JSON.stringify(shot.data)})`);assert.equal(decoded,s.paymentQr.payload,'Rendered payment QR must equal server payload');
   if(c.provider==='VIETQR_NAPAS')paymentDetails=verifyVietQr(decoded,s.requestedAmount,s.paymentQr.transfer.content);
   if(c.provider==='MOMO_WALLET'){assert.equal(decoded,'https://roleplay.example.test/momo/'+s.providerReference);paymentDetails={order:s.providerReference,amount:s.requestedAmount};}
   if(c.provider==='VNPAY_ESCROW'){const url=new URL(decoded);assert.equal(url.searchParams.get('vnp_TxnRef'),s.providerReference);assert.equal(Number(url.searchParams.get('vnp_Amount')),s.requestedAmount*100);const signed=new URLSearchParams(url.search);const hash=signed.get('vnp_SecureHash');signed.delete('vnp_SecureHash');const raw=new URLSearchParams([...signed].sort(([a],[b])=>a.localeCompare(b))).toString();assert.equal(hash,hmac(raw,'arena-test-vnpay-fixture-key','sha512'));paymentDetails={order:s.providerReference,amountVnd:s.requestedAmount,vnpAmount:s.requestedAmount*100};}
   const invalid=await api('/api/v1/checkins/inspect',fixture.staffToken,{qrToken:decoded});assert.equal(invalid.valid,false,'Bank QR must not be a court pass');
   await credit(c,s);await click('Kiểm tra trạng thái thanh toán');
  }
  if(c.id==='onlineBalance'){
   await wait("!!document.querySelector('section[aria-label=\"Thanh toán phần còn lại\"]')",'balance selector');
   const t=(await api('/api/v1/bookings/my-tickets?reservationId='+c.hold.reservationId,c.user.accessToken))[0];
   const pendingInspect=await api('/api/v1/checkins/inspect',fixture.staffToken,{qrToken:t.qrToken});assert.equal(pendingInspect.valid,false);assert.equal(pendingInspect.verdictCode,'BALANCE_UNPAID');
   await click('Tạo mã VietQR ·');s=await status(c);assert.equal(s.balancePayment.state,'PENDING');
   const response=await fetch(fixture.api+'/api/v1/checkins/scan',{method:'POST',headers:{Authorization:'Bearer '+fixture.staffToken,'Content-Type':'application/json'},body:JSON.stringify({qrToken:t.qrToken,phoneLast4:'5678',counterAmount:180000})});assert.equal(response.status,409);
   await wait("!!document.querySelector('section[aria-label=\"Thanh toán phần còn lại\"] svg:has(title)')",'balance QR');
   const shot=await screenshot('balance-'+c.id,'section[aria-label="Thanh toán phần còn lại"] svg:has(title)');s=await status(c);const decoded=await evaluate(`window.__roleplay.decode(${JSON.stringify(shot.data)})`);assert.equal(decoded,s.balancePayment.qr.payload);verifyVietQr(decoded,180000,s.balancePayment.qr.transfer.content);
   await credit(c,s,'VIETQR_NAPAS',true);await delay(2300);await click('Kiểm tra trạng thái thanh toán');
  }
  await wait("!![...document.querySelectorAll('svg')].find(e=>e.querySelector('title')?.textContent==='Vé QR nhận sân')",'issued court QR');await actualTicketSvg();
  await cdp('Emulation.setDeviceMetricsOverride',{width:430,height:932,deviceScaleFactor:2,mobile:true});await delay(300);
  const ticketShot=await screenshot('ticket-'+c.id,'#roleplay-ticket-svg');const qr=await evaluate(`window.__roleplay.decode(${JSON.stringify(ticketShot.data)})`);
  const ticket=(await api('/api/v1/bookings/my-tickets?reservationId='+c.hold.reservationId,c.user.accessToken))[0];assert.equal(qr,ticket.qrToken,'Rendered ticket matches actual server ticket');
  const [payload,signature]=qr.split('.');assert.equal(signature,createHmac('sha256','RoleplayQrSecretKeyDistinctHMAC256TestingOnlyNeverForProduction!').update(payload).digest('base64url'));
  const parsed=JSON.parse(Buffer.from(payload,'base64url'));assert.equal(parsed.reservationId,c.hold.reservationId);assert.equal(parsed.tenantId,'00000000-0000-0000-0000-000000000001');assert.equal(parsed.purpose,'QR_CHECKIN');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});await open(c,'staff');
  if(c.id==='deposit40'){
   await evaluate(`navigator.mediaDevices.getUserMedia=async()=>{const img=new Image();img.src=${JSON.stringify(ticketShot.data)};await img.decode();const canvas=document.createElement('canvas');canvas.width=640;canvas.height=640;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,640,640);ctx.imageSmoothingEnabled=false;ctx.drawImage(img,64,64,512,512);window.__roleplay.cameraCanvas=canvas;return canvas.captureStream(12);}`);await click('Bật Camera');
  }else{
   const doc=await cdp('DOM.getDocument');const node=await cdp('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'input[type=file]'});assert(node.nodeId);await cdp('DOM.setFileInputFiles',{nodeId:node.nodeId,files:[ticketShot.path]});
  }
  await wait("!!document.querySelector('input[placeholder=\"Nhập 4 số cuối SĐT khách đọc…\"]')",'staff image decoded and valid inspect');
  assert.equal((await status(c)).reservationStatus,'CONFIRMED','A scan/inspect alone must not check in or collect');
  await input('input[placeholder="Nhập 4 số cuối SĐT khách đọc…"]','0000');await click('Xác nhận thu');await delay(150);assert.equal((await status(c)).reservationStatus,'CONFIRMED');
  await input('input[placeholder="Nhập 4 số cuối SĐT khách đọc…"]','5678');await screenshot('staff-before-'+c.id);await click('Xác nhận thu');await wait('window.__roleplay.confirmed','atomic cash + check-in confirmation');
  const done=await status(c);assert.equal(done.reservationStatus,'COMPLETED');assert.equal(done.remainingAtVenue,0);assert.equal(done.lockedPrice,300000);
  const cash=300000-done.paidAmount;assert.equal(done.paidAtVenue,cash);
  await wait("document.body.innerText.includes('Đã xác nhận nhận sân và thanh toán')",'staff success heading');
  assert(!await evaluate("document.body.innerText.includes('Không đủ điều kiện mở sân')"),'Success must not render as failure');
  assert(await evaluate("[...document.querySelectorAll('span')].find(e=>e.textContent==='Tiền sân còn lại')?.nextElementSibling?.textContent.trim().match(/^0[^0-9]*$/)"),'Staff remaining must be zero');
  await screenshot('staff-success-'+c.id);await click('Kiểm tra');
  await wait("document.body.innerText.includes('Không đủ điều kiện mở sân')",'repeated scan rejected');
  assert(!await evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Xác nhận thu'))"),'Used pass cannot confirm a second receipt');
  await screenshot('staff-replay-'+c.id);
  await open(c);await wait("document.body.innerText.includes('Đã thanh toán đủ tiền sân.')",'customer completed');
  if(cash>0){await wait("document.body.innerText.includes('Tổng giá tiền sân đã khóa')",'frozen price after cash');assert.match(await evaluate('document.body.innerText'),/Tổng giá tiền sân đã khóa 300[.,]000/);}
  await evaluate("document.querySelector('[role=status]')?.scrollIntoView({block:'center'})");await screenshot('customer-success-'+c.id);
  const old=results.findIndex(r=>r.case===c.id);if(old>=0)results.splice(old,1);
  results.push({case:c.id,reservationId:c.hold.reservationId,provider:c.provider,online:done.paidAmount,counter:cash,lockedPrice:done.lockedPrice,remaining:done.remainingAtVenue,paymentQr:paymentDetails,passPayloadSha256:createHash('sha256').update(qr).digest('hex'),capture:c.id==='deposit40'?'canvas-video-fed-to-real-camera-scanner':'PNG-upload-decoded-by-real-scanner',result:'PASS'});
  console.log('PASS real browser:',c.id,'online',done.paidAmount,'counter',cash);
 }
 assert.equal(exceptions.length,0,'Uncaught browser exceptions');
 await writeFile(out+'/browser-results.json',JSON.stringify({date:'2026-11-30',boundaries:{real:'Production React components, actual HTTP controllers, DB, signatures and jsQR decoding',synthetic:'Bank/acquirer replies and callbacks; canvas camera stream; pre-verified test profile',notCovered:'Physical bank app acceptance, physical camera optics and full-site navigation'},cases:results},null,2));
}catch(error){
 console.error(error.stack);if(evaluate){try{await writeFile(resolve('target/payment-roleplay-browser-dom.txt'),await evaluate('document.body.innerText'));const r=await cdp('Page.captureScreenshot',{format:'png'});await writeFile(out+'/browser-failure.png',Buffer.from(r.data,'base64'));}catch{}}
 await writeFile(out+'/browser-partial-results.json',JSON.stringify({cases:results,error:String(error)},null,2));process.exitCode=1;
}finally{
 if(ws)ws.close();if(chrome){chrome.kill('SIGTERM');await delay(500);}if(vite)vite.kill('SIGTERM');
 for(const f of files)await rm(root+'/'+f,{force:true});await rm(profile,{recursive:true,force:true});
}
