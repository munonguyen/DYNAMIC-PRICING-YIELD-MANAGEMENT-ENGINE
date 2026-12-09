#!/usr/bin/env python3
"""Verify actual React refund panel and account paging in throwaway Chrome; fixture APIs only."""
from pathlib import Path
import html
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'docs/assets/internal-system-fixes-2026-12-03/browser'
OUT.mkdir(parents=True,exist_ok=True)
WORK=Path(tempfile.mkdtemp(prefix='arena-refund-browser-'))
FRONT=WORK/'frontend'
shutil.copytree(ROOT/'frontend',FRONT,ignore=shutil.ignore_patterns('node_modules','dist','.git'))
(FRONT/'node_modules').symlink_to(ROOT/'frontend/node_modules',target_is_directory=True)
(FRONT/'qa.html').write_text('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><pre id="qa" hidden></pre><script type="module" src="/qa.tsx"></script></body></html>')
(FRONT/'qa.tsx').write_text(r'''
import React from 'react'; import {createRoot} from 'react-dom/client';
import '/src/index.css'; import i18n from '/src/shared/i18n';
import {CustomerRefundPanel} from '/src/web/roles/accountant/components/CustomerRefundPanel';
import {marketplaceApi as api} from '/src/shared/api/marketplaceApi';
const checks=[],errors=[];window.addEventListener('error',e=>errors.push(e.message));window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.fetch=async()=>{throw Error('Unexpected API access in isolated browser fixture')};
const delay=ms=>new Promise(r=>setTimeout(r,ms));const ok=(x,m)=>{if(!x)throw Error(m);checks.push(m)};
async function until(f){for(let i=0;i<100;i++){if(f())return;await delay(25)}throw Error('UI wait timed out')}
async function main(){
 await i18n.changeLanguage(location.search.includes('en')?'en':'vi');
 let remaining=90000,requests=[],fail=false;
 api.fetchCustomerRefunds=async()=>[{id:'obligation-1',reservationId:'fixture-reservation-1',tenantId:'fixture-tenant',amount:90000,recordedAmount:90000-remaining,remainingAmount:remaining,status:remaining?'PENDING':'REFUNDED',createdAt:'2026-12-03T00:00:00Z'}];
 api.fetchCustomerRefundReceipts=async()=>[];
 api.recordCustomerBankRefund=async(id,body)=>{requests.push(body);if(fail)throw Error('Fixture conflict: transfer already recorded');remaining-=body.amount;return {...body,id:'receipt-1'}};
 const originalFetch=api.fetchStrictJson;let pages=[];
 api.fetchStrictJson=async url=>{const u=new URL(url,location.origin);const page=Number(u.searchParams.get('page'));pages.push(page);return Array.from({length:page<2?100:5},(_,i)=>({id:'account-'+(page*100+i)}))};
 const accounts=await api.fetchAdminUsersStrict('fixture','ACTIVE');ok(accounts.length===205&&new Set(accounts.map(x=>x.id)).size===205,'Account directory loads all 205 accounts across three pages');ok(pages.join(',')==='0,1,2','Account directory sends bounded page requests');api.fetchStrictJson=originalFetch;
 createRoot(document.getElementById('root')).render(<CustomerRefundPanel/>);
 await until(()=>document.querySelectorAll('section button').length>2);
 const byText=(vi,en)=>[...document.querySelectorAll('button')].find(b=>b.textContent=== (i18n.language==='vi'?vi:en));
 await until(()=>byText('Đối soát','Reconcile'));byText('Đối soát','Reconcile').click();await until(()=>document.querySelector('form'));
 const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
 const fill=(name,value)=>{const el=document.querySelector(`[name="${name}"]`);setter.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));};
 fill('amount','30000');fill('bankCode','VCB');fill('transferReference','RF-BROWSER-1');fill('recipientAccount','1234567890');fill('recipientName','FIXTURE CUSTOMER');fill('evidenceReference','fixture/archive/1');fill('transferredAt','2026-12-03T14:00');fill('reconciliationNote','Fixture statement and recipient reconciled');
 const input=document.querySelector('input[type=file]');
 const realDigest=crypto.subtle.digest.bind(crypto.subtle);
 crypto.subtle.digest=async(a,b)=>{if(new TextDecoder().decode(b)==='slow-first-file')await delay(180);return realDigest(a,b)};
 const file=(content)=>{const dt=new DataTransfer();dt.items.add(new File([content],content+'.txt',{type:'text/plain'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))};
 file('slow-first-file');await delay(20);file('selected-second-file');await delay(250);
 await until(()=>!document.querySelector('button[type=submit]').disabled);
 document.querySelector('form').requestSubmit();await until(()=>requests.length===1&&!document.querySelector('form'));
 const hash=[...new Uint8Array(await realDigest('SHA-256',new TextEncoder().encode('selected-second-file')))].map(n=>n.toString(16).padStart(2,'0')).join('');
 ok(requests[0].amount===30000&&requests[0].evidenceSha256===hash,'Partial refund sends the selected file evidence hash despite asynchronous race');
 await until(()=>document.body.textContent.includes('60.000')||document.body.textContent.includes('60,000'));
 ok(remaining===60000,'Remaining obligation refreshes after successful recording');
 byText('Đối soát','Reconcile').click();await until(()=>document.querySelector('form'));fail=true;
 fill('bankCode','VCB');fill('transferReference','RF-BROWSER-1');fill('recipientAccount','1234567890');fill('recipientName','FIXTURE CUSTOMER');fill('evidenceReference','fixture/archive/2');fill('transferredAt','2026-12-03T14:00');fill('reconciliationNote','Retry fixture');
 const second=document.querySelector('input[type=file]');const dt=new DataTransfer();dt.items.add(new File(['second-evidence'],'evidence.txt'));second.files=dt.files;second.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>!document.querySelector('button[type=submit]').disabled);
 document.querySelector('form').requestSubmit();await until(()=>document.querySelector('[role=alert]'));
 ok(document.querySelector('[role=alert]').textContent.includes('Fixture conflict')&&remaining===60000,'Rejected receipt remains visible without changing the remaining amount');
 ok(document.documentElement.scrollWidth<=window.innerWidth,'Refund panel fits viewport without horizontal overflow');ok(errors.length===0,'No browser runtime errors');
 document.getElementById('qa').textContent=JSON.stringify({checks,errors,remaining,viewport:window.innerWidth,network:'Local fixture only; no production requests'});
}
main().catch(e=>document.getElementById('qa').textContent=JSON.stringify({error:String(e),errors,body:document.body.innerText.slice(-1500)}));
''')
with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
vite=None
try:
    vite=subprocess.Popen(['/opt/homebrew/opt/node@24/bin/node','node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',str(port),'--strictPort'],cwd=FRONT,stdout=open(OUT/'vite.log','w'),stderr=subprocess.STDOUT)
    for _ in range(100):
        try:
            urllib.request.urlopen(f'http://127.0.0.1:{port}/qa.html',timeout=.5).close();break
        except Exception:time.sleep(.1)
    else:raise RuntimeError('Vite did not start')
    results=[]
    for width,language in [(390,'vi'),(1440,'en')]:
        result=subprocess.run(['/opt/homebrew/opt/node@24/bin/node',str(Path(__file__).with_name('capture.mjs')),
                f'http://127.0.0.1:{port}/qa.html?{language}',str(width),str(OUT/f'refund-{language}-{width}.png')],
                capture_output=True,text=True,timeout=55)
        if result.returncode:raise RuntimeError(result.stderr[-1200:])
        report=json.loads(result.stdout)
        (OUT/f'{language}-{width}.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        assert 'error' not in report,report
        assert report['viewport']==width,report
        results.append(report)
    print(json.dumps(results,ensure_ascii=False),flush=True)
finally:
    if vite:
        vite.terminate()
        try:vite.wait(timeout=5)
        except subprocess.TimeoutExpired:vite.kill()
    shutil.rmtree(WORK,ignore_errors=True)
