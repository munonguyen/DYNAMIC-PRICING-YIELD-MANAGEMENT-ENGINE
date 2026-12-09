import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(process.env.ARENA_PLAYWRIGHT_MODULE));
const browser=await chromium.launch({headless:true});const [base,out]=process.argv.slice(2),results=[];
const phone='+84912345678';
async function scenario(name,options,run){
 const context=await browser.newContext({viewport:{width:options.width||390,height:844}}),page=await context.newPage(),requests=[],errors=[];
 let delivered=0,selectedChannel='sms',release;const gate=new Promise(r=>release=r);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>localStorage.setItem('arenapulse_lang','vi'));
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.hostname!=='127.0.0.1')return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  const req=route.request();requests.push({path:u.pathname,body:req.postDataJSON(),headers:req.headers()});let body={},status=200;
  if(u.pathname.endsWith('/phone-channels')){status=options.configStatus||200;body={enabled:true,channels:['sms','zalo']};}
  else if(u.pathname.endsWith('/account/checkout-contact'))body={fullName:'OTP Fixture',phone,email:'fixture@example.test',phoneVerified:false,emailVerified:false,phoneOtpAvailable:options.available!==false,emailOtpAvailable:false};
  else if(u.pathname.endsWith('/contact-verification'))body={verification:null};
  else if(u.pathname.endsWith('/request')){
   selectedChannel=req.postDataJSON()?.deliveryChannel||'sms';
   if(options.requestDelay)await new Promise(r=>setTimeout(r,options.requestDelay));if(options.gated)await gate;
   status=options.requestStatus||200;body=status===200?{challengeId:'30000000-0000-0000-0000-000000000001',channel:'PHONE',maskedTarget:'+84***678',expiresInSeconds:300,deliveryStatus:'queued',deliveredViaExternalChannel:true,deliveryMessage:(selectedChannel==='zalo'?'Zalo':'SMS')+' đang chờ gửi.',sandboxHintOtp:null}:{message:'Không gửi được SMS.'};
  }else if(u.pathname.endsWith('/delivery')){delivered++;body={provider:'EOTP',status:options.delivery|| (delivered===1?'queued':'sent'),channel:selectedChannel,expiresInSeconds:290};}
  else if(u.pathname.endsWith('/verify')){
   if(options.verifyDelay)await new Promise(r=>setTimeout(r,options.verifyDelay));status=options.verifyStatus||200;
   body=status!==200?{message:'Mã chưa đúng.'}:u.pathname.includes('/bookings/')?{reservationId:'20000000-0000-0000-0000-000000000001',channel:'PHONE',targetValue:phone,verifiedAt:new Date().toISOString(),validUntil:new Date(Date.now()+1800000).toISOString()}:{id:'10000000-0000-0000-0000-000000000001',username:'fixture',email:'fixture@example.test',phone,phoneVerified:true,phoneVerifiedAt:new Date().toISOString(),emailVerified:false,roles:[]};
  }else status=404;
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)}).catch(()=>{});
 });
 try{await page.goto(base+`?mode=${options.mode||'profile'}`);await run(page,requests,release);assert.deepEqual(errors,[]);results.push({name,pass:true});}
 catch(e){results.push({name,pass:false,error:String(e)});throw e;}finally{await context.close();}
}
const send=p=>p.getByRole('button',{name:'Gửi mã OTP xác thực SĐT',exact:true});
const code=p=>p.getByRole('textbox',{name:'Nhập 6 số OTP',exact:true});
try{
 await scenario('profile uses authenticated server endpoints and never trusts queued delivery',{},async(p,req)=>{
  await send(p).waitFor();assert.equal(req.some(r=>r.path.endsWith('/request')),false);await send(p).click();await code(p).fill('123456');
  await p.getByText('SMS đang chờ gửi. Bạn có thể nhập mã ngay khi nhận được.',{exact:true}).waitFor();assert.equal(await p.locator('#calls').textContent(),'0');
  await p.getByRole('button',{name:'Xác nhận',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#calls').textContent==='1');
  const verify=req.find(r=>r.path.endsWith('/verify'));assert.equal(verify.body.otpCode,'123456');assert.equal(verify.body.request_id,undefined);
  assert.ok(req.filter(r=>r.path.includes('/verification')).every(r=>r.headers.authorization==='Bearer browser-fixture-only'));
 });
 await scenario('send failure never opens an OTP form or retries automatically',{requestStatus:503},async(p,req)=>{await send(p).click();await p.getByText('Không gửi được SMS.',{exact:true}).waitFor();assert.equal(await code(p).count(),0);assert.equal(req.filter(r=>r.path.endsWith('/request')).length,1);});
 await scenario('carrier sent status is never a verification callback',{},async(p)=>{await send(p).click();await code(p).waitFor();await p.getByText('Nhà mạng đã tiếp nhận SMS. Hãy kiểm tra tin nhắn.',{exact:true}).waitFor();assert.equal(await p.locator('#calls').textContent(),'0');});
 await scenario('wrong code retains unverified profile',{verifyStatus:400},async(p)=>{await send(p).click();await code(p).fill('999999');await p.getByRole('button',{name:'Xác nhận',exact:true}).click();await p.getByText('Mã chưa đúng.',{exact:true}).waitFor();assert.equal(await p.locator('#calls').textContent(),'0');});
 await scenario('phone edit ignores late send response',{requestDelay:500},async(p)=>{await send(p).click();await p.locator('#change').click();await p.waitForTimeout(650);assert.equal(await code(p).count(),0);});
 await scenario('unmount ignores late verification response',{verifyDelay:500},async(p)=>{await send(p).click();await code(p).fill('123456');await p.getByRole('button',{name:'Xác nhận',exact:true}).click();await p.locator('#hide').click();await p.waitForTimeout(650);assert.equal(await p.locator('#calls').textContent(),'0');});
 await scenario('checkout waits for backend proof before proceeding',{mode:'checkout'},async(p)=>{await p.getByRole('button',{name:'Nhận mã OTP',exact:true}).click();await p.locator('#checkout-contact-otp').fill('123456');assert.equal(await p.locator('#verified').textContent(),'false');await p.getByRole('button',{name:'Xác thực mã OTP',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#verified').textContent==='true');await p.addStyleTag({content:'#change,#hide,#reservation,#calls,#verified{display:none}'});await p.screenshot({path:out+'/checkout-390.png',fullPage:true});});
 await scenario('changed reservation ignores late backend proof',{mode:'checkout',verifyDelay:500},async(p)=>{await p.getByRole('button',{name:'Nhận mã OTP',exact:true}).click();await p.locator('#checkout-contact-otp').fill('123456');await p.getByRole('button',{name:'Xác thực mã OTP',exact:true}).click();await p.locator('#reservation').click();await p.waitForTimeout(650);assert.equal(await p.locator('#verified').textContent(),'false');});
 await scenario('failed delivery is shown without granting verification',{delivery:'failed'},async(p)=>{await send(p).click();await p.getByText('Không gửi được SMS. Hãy chờ rồi yêu cầu mã mới.',{exact:true}).waitFor();assert.equal(await p.locator('#calls').textContent(),'0');});
 await scenario('phone send timeout allows provider synchronous response beyond twelve seconds',{gated:true},async(p,req,release)=>{await p.clock.install();await send(p).click();await p.waitForFunction(()=>document.querySelector('button')!==null);await p.clock.fastForward(13000);release();await code(p).waitFor();assert.equal(req.filter(r=>r.path.endsWith('/request')).length,1);});
 await scenario('backend unavailable disables checkout send',{mode:'checkout',available:false},async(p)=>{const b=p.getByRole('button',{name:'Nhận mã OTP',exact:true});await b.waitFor();assert.equal(await b.isDisabled(),true);});

 await scenario('profile Zalo uses explicit route and waits for server proof',{},async(p,req)=>{
  const zalo=p.getByRole('radio',{name:'Zalo',exact:true});await zalo.waitFor();await p.waitForFunction(()=>!document.querySelector('[role=radio]:last-child')?.disabled);await zalo.click();
  await send(p).click();await code(p).waitFor();assert.equal(req.find(r=>r.path.endsWith('/request')).body.deliveryChannel,'zalo');
  await p.getByText('Mã đã được gửi qua Zalo. Hãy kiểm tra Zalo của số điện thoại này.',{exact:true}).waitFor();assert.equal(await p.locator('#calls').textContent(),'0');
  await p.addStyleTag({content:'#change,#hide,#reservation,#calls,#verified{display:none}'});await p.screenshot({path:out+'/profile-zalo-390.png',fullPage:true});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await code(p).fill('123456');await p.getByRole('button',{name:'Xác nhận',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#calls').textContent==='1');
  assert.equal(req.filter(r=>r.path.endsWith('/request')).length,1);
 });
 await scenario('checkout Zalo request contains route without vendor request id',{mode:'checkout'},async(p,req)=>{
  await p.waitForFunction(()=>!document.querySelector('[role=radio]:last-child')?.disabled);await p.getByRole('radio',{name:'Zalo',exact:true}).click();
  await p.getByRole('button',{name:'Nhận mã OTP',exact:true}).click();await p.locator('#checkout-contact-otp').waitFor();
  await p.waitForFunction(()=>!document.querySelector('[role=radio]:last-child')?.disabled);await p.waitForTimeout(200);
  assert.equal(await p.getByRole('radio',{name:'Zalo',exact:true}).getAttribute('aria-checked'),'true');
  const r=req.find(r=>r.path.endsWith('/request'));assert.equal(r.body.deliveryChannel,'zalo');assert.equal(r.body.channel,'PHONE');assert.equal(r.body.request_id,undefined);
  await p.addStyleTag({content:'#change,#hide,#reservation,#calls,#verified{display:none}'});await p.screenshot({path:out+'/checkout-zalo-390.png',fullPage:true});
 });
 await scenario('switching route clears old challenge and shares cooldown',{},async(p,req)=>{
  await send(p).click();await code(p).waitFor();await p.getByRole('radio',{name:'Zalo',exact:true}).click();
  await code(p).waitFor({state:'hidden'});assert.equal(await p.getByRole('button',{name:/Gửi lại sau/}).isDisabled(),true);
  assert.equal(req.filter(r=>r.path.endsWith('/request')).length,1);await p.waitForTimeout(2100);assert.equal(await p.getByText('Nhà mạng đã tiếp nhận SMS. Hãy kiểm tra tin nhắn.',{exact:true}).count(),0);
 });
 await scenario('Zalo failure never automatically sends SMS',{requestStatus:503},async(p,req)=>{
  await p.waitForFunction(()=>!document.querySelector('[role=radio]:last-child')?.disabled);await p.getByRole('radio',{name:'Zalo',exact:true}).click();await send(p).click();
  await p.getByText('Không gửi được SMS.',{exact:true}).waitFor();await p.getByRole('radio',{name:'SMS',exact:true}).click();
  assert.equal(await p.getByRole('button',{name:/Gửi lại sau/}).isDisabled(),true);assert.deepEqual(req.filter(r=>r.path.endsWith('/request')).map(r=>r.body.deliveryChannel),['zalo']);
 });
 await scenario('old backend disables Zalo while keeping SMS selectable',{configStatus:404},async(p)=>{
  await send(p).waitFor();assert.equal(await p.getByRole('radio',{name:'Zalo',exact:true}).isDisabled(),true);
  assert.equal(await p.getByRole('radio',{name:'SMS',exact:true}).getAttribute('aria-checked'),'true');await send(p).click();await code(p).waitFor();
 });
 await scenario('route selector is disabled during verification',{verifyDelay:500},async(p)=>{
  await send(p).click();await code(p).fill('123456');await p.getByRole('button',{name:'Xác nhận',exact:true}).click();
  assert.equal(await p.getByRole('radio',{name:'Zalo',exact:true}).isDisabled(),true);
  await p.waitForFunction(()=>document.querySelector('#calls').textContent==='1');
 });
 await scenario('desktop form remains usable',{width:1440},async(p)=>{await send(p).click();await code(p).waitFor();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);});
}finally{fs.writeFileSync(out+'/summary.json',JSON.stringify({scenarios:results,realSmsSent:false,realZaloSent:false,externalRequestsAllowed:false},null,2));await browser.close();}
console.log(JSON.stringify(results));
