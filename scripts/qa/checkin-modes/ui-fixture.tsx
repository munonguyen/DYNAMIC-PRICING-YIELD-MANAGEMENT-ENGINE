import React from 'react';
import { createRoot } from 'react-dom/client';
import '/src/index.css';
import i18n from '/src/shared/i18n';
import { marketplaceApi as api } from '/src/shared/api/marketplaceApi';
import { LessorPartnerPortal } from '/src/web/roles/lessor/components/LessorPartnerPortal';
import { resolveTicketPassDisplay } from '/src/shared/utils/checkinMode';

const params=new URLSearchParams(location.search),mode=params.get('mode')||'QR_AND_PIN';
const errors:string[]=[],checks:string[]=[];
window.addEventListener('error',e=>errors.push(e.message));window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
window.fetch=async()=>{throw Error('Unexpected external API call')};
const delay=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const ok=(v:unknown,label:string)=>{if(!v)throw Error(label);checks.push(label)};
const noop=()=>{};
async function main(){
 await i18n.changeLanguage(params.get('lang')||'vi');
 const display=resolveTicketPassDisplay(mode,'fixture-qr','651905');
 ok(display.showQr===(mode!=='PIN_COUNTER'),'Customer helper QR visibility matches mode');
 ok(display.showPin===(mode!=='QR_STAFF'),'Customer helper PIN visibility matches mode');
 const order={orderId:'FIXTURE-ORDER',reservationId:'fixture-reservation',providerId:'fixture-tenant',groupId:'fixture-group',
 groupName:'Fixture court',venueName:'Fixture venue',sportName:'Pickleball',unitNumber:'01',slotLabel:'16:00–18:00',
 customerName:'Fixture Guest',customerPhone:'+84900000000',courtPrice:300000,addOnTotal:0,paidEscrow:90000,
 remainingAtVenue:210000,paymentGateway:'PAYOS',qrCode:'',status:'CONFIRMED',createdAtLabel:'04/12/2026',checkinMode:mode};
 api.getVenueOrders=async()=>[order];api.getVenueStaff=async()=>[];api.listConversationSummaries=async()=>[];
 api.fetchLessorAnalytics=async()=>({dailyRevenue:[],hourlyOccupancy:[],channelBreakdown:[],courtPerformance:[],recentOrders:[]});
 api.getTenantEscrowWallet=async()=>{throw Error('Fixture wallet unused')};
 const session={accessToken:'fixture',expiresAt:'2030-01-01',userId:'fixture-user',username:'fixture-staff',fullName:'Fixture Staff',
 email:'fixture@example.test',roles:[{roleCode:'MANAGER',scope:'TENANT',tenantId:'fixture-tenant'}]};
 createRoot(document.getElementById('root')!).render(<LessorPartnerPortal session={session} activeRole="MANAGER" sports={[]} listings={[]}
 controlledTab="ORDERS_CHECKIN" staffChatEnabled={false} onToggleStaffChat={noop} onOpenChatDrawer={noop}
 onUpdateListingPricing={noop} onUpdateListingServices={noop} onToggleListingPublished={noop}
 onCreateListingSlot={async()=>{}} onCreateNewListing={async()=>{}} onUpdateProviderProfile={noop}/>);
 await delay(1000);
 ok(document.body.innerText.includes('FIXTURE-ORDER'),'Fixture order loaded');
 const labels=mode==='QR_AND_PIN'?['Quét QR / Nhập PIN','Scan QR / Enter PIN']:mode==='PIN_COUNTER'?['Nhập PIN','Enter PIN']:['Quét QR','Scan QR'];
 const button=[...document.querySelectorAll('button')].find(b=>labels.includes(b.textContent?.trim()||''));
 ok(button,'Mode-aware order check-in button');button!.click();await delay(500);
 const buttons=[...document.querySelectorAll('button')];
 const qrTab=buttons.find(b=>b.textContent?.trim()===i18n.t('opsExtra.staff.qrModal.tabScanner'));
 const pinTab=buttons.find(b=>b.textContent?.trim()===i18n.t('opsExtra.staff.qrModal.tabPin'));
 if(mode==='QR_AND_PIN'){
  ok(qrTab&&pinTab,'Dual-mode staff modal exposes both tabs');pinTab!.click();await delay(200);
  ok(document.querySelector('input[maxlength="6"]'),'Can switch from QR to 6-digit PIN form');
 }else ok(!qrTab&&!pinTab,'Single-mode modal has no forbidden method switch');
 ok(errors.length===0,'No runtime errors');ok(document.documentElement.scrollWidth<=innerWidth,'No page horizontal overflow');
 document.getElementById('qa')!.textContent=JSON.stringify({mode,width:innerWidth,language:i18n.language,checks,errors,productionWrites:false});
}
main().catch(e=>document.getElementById('qa')!.textContent=JSON.stringify({mode,error:String(e),errors,body:document.body.innerText.slice(-1600)}));
