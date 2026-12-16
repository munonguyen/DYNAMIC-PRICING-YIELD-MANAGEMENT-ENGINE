import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const { chromium, webkit } = await import(process.env.ARENA_PLAYWRIGHT_MODULE || 'playwright');
const output = process.env.NEWS_QA_OUTPUT || '/tmp/arena-news-management';
await fs.mkdir(output, { recursive: true });
const tenantId = '10000000-0000-0000-0000-000000000001';
const other = '10000000-0000-0000-0000-000000000002';
const at = h => new Date(Date.now() + h*3600000).toISOString();
const cup = { id:'cup', slug:'riverside-open', title:'Riverside Football Open', category:'TOURNAMENT', categoryLabel:'Giải đấu', authorName:'Nhân viên Minh', authorRole:'Nhân viên sân', publishedDate:'16/12/2026', readMinutes:2, sapo:'Giải bóng đá cộng đồng tại sân Riverside.', coverImageUrl:'/images/court-football-night.jpg', sections:[{heading:'Thể lệ',paragraphs:['Thông tin thi đấu và đăng ký từ ban tổ chức.']}], event:{tenantId,sportName:'Bóng đá',venueName:'Riverside',venueAddress:'18 Đường ven sông',organizerName:'Riverside',courtName:'A1',startsAt:at(72),endsAt:at(76),registrationDeadline:at(48),format:'Vòng bảng',status:'SCHEDULED',capacity:40,registered:27,participationFeeVnd:0,registration:{mode:'TEAM',minPlayers:5,maxPlayers:12,question:'Câu lạc bộ?'}} };
const receipts = Array.from({length:27},(_,i)=>({submittedAt:at(-i),consentedAt:at(-i),consentVersion:'venue-tournament-entry-v1',entry:{phone:'0900000000',email:'team'+i+'@example.test',teamName:'Đội '+String(i+1).padStart(2,'0'),answer:'CLB Riverside',consent:true,players:Array.from({length:7},(_,k)=>({name:'Vận động viên '+(k+1),position:String(k+1)}))}}));
const checks=[];
for (const engine of [chromium, webkit]) {
 const browser=await engine.launch({headless:true});
 try {
  for (const width of [390,1280]) {
   for (const failure of ['none','context','list']) {
    const page=await browser.newPage({viewport:{width,height:950},reducedMotion:'reduce'});
    page.setDefaultTimeout(7000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let recover=false;
    await page.route('**/api/**',async route=>{
     const req=route.request(), u=new URL(req.url());
     if(!u.pathname.startsWith('/api/')) return route.continue();
     if(!recover && ((failure==='context' && u.pathname.endsWith('/publishing-context')) || (failure==='list' && u.pathname.endsWith('/news/managed')))) return route.fulfill({status:503,json:{message:'Isolated fixture unavailable'}});
     let json={messages:{}};
     if(u.pathname.endsWith('/news') || u.pathname.endsWith('/news/managed') || u.pathname.endsWith('/tournaments/managed')) json=[cup,{...cup,id:'other',slug:'other',title:'Other venue private post',event:{...cup.event,tenantId:other}}];
     if(u.pathname.endsWith('/publishing-context')) json={canPublishEditorial:false,venues:[{tenantId,name:'Riverside'},{tenantId:other,name:'Other venue'}]};
     if(u.pathname.endsWith('/entries')) {const p=Number(u.searchParams.get('page')||0);json={entries:receipts.slice(p*25,(p+1)*25),total:27};}
     return route.fulfill({json});
    });
    await page.goto('http://127.0.0.1:5417/news-preview?lang=vi&role=MANAGER&workspace=1');
    const admin=page.locator('.venue-admin');
    await admin.waitFor();
    if(failure!=='none') {
     await admin.getByRole('alert').waitFor();
     assert.doesNotMatch(await admin.innerText(),/Chưa có bài đăng|No published/);
     recover=true;await admin.getByRole('button',{name:'Thử lại',exact:true}).first().click();
    }
    await admin.getByRole('button',{name:/Riverside Football Open/}).first().waitFor();
    assert.doesNotMatch(await admin.innerText(),/Other venue private post/);
    await admin.getByRole('button',{name:'Giải & Đăng ký',exact:true}).click();
    await admin.locator('.venue-row').click();
    const rows=admin.locator('.venue-roster details');await rows.first().waitFor();
    assert.equal(await rows.count(),25);
    assert.equal(await admin.locator('.venue-roster details[open]').count(),0);
    const height=await admin.locator('.venue-panel').evaluate(e=>e.getBoundingClientRect().height);
    assert.ok(height<4500,'Roster should stay compact, measured '+height);
    await rows.first().locator('summary').click();
    await rows.first().getByText('team0@example.test',{exact:false}).waitFor();
    assert.match(await rows.first().innerText(),/venue-tournament-entry-v1/);
    await admin.getByRole('button',{name:'Trang sau',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('.venue-roster details').length===2);
    await admin.getByText('Trang 2 / 2',{exact:false}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await page.screenshot({path:output+'/'+engine.name()+'-'+width+'-'+failure+'.png',fullPage:true});
    assert.deepEqual(errors,[]);
    checks.push({engine:engine.name(),width,failure,passed:true,rosterHeight:height});
    await page.close();
   }
  }
 } finally { await browser.close(); }
}
await fs.writeFile(output+'/summary.json',JSON.stringify(checks,null,2));
console.log(JSON.stringify(checks));
