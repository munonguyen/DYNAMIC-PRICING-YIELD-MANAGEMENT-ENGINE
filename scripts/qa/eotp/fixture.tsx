import React, { useCallback, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@shared/i18n';
import './src/index.css';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ContactVerificationCards } from '@web/roles/user/components/ContactVerificationCards';
import { CheckoutContactFields } from '@web/roles/user/components/CheckoutContactFields';
import type { AccountProfile } from '@shared/types/marketplace';

marketplaceApi.setAccessToken('browser-fixture-only');
const profile: AccountProfile={id:'10000000-0000-0000-0000-000000000001',username:'fixture',firstName:'OTP',lastName:'Fixture',
  email:'fixture@example.test',phone:'+84912345678',status:'ACTIVE',emailVerified:false,emailVerifiedAt:null,
  phoneVerified:false,phoneVerifiedAt:null,emailTicketEnabled:false,emailReceiptEnabled:false,inAppNotificationsEnabled:true,
  defaultCheckinNote:null,lastLoginAt:null,roles:[]};
function App(){
  const [phone,setPhone]=useState('+84912345678');const [user,setUser]=useState(profile);const [visible,setVisible]=useState(true);
  const [verified,setVerified]=useState(false);const [calls,setCalls]=useState(0);
  const [reservation,setReservation]=useState('20000000-0000-0000-0000-000000000001');
  const mode=new URLSearchParams(location.search).get('mode')||'profile';
  const onVerified=useCallback((updated:AccountProfile)=>{setUser(updated);setCalls(c=>c+1);},[]);
  const autofill=useCallback(()=>{},[]);
  return <main className="mx-auto max-w-3xl p-4">
    <button id="change" onClick={()=>setPhone('+84987654321')}>Change phone</button>
    <button id="hide" onClick={()=>setVisible(v=>!v)}>Unmount</button>
    <button id="reservation" onClick={()=>setReservation('20000000-0000-0000-0000-000000000002')}>Change reservation</button>
    <output id="calls">{calls}</output><output id="verified">{String(verified)}</output>
    {visible&&(mode==='profile'?<ContactVerificationCards profile={user} email={user.email} phone={phone} phoneCountry="VN" dateLocale="vi-VN" onVerified={onVerified}/>
      :<CheckoutContactFields ownerId={user.id} reservationId={reservation} locked={false} holdExpired={false}
        name="OTP Fixture" phone={phone} email="fixture@example.test" country="VN" onNameChange={()=>{}}
        onPhoneChange={setPhone} onCountryChange={()=>{}} onEmailChange={()=>{}} onAutofill={autofill} onVerifiedChange={setVerified}/>)}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
