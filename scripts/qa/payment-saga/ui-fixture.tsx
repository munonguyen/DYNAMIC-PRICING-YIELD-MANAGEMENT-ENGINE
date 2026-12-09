import React from 'react';
import {createRoot} from 'react-dom/client';
import '@shared/i18n';
import './src/index.css';
import {PaymentSagaNotice} from '@shared/components/ui/PaymentSagaNotice';
import * as guards from '@shared/types/paymentSaga';
import {CustomerBalancePayment} from '@web/roles/user/components/CustomerBalancePayment';
import {marketplaceApi} from '@shared/api/marketplaceApi';
import i18n from '@shared/i18n';

const params=new URLSearchParams(location.search);
const state=params.get('state')||'PAYMENT_UNKNOWN';
const lang=params.get('lang')==='en'?'en':'vi';
const unpaid=['LINK_CREATING','AWAITING_PAYMENT','PAYMENT_UNKNOWN','CANCEL_REQUESTED','CANCELLED_UNPAID','EXPIRED_UNPAID'].includes(state);
const value={id:'019b0000-0000-7000-8000-000000000001',state,purpose:'BALANCE',receivedAmount:unpaid?0:88000,allocatedAmount:0,
  refundDue:state==='REFUND_PENDING'?88000:0,refundedAmount:state==='REFUNDED'?88000:0,
  paidAt:unpaid?null:'2026-12-07T12:00:00Z',confirmedAt:params.get('history')?'2026-12-07T11:59:00Z':null,
  nextCheckAt:'2026-12-07T12:00:10Z',allowedActions:['CHECK_STATUS'],reason:'INTERNAL_SECRET_REASON'};
let refreshes=0;
(window as any).qa={guards,refreshes:()=>refreshes};
marketplaceApi.getBookingPaymentStatus=async()=>({reservationId:'fixture',reservationStatus:'CONFIRMED',paymentStatus:'VERIFIED',paidAmount:10000,
  remainingAtVenue:88000,requestedAmount:null,provider:'PAYOS',providerReference:'FIXTURE',verifiedAt:null,paymentQr:null,balancePayment:null,saga:value});
await i18n.changeLanguage(lang);
createRoot(document.getElementById('root')!).render(<main style={{maxWidth:800,margin:'auto',padding:16}}>
  {params.get('mode')==='balance'?<CustomerBalancePayment reservationId="fixture"/>:
  <PaymentSagaNotice status={value} lang={lang} onRefresh={()=>refreshes++}/>}
</main>);
