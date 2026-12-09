import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const {chromium}=await import(pathToFileURL(process.env.ARENA_PLAYWRIGHT_MODULE));
const [url,out]=process.argv.slice(2);fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});const checks=[],errors=[];
try {
  for(const width of [390,1440])for(const lang of ['vi','en'])for(const state of ['LINK_CREATING','AWAITING_PAYMENT','PAYMENT_UNKNOWN','PAID_FINALIZING','BOOKING_CONFIRMED','REFUND_PENDING','REFUNDED','MANUAL_REVIEW','CANCEL_REQUESTED','CANCELLED_UNPAID','EXPIRED_UNPAID','FUTURE_UNKNOWN_STATE']) {
    const page=await browser.newPage({viewport:{width,height:844}});page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${url}?state=${state}&lang=${lang}&history=1`);await page.locator('[role="status"]').waitFor();
    const body=await page.locator('body').innerText();assert(!body.includes('INTERNAL_SECRET_REASON'));
    assert(await page.locator('[aria-live="polite"]').count()>0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await page.getByRole('button').click();assert.equal(await page.evaluate(()=>window.qa.refreshes()),1);
    if(['PAYMENT_UNKNOWN','PAID_FINALIZING','REFUND_PENDING','MANUAL_REVIEW','CANCEL_REQUESTED'].includes(state))assert.match(body,lang==='vi'?/không.*thanh toán|không trả/i:/not.*pay|do not/i);
    if(state==='CANCELLED_UNPAID')assert.match(body,lang==='vi'?/không tự động hủy lượt giữ chỗ/i:/does not cancel your held reservation/i);
    if(state==='EXPIRED_UNPAID')assert.match(body,lang==='vi'?/không tự động làm hết hạn hay hủy đơn/i:/does not by itself expire or cancel the reservation/i);
    if(state==='PAID_FINALIZING') {
      assert.match(body,lang==='vi'?/đang hoàn tất phân bổ/i:/allocation still processing/i);
      assert(!/booking is not confirmed|lịch sân chưa hoàn tất xác nhận/i.test(body));
    }
    if(state==='BOOKING_CONFIRMED')assert(!/paid in full|đã thanh toán đầy đủ/i.test(body));
    if(width===390&&lang==='vi'&&['PAYMENT_UNKNOWN','PAID_FINALIZING','REFUND_PENDING','CANCEL_REQUESTED','CANCELLED_UNPAID','EXPIRED_UNPAID'].includes(state))await page.screenshot({path:path.join(out,state+'.png'),fullPage:true});
    checks.push(`${width}px ${lang} ${state}: accessible, no overflow, no raw reason, refresh works`);await page.close();
  }
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(`${url}?mode=balance&state=PAYMENT_UNKNOWN&lang=vi`);await page.locator('[role="status"]').waitFor();
  assert.match(await page.locator('body').innerText(),/thanh toán|đối soát/i);
  assert.equal(await page.getByRole('button').count(),1);checks.push('Actual balance component renders unknown saga even when balancePayment is null');
  await page.close();
  const balancePage=await browser.newPage({viewport:{width:390,height:844}});
  await balancePage.goto(`${url}?mode=balance&state=PAID_FINALIZING&history=1&lang=vi`);await balancePage.locator('[role="status"]').waitFor();
  const balanceText=await balancePage.locator('body').innerText();
  assert.match(balanceText,/đang hoàn tất phân bổ/i);assert(!/lịch sân chưa hoàn tất xác nhận/i.test(balanceText));
  assert.match(balanceText,/Đã ghi nhận xác nhận/i);assert.equal(await balancePage.getByRole('button').count(),1);
  await balancePage.screenshot({path:path.join(out,'BALANCE_PAID_FINALIZING_CONFIRMED.png'),fullPage:true});
  checks.push('Actual balance component separates confirmed reservation from pending balance allocation');
  await balancePage.close();assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'validation.json'),JSON.stringify({status:'PASS',passed:checks.length,checks,errors,scope:'Actual saga notice and balance component; isolated synthetic fixtures; no production access'},null,2));
  console.log({status:'PASS',checks:checks.length});
}finally{await browser.close();}
