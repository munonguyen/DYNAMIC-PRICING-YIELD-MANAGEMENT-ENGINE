#!/usr/bin/env python3
"""Checks actual accountant React pagination/CSV and venue API paging in isolated Chrome.
Uses no signed-in profile, remote-debugging endpoint, public API or banking operation.
"""
import html,json,os,pathlib,re,shutil,subprocess,tempfile,time,urllib.request
root=pathlib.Path(__file__).resolve().parents[2];front=root/'frontend';out=root/'docs/assets/internal-role-fixes-2026-11-30';out.mkdir(parents=True,exist_ok=True);fixture_html=front/'__qa-role-report.html';fixture_tsx=front/'__qa-role-report.tsx';assert not fixture_html.exists() and not fixture_tsx.exists();profile=pathlib.Path(tempfile.mkdtemp(prefix='arena-role-report-browser-'));vite=None
fixture_html.write_text('<!doctype html><html lang="vi"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><pre id="qa-report" style="display:none"></pre><script type="module" src="/__qa-role-report.tsx"></script></body></html>')
fixture_tsx.write_text('''import React from 'react';import{createRoot}from'react-dom/client';import'/src/index.css';
import{AccountantAuditPortal}from'/src/web/roles/accountant/components/AccountantAuditPortal';import{VenueOperationsDashboard}from'/src/web/roles/staff/components/VenueOperationsDashboard';import{marketplaceApi}from'/src/shared/api/marketplaceApi';
const qa=window.__qa={errors:[],results:[],blobs:[]};window.addEventListener('error',e=>qa.errors.push(e.message));window.addEventListener('unhandledrejection',e=>qa.errors.push(String(e.reason)));window.fetch=async()=>{throw Error('Unexpected network request in isolated fixture')};
const delay=ms=>new Promise(r=>setTimeout(r,ms));const assert=(v,message)=>{if(!v)throw Error(message)};
const orders=Array.from({length:260},(_,i)=>({reservationId:'r-'+i,bookingId:'b-'+i,orderId:'QA-'+String(i+1).padStart(4,'0'),orderCode:'QA-'+String(i+1).padStart(4,'0'),slotStart:'2026-11-30T10:00:00Z',createdAt:'2026-11-30T00:00:00Z',tenantId:'qa-tenant',tenantName:'Audit venue',groupName:'Audit court',sportName:'Pickleball',unitNumber:'01',customerName:'Audit User',customerPhone:'+84912345678',status:'COMPLETED',lockedPrice:300000,addOnAmount:0,grossOrderAmount:300000,onlinePaid:300000,counterRemaining:0,refundAmount:0,forfeitedAmount:0,commissionRatePct:10,commissionBasis:'RENTAL_PRICE',revenueRecognitionState:'REALIZED',platformCommissionAmount:30000,vatComponentAmount:2727,netPlatformRevenue:27273,partnerNetAmount:270000,paymentProvider:'VIETQR_NAPAS',needVatInvoice:false,vatCompanyName:'',vatTaxCode:'',vatInvoiceNumber:'',vatInvoiceIssued:false}));
async function main(){
 const requests=[];const original=marketplaceApi.checkoutRequest;
 marketplaceApi.checkoutRequest=async path=>{const url=new URL(path,'http://127.0.0.1');const p=Number(url.searchParams.get('page')),size=Number(url.searchParams.get('size'));requests.push({page:p,size});return orders.slice(p*size,(p+1)*size)};
 const all=await marketplaceApi.getVenueOrders('qa-tenant');assert(all.length===260,'Venue list truncated');assert(requests.length===3&&requests.every(r=>r.size===100),'Venue pages not fetched correctly');qa.results.push({case:'venue-complete-list',rows:all.length,pages:requests,result:'PASS'});
 marketplaceApi.checkoutRequest=async()=>orders.slice(0,100);let rejected=false;try{await marketplaceApi.getVenueOrders('qa-tenant')}catch{rejected=true}assert(rejected,'Repeated pages must reject a partial list');qa.results.push({case:'venue-repeated-page-guard',result:'PASS'});marketplaceApi.checkoutRequest=original;
 if(location.search.includes('staff')){
 marketplaceApi.getVenueOperationsDashboard=async()=>({updatedAt:new Date().toISOString(),today:'2026-11-30',revenue:{today:90000,week:90000,month:90000},counterRevenue:{today:210000,week:210000,month:210000},totalRevenue:{today:300000,week:300000,month:300000},activity:[]});marketplaceApi.listLessorReviews=async()=>[];
 createRoot(document.getElementById('root')).render(<VenueOperationsDashboard tenantId="qa-tenant" revision={0} orders={[]}/>);
 for(let i=0;i<150&&!document.body.innerText.includes('Tại quầy:');i++)await delay(30);await delay(800);
 const body=document.body.innerText;assert(/Online:.*90[.,]000/.test(body),'Staff online receipt breakdown missing');assert(/Tại quầy:.*210[.,]000/.test(body),'Staff counter receipt breakdown missing');assert(/300[.,]000/.test(body),'Staff total receipt missing');assert(qa.errors.length===0,'Staff runtime errors');
 qa.results.push({case:'staff-online-counter-total',online:90000,counter:210000,total:300000,result:'PASS'});document.getElementById('qa-report').textContent=JSON.stringify({surface:'Isolated actual Staff React component; mocked dashboard boundary',cases:qa.results,runtimeExceptions:qa.errors});return;
 }
 const report={tenantId:null,fromTime:'2026-11-01T00:00:00Z',toTime:'2026-11-30T23:59:59Z',queryExecutionMs:1,totalActiveOrders:260,completedOrders:260,confirmedOrders:0,cancelledOrders:0,noShowOrders:0,vatInvoiceRequiredCount:0,vatInvoiceIssuedCount:0,grossMerchandiseValue:78000000,onlineEscrowCollected:78000000,counterRemainingCash:0,totalCustomerRefunded:0,pendingCustomerRefunds:0,totalForfeitedDeposits:0,realizedCompletedCommission:7800000,realizedForfeitCommission:0,realizedPlatformRevenue:7800000,accruedConfirmedCommission:0,grossSystemRevenue:7800000,effectiveTakeRatePct:10,estimatedVatPayable:709091,estimatedGatewayFeeCost:858000,netPlatformRevenueAfterVat:7090909,totalPartnerGrossPayable:70200000,totalPartnerAccruedPayable:0,totalPartnerDisbursed:0,remainingPartnerPayable:70200000,doubleEntryBalanced:true,dailySeries:[],partnerSettlements:[],pendingPayoutRequests:[],settlementHistory:[],sportBreakdown:[],gatewayBreakdown:[],orderRows:orders,vatInvoices:[]};
 marketplaceApi.fetchPlatformRevenueReportStrict=async()=>report;marketplaceApi.getReconciliationStrict=async()=>({doubleEntryBalanced:true});
 for(const name of ['fetchAdminTenantsStrict','fetchAdminCommissionRulesStrict','fetchAdminLedgerEntriesStrict','getVietQrReviewQueue','listLessorApplicationsStrict','fetchAdminAuditLogsStrict','pendingSettlementDisputes'])marketplaceApi[name]=async()=>[];
 URL.createObjectURL=blob=>{qa.blobs.push(blob);return'blob:isolated-audit'};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){if(!this.download)throw Error('Unexpected navigation')};
 createRoot(document.getElementById('root')).render(<AccountantAuditPortal session={{userId:'qa-user',username:'qa-accountant',fullName:'Audit User',email:'qa@example.test',accessToken:'fixture-only',roles:[{roleCode:'ACCOUNTANT',scope:'PLATFORM',tenantId:null}]}} sports={[]} controlledTab="ORDER_REVENUE_SHEET"/>);
 const rows=()=>[...document.querySelectorAll('tbody tr')].filter(r=>r.textContent.includes('QA-'));
 for(let i=0;i<150&&rows().length===0;i++)await delay(30);
 assert(rows().length===50,'First page must show 50 rows');assert(rows()[0].textContent.includes('QA-0001'),'Wrong first page');
 const next=()=>[...document.querySelectorAll('nav[aria-label="Phân trang bảng kê đơn hàng"] button')].find(b=>b.textContent.includes('Trang sau'));
 for(let i=0;i<5;i++){assert(next()&&!next().disabled,'Next page missing');next().click();await delay(80)}
 assert(rows().length===10&&rows()[0].textContent.includes('QA-0251'),'Final page must expose rows 251-260');assert(next().disabled,'Final next page must be disabled');qa.results.push({case:'accountant-pagination',firstPageRows:50,lastPageRows:rows().length,lastPageFirstOrder:'QA-0251',result:'PASS'});
 const exportCsv=()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Xuất Bảng kê Đơn & VAT'));
 assert(exportCsv(),'CSV export missing');exportCsv().click();await delay(30);const csv=await qa.blobs.at(-1).text();assert((csv.match(/QA-\\d{4}/g)||[]).length===260,'CSV only exported visible page');qa.results.push({case:'accountant-full-csv',rows:260,result:'PASS'});
 const pager=document.querySelector('nav[aria-label="Phân trang bảng kê đơn hàng"]');pager.scrollIntoView({block:'center',behavior:'instant'});await delay(100);qa.pageForScreenshot=location.search.includes('screenshot');
 if(!qa.pageForScreenshot){const search=[...document.querySelectorAll('input')].find(e=>e.placeholder.includes('Tìm mã ORD'));assert(search,'Search field missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,'QA-0259');search.dispatchEvent(new Event('input',{bubbles:true}));await delay(100);assert(rows().length===1&&rows()[0].textContent.includes('QA-0259'),'Filter did not reset page');exportCsv().click();await delay(30);const filtered=await qa.blobs.at(-1).text();assert((filtered.match(/QA-\\d{4}/g)||[]).length===1,'Filtered export must match all filtered rows');qa.results.push({case:'accountant-filter-page-reset-and-csv',rows:1,result:'PASS'});}
 assert(qa.errors.length===0,'Browser runtime exceptions: '+qa.errors.join(','));document.getElementById('qa-report').textContent=JSON.stringify({surface:'Isolated actual React component; mocked API boundaries; no live financial writes',cases:qa.results,runtimeExceptions:qa.errors});
}main().catch(e=>document.getElementById('qa-report').textContent=JSON.stringify({error:String(e),runtimeExceptions:qa.errors,body:document.body.innerText.slice(-2500)}));
''')
try:
 vite=subprocess.Popen(['node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5192','--strictPort'],cwd=front,stdout=open('/tmp/arena-role-report-ui-vite.log','w'),stderr=subprocess.STDOUT)
 for _ in range(100):
  try:
   with urllib.request.urlopen('http://127.0.0.1:5192/__qa-role-report.html',timeout=.5) as response:
    if response.status==200:break
  except Exception:time.sleep(.1)
 else:raise RuntimeError('Vite not ready')
 chrome=os.environ.get('ARENA_CHROME_BIN','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
 def capture(query,name):
  p=subprocess.run([chrome,'--headless=new','--force-prefers-reduced-motion','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--disable-extensions','--hide-scrollbars','--force-device-scale-factor=1','--user-data-dir='+str(profile),'--window-size=1440,1050','--virtual-time-budget=10000','--screenshot='+str(out/name),'--dump-dom','http://127.0.0.1:5192/__qa-role-report.html'+query],capture_output=True,text=True,timeout=55)
  match=re.search(r'<pre id="qa-report"[^>]*>(.*?)</pre>',p.stdout,re.S)
  if not match:raise RuntimeError('Browser report missing: '+p.stderr[-800:])
  result=json.loads(html.unescape(match.group(1)));assert 'error' not in result,result;return result
 result=capture('','accountant-filtered.png');(out/'frontend-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False,indent=2),flush=True)
 capture('?screenshot=1','accountant-last-page.png')
 staff=capture('?staff=1','staff-receipts.png');(out/'frontend-staff-validation.json').write_text(json.dumps(staff,ensure_ascii=False,indent=2)+'\n');print(json.dumps(staff,ensure_ascii=False,indent=2),flush=True)
finally:
 if vite:
  vite.terminate()
  try:vite.wait(timeout=5)
  except subprocess.TimeoutExpired:vite.kill()
 fixture_html.unlink(missing_ok=True);fixture_tsx.unlink(missing_ok=True);shutil.rmtree(profile,ignore_errors=True)
