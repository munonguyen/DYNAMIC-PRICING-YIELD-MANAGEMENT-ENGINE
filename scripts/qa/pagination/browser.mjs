import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const { chromium } = await import(process.env.ARENA_PLAYWRIGHT_MODULE);
const [url, out] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const checks = [], errors = [];
let page;
async function open(mode='hook', width=1440, lang='en',total=61) {
  if(page) await page.close();
  page = await browser.newPage({viewport:{width,height:1000},reducedMotion:'reduce'});
  page.on('pageerror', error=>errors.push(error.message));
  await page.route('**/*', route=> route.request().url().startsWith('http://127.0.0.1:')||route.request().url().startsWith('data:') ? route.continue() : route.abort());
  await page.goto(url+`?mode=${mode}&lang=${lang}&total=${total}`);
  await page.getByRole('navigation').waitFor();
}
async function check(name,work) {await work();checks.push(name);process.stdout.write('PASS '+name+'\n');}
const waitState = (key,value)=>page.waitForFunction(([key,value])=>JSON.parse(document.querySelector('[data-testid=state]').textContent)[key]===value,[key,value]);
const next=()=>page.getByRole('button',{name:'Next',exact:true}).click();
try {
  await check('real hook fetches one page, changes size and resets filters',async()=>{
    await open();await waitState('total',61);assert.equal(await page.locator('[data-testid=rows] li').count(),20);
    await next();await waitState('page',1);await page.getByText('A-20',{exact:true}).waitFor();
    await page.getByLabel('Select rows per page').selectOption('50');await waitState('size',50);await waitState('page',0);
    await page.getByLabel('Filter').fill('missing');await waitState('total',0);assert.equal(await page.locator('[data-testid=rows] li').count(),0);
  });
  await check('late replies and tenant transition cannot expose rows from prior scope',async()=>{
    await open();await waitState('total',61);
    await page.evaluate(()=>{window.qa.slow=true;window.qa.snapshots=[];});await next();
    await page.waitForFunction(()=>window.qa.pending.length===1);
    await page.getByRole('button',{name:'Switch scope',exact:true}).click();
    await page.waitForFunction(()=>window.qa.pending.length>=2);
    await page.evaluate(()=>window.qa.pending.shift()());
    assert.equal(await page.locator('[data-testid=rows] li').count(),0);
    await page.evaluate(()=>{window.qa.slow=false;window.qa.pending.splice(0).forEach(resolve=>resolve());});
    await page.getByText('B-0',{exact:true}).waitFor();
    const snapshots=await page.evaluate(()=>window.qa.snapshots);
    assert(!snapshots.some(s=>s.scope==='B'&&s.rows.some(row=>row.startsWith('A-'))),'No stale scope render, including before effects');
  });
  await check('last-page removal clamps and re-fetches; errors retain retry',async()=>{
    await open();await waitState('total',61);
    await page.getByRole('button',{name:'Go to page 4',exact:true}).click();await waitState('page',3);await page.getByText('A-60',{exact:true}).waitFor();
    await page.evaluate(()=>{window.qa.total=60;});await page.getByRole('button',{name:'Remove row',exact:true}).click();
    await waitState('page',2);await page.getByText('A-40',{exact:true}).waitFor();
    await page.evaluate(()=>{window.qa.failure=true;});await page.getByRole('button',{name:'Refresh fixture',exact:true}).click();
    await page.getByRole('alert').waitFor();await page.evaluate(()=>{window.qa.failure=false;});
    await page.getByRole('button',{name:'Retry',exact:true}).click();await waitState('fetching',false);
    assert.equal(await page.getByRole('alert').count(),0);
  });
  await check('response validator refuses fabricated totals and inconsistent metadata',async()=>{
    const failures=await page.evaluate(()=>[{}, {items:[]}, {items:[],page:0,size:20,totalElements:99,totalPages:1,hasNext:false,hasPrevious:false}].map(value=>{try{window.qa.normalize(value);return false;}catch{return true;}}));
    assert(failures.every(Boolean));
  });
  await check('abort and deadline remain effective after HTTP headers',async()=>{
    const aborted=await page.evaluate(()=>window.qa.fetchBody(false));assert.equal(aborted.name,'AbortError');
    const timeout=await page.evaluate(()=>window.qa.fetchBody(true));assert.equal(timeout.status,408);
  });
  for(const [mode,width,lang] of [['admin',390,'vi'],['admin',1440,'en'],['payos',390,'vi'],['payos',1440,'en']]) {
    await check(`${mode} real component ${width}px ${lang} uses paged API and global total`,async()=>{
      await open(mode,width,lang);await page.getByText(/(?:\/|of) 61 /).first().waitFor();
      await page.getByRole('button',{name:lang==='vi'?'Sau':'Next',exact:true}).click();
      await page.waitForFunction(()=>window.qa.requests.some(r=>r.query?.page==='1'));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const calls=await page.evaluate(()=>window.qa.requests);assert(calls.filter(r=>!r.path.endsWith('/admin/tenants')).every(r=>r.path.endsWith('/page')));
      assert(calls.some(r=>r.path.includes(mode==='admin'?'/admin/users/page':'/finance/payos/review/page')));
      assert(calls.filter(r=>r.path.endsWith('/page')).every(r=>r.cache==='no-store'));
      await page.screenshot({path:join(out,`${mode}-${width}-${lang}.png`),fullPage:true});
    });
  }
  await check('catalogue uses full live rows beyond preloaded listings and preserves slot/check-in data',async()=>{
    await open('catalogue');
    await page.getByText('Live Court 0',{exact:true}).waitFor();
    await next();await page.getByText('Live Court 20',{exact:true}).waitFor();
    const result=await page.evaluate(()=>window.qa.fetchCatalogue({page:2,size:20}));
    assert.equal(result.totalElements,61);assert.equal(result.items[0].groupId,'court-40');
    assert.equal(result.items[0].checkinMode,'PIN_COUNTER');assert.equal(result.items[0].upcomingSlots[0].availableCourts,2);
    assert.equal(result.items[0].upcomingSlots[0].currentDynamicPrice,210000);
    assert.equal(result.items[0].upcomingSlots[0].timePeriod,'MORNING');
    assert.equal(result.items[0].upcomingSlots[0].demandTag,'STANDARD');
    const calls=await page.evaluate(()=>window.qa.requests);assert(calls.some(r=>r.path.endsWith('/listings/page')&&r.query.page==='1'));
    assert(!calls.some(r=>r.path.endsWith('/search/courts/page')));
    await page.screenshot({path:join(out,'catalogue-1440-en.png'),fullPage:true});
  });
  for(const width of [390,1440]) {
    await check(`compact numbered navigation ${width}px keeps first/current/last pages accessible`,async()=>{
      await open('hook',width,'vi',200);await waitState('total',200);
      const group=page.getByRole('group',{name:'Điều hướng phân trang'});
      assert.deepEqual(await group.getByRole('button').allTextContents(),['1','2','3','10']);
      assert.equal(await group.getByText('…',{exact:true}).count(),1);
      await group.getByRole('button',{name:'Đến trang 10',exact:true}).click();await waitState('page',9);
      await page.getByText('A-180',{exact:true}).waitFor();
      assert.deepEqual(await group.getByRole('button').allTextContents(),['1','8','9','10']);
      assert(await page.getByRole('button',{name:'Sau',exact:true}).isDisabled());
      await group.getByRole('button',{name:'Đến trang 1',exact:true}).click();await waitState('page',0);
      for(let i=1;i<=4;i++){await page.getByRole('button',{name:'Sau',exact:true}).click();await waitState('page',i);await waitState('fetching',false);}
      assert.deepEqual(await group.getByRole('button').allTextContents(),['1','4','5','6','10']);
      assert.equal(await group.locator('[aria-current=page]').innerText(),'5');
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    });
  }
  await check('compact page ranges stay ordered, bounded and preserve selected page across boundaries',async()=>{
    const valid=await page.evaluate(()=>{
      for(let total=1;total<=50;total++)for(let current=0;current<total;current++){
        const tokens=window.qa.tokens(current,total),numbers=tokens.filter(x=>typeof x==='number');
        if(tokens.length>7||numbers[0]!==0||numbers.at(-1)!==total-1||!numbers.includes(current))return false;
        if(numbers.some((p,i)=>p<0||p>=total||(i>0&&p<=numbers[i-1])))return false;
        for(let i=1;i<tokens.length-1;i++)if(typeof tokens[i]==='string'&&tokens[i+1]-tokens[i-1]<3)return false;
      }
      return true;
    });assert(valid);
  });
  assert.deepEqual(errors,[]);
  await writeFile(join(out,'validation.json'),JSON.stringify({status:'PASS',passed:checks.length,checks,errors,scope:'Actual React hook/control/AdminAccountManager/PayOsReviewPanel/MarketplaceExplorerSection; synthetic isolated responses, no production calls'},null,2));
} catch(error) {
  if(page){await writeFile(join(out,'failure-dom.html'),await page.content());await page.screenshot({path:join(out,'failure.png'),fullPage:true});}
  await writeFile(join(out,'validation.json'),JSON.stringify({status:'FAIL',passed:checks.length,checks,errors,error:String(error)},null,2));
  throw error;
} finally {await browser.close();}
