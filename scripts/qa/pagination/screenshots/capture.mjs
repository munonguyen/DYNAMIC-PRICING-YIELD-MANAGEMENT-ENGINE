import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
const {chromium}=await import(process.env.ARENA_PLAYWRIGHT_MODULE);
const [url,out]=process.argv.slice(2);
const cases=[
 ['users','Quản trị tài khoản','Quản trị'],['partners','Quản lý đối tác','Quản trị'],['kyc','Hồ sơ KYC đối tác','Quản trị'],
 ['ledger','Sổ cái kép','Kế toán'],['audit','Nhật ký kiểm toán','Kế toán'],['payos','Đối soát payOS','Kế toán'],['refunds','Quản lý hoàn tiền','Kế toán'],['complaints','Xử lý khiếu nại','Kế toán'],
 ['orders','Danh sách đơn đặt sân','Chủ sân'],['checkins','Lịch sử check-in','Chủ sân'],['reviews','Đánh giá của khách','Chủ sân'],
 ['mod-posts','Bài viết chờ duyệt','Kiểm duyệt'],['mod-comments','Bình luận cần kiểm duyệt','Kiểm duyệt'],['mod-reports','Báo cáo vi phạm','Kiểm duyệt'],['mod-kyc','Hồ sơ đối tác trong kiểm duyệt','Kiểm duyệt'],
 ['bookings','Vé và lịch đặt sân','Khách hàng'],['payments','Lịch sử thanh toán','Khách hàng'],['notifications','Thông báo tài khoản','Khách hàng'],['catalogue','Tìm kiếm danh sách sân','Khách hàng']
];
const browser=await chromium.launch({headless:true});
const selected=(process.env.ARENA_CAPTURE_MODES||'').split(',').filter(Boolean);
let result=[];
if(selected.length){try{result=JSON.parse(await readFile(join(out,'captures.json'),'utf8')).captures.filter(r=>!selected.includes(r.mode));}catch{}}

try{
 for(const [mode,title,group] of cases){
  if(selected.length&&!selected.includes(mode))continue;
  for(const [device,width,height] of [['desktop',1920,1080],['mobile',390,844]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce',locale:'vi-VN',timezoneId:'Asia/Ho_Chi_Minh'});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   page.setDefaultTimeout(12000);
   await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')||route.request().url().startsWith('data:')?route.continue():route.abort());
   try{
    console.log('OPEN',mode,device);
    await page.goto(url+'?mode='+mode,{waitUntil:'domcontentloaded',timeout:45000});console.log('LOADED',mode,device);
    if(mode==='ledger'){
     const text=await page.evaluate(()=>window.capture.copy('opsExtra.accountant.portal.ledger.subTabDoubleEntry'));
     await page.getByRole('button',{name:text,exact:true}).click();
    }
    const tabKey=mode==='mod-comments'?'flaggedComments':mode==='mod-reports'?'openReports':mode==='mod-kyc'?'identityKyc':null;
    if(tabKey){
     const text=await page.evaluate(k=>window.capture.copy('opsExtra.moderator.trustCenter.tabs.'+k),tabKey);
     await page.getByRole('button').filter({hasText:text.split('(')[0].trim()}).last().evaluate(el=>el.click());console.log('TAB',mode,device,text);
    }
    const navs=page.getByRole('navigation',{name:'Điều hướng phân trang'});
    const nav=mode==='payos'?navs.nth(0):mode==='complaints'?navs.nth(1):mode==='refunds'?navs.nth(2):navs.last();
    await nav.waitFor({timeout:15000});console.log('NAV',mode,device);
    await nav.getByRole('button',{name:'Sau',exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('nav[aria-label="Điều hướng phân trang"] button:not([disabled])').length>0);
    await nav.getByRole('button',{name:'Sau',exact:true}).evaluate(el=>el.click());console.log('PAGE2',mode,device);
    await page.waitForFunction(()=>[...document.querySelectorAll('nav[aria-label="Điều hướng phân trang"]')].some(n=>/21[–-]40/.test(n.textContent)));
    // Scroll through the real page so viewport-triggered motion and lazy images render before full capture.
    await page.evaluate(async()=>{const max=Math.min(document.documentElement.scrollHeight,50000);for(let y=0;y<max;y+=innerHeight*.8){scrollTo(0,y);await new Promise(r=>setTimeout(r,30));}scrollTo(0,0);});
    console.log('SCROLLED',mode,device);await page.evaluate(()=>document.fonts.ready);
    await page.waitForTimeout(350);
    const prefix=String(cases.findIndex(c=>c[0]===mode)+1).padStart(2,'0')+'-'+mode+'-'+device;
    const full=prefix+'-toan-trang.png',screen=prefix+'-pagination.png';
    await page.screenshot({path:join(out,full),fullPage:true,animations:'disabled'});
    await nav.evaluate(el=>{const r=el.getBoundingClientRect();scrollTo(0,scrollY+r.bottom-innerHeight+100);});
    await page.waitForTimeout(100);
    await page.screenshot({path:join(out,screen),fullPage:false,animations:'disabled'});
    const summary=await nav.innerText();
    const dimensions=await page.evaluate(()=>({width:innerWidth,height:document.documentElement.scrollHeight,overflow:document.documentElement.scrollWidth>innerWidth}));
    result.push({mode,title,group,device,width,height,full,screen,summary,dimensions,errors});
    console.log('CAPTURED',mode,device,dimensions.height,'errors='+errors.length);
   }catch(error){
    await writeFile(join(out,'failure-'+mode+'-'+device+'.html'),await page.content());
    await page.screenshot({path:join(out,'failure-'+mode+'-'+device+'.png'),fullPage:true});
    result.push({mode,title,device,error:String(error),errors});console.log('FAILED',mode,device,String(error),errors);
   }finally{await page.close();}
   await writeFile(join(out,'captures.json'),JSON.stringify({scope:'Real current React pages inside WebAppShell, synthetic local read-only API fixtures; no production access',captures:result},null,2));
  }
 }
}finally{await browser.close();}
if(result.some(r=>r.error||r.errors.length))process.exitCode=1;
