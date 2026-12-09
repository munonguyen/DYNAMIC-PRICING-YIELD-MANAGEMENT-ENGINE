// Capture real application components with synthetic, local-only read responses.
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/index.css';
import i18n from '/src/shared/i18n';
import {marketplaceApi as api} from '/src/shared/api/marketplaceApi';
import {AdminSystemLayout} from '/src/web/roles/admin/layouts/AdminSystemLayout';
import {AccountantSystemLayout} from '/src/web/roles/accountant/layouts/AccountantSystemLayout';
import {LessorSystemLayout} from '/src/web/roles/lessor/layouts/LessorSystemLayout';
import {ModeratorSystemLayout} from '/src/web/roles/moderator/layouts/ModeratorSystemLayout';
import {WebAppShell} from '/src/web/layouts/WebAppShell';
import {AdminExecutivePortal} from '/src/web/roles/admin/components/AdminExecutivePortal';
import {AccountantAuditPortal} from '/src/web/roles/accountant/components/AccountantAuditPortal';
import {PayOsReviewPanel} from '/src/web/roles/accountant/components/PayOsReviewPanel';
import {ComplaintReviewPanel} from '/src/web/roles/accountant/components/ComplaintReviewPanel';
import {CustomerRefundPanel} from '/src/web/roles/accountant/components/CustomerRefundPanel';
import {LessorPartnerPortal} from '/src/web/roles/lessor/components/LessorPartnerPortal';
import {ModeratorTrustCenter} from '/src/web/roles/moderator/ModeratorTrustCenter';
import {AccountCenterPage} from '/src/web/roles/user/pages/AccountCenterPage';
import {MarketplaceExplorerSection} from '/src/web/roles/user/components/MarketplaceExplorerSection';

const params=new URLSearchParams(location.search);
const mode=params.get('mode')||'users';
const noop=()=>{};
const tenant='00000000-0000-0000-0000-000000000001';
const stamp='2026-12-07T03:30:00Z';
const uid=(n:number)=>'a0000000-0000-0000-0000-'+String(n+1).padStart(12,'0');
const names=['Minh Anh','Quang Huy','Ngọc Hà','Hoàng Nam','Thảo Vy'];
const venues=['An Phú Sports','Bình Thạnh Arena','Phú Nhuận Club','Thủ Đức Sports','Green Court'];
const sports=[{code:'TENNIS',name:'Tennis',icon:'tennis',status:'ACTIVE'},{code:'FOOTBALL',name:'Bóng đá',status:'ACTIVE'},{code:'BADMINTON',name:'Cầu lông',status:'ACTIVE'}];
function listing(n:number){return {groupId:uid(n),groupCode:'TENNIS-'+String(n+1).padStart(3,'0'),groupName:'Cụm sân Tennis '+String(n+1).padStart(2,'0'),tenantId:tenant,
 venueName:venues[n%5],venueAddress:'28 Đường Số 2, Thành phố Hồ Chí Minh',city:'Hồ Chí Minh',district:'An Phú',sportCode:'TENNIS',sportName:'Tennis',
 basePrice:200000,minPrice:150000,maxPrice:300000,depositPercent:20,slotMinutes:60,checkinMode:n%2?'QR_AND_PIN':'PIN_COUNTER',rentalMode:'FIXED_SLOT',
 imageUrl:'/images/sport-tennis-sunny.jpg',galleryImages:['/images/sport-tennis-sunny.jpg'],galleryMedia:[],totalUnits:4,published:true,staffChatEnabled:true,
 avgRating:4.7,rating:4.7,reviewCount:28,maxAdvanceDays:7,maxDurationHours:3,allowNextMonthBooking:false,balancePaymentMode:'AT_VENUE',acceptedPaymentProviders:['PAYOS'],addOnServices:[],
 provider:{providerId:tenant,providerName:'An Phú Sports',city:'Hồ Chí Minh',district:'An Phú',verified:false,badge:'',yearsPartner:2,responseRatePct:95,responseTimeLabel:'Trong ngày',totalManagedCourts:8,commissionRatePct:10,platformGuarantee:''},
 playProfile:{groupId:uid(n),sportCode:'TENNIS',version:1,configured:true,formatCodes:['TENNIS_DOUBLES'],simultaneousPlayerCounts:[4],formats:[{code:'TENNIS_DOUBLES',sportCode:'TENNIS',labelVi:'Sân đôi',labelEn:'Doubles',playersPerSide:2,simultaneousPlayers:4}]},
 upcomingSlots:[{slotStart:'2026-12-08T03:00:00Z',slotEnd:'2026-12-08T04:00:00Z',totalCapacity:4,availableCourts:3,currentDynamicPrice:200000}],
 slotSummary:{openSlotCount:8,morningOpenCount:3,afternoonOpenCount:3,eveningOpenCount:2,maxAvailableCourts:3,lowestOpenPrice:150000,nextSlotStart:'2026-12-08T03:00:00Z',nextSlotEnd:'2026-12-08T04:00:00Z',nextSlotAvailableCourts:3,nextSlotPrice:200000}}}
const listings=Array.from({length:4},(_,n)=>listing(n));
function tenantRow(n:number){return {id:tenant,code:'AP-'+(n+1),name:venues[n%5]+' '+(n+1),address:'Thành phố Hồ Chí Minh',phone:'',checkinMode:'QR_AND_PIN',staffChatEnabled:true,status:'ACTIVE',createdAt:stamp,groupCount:3,publishedGroupCount:2,unitCount:8,reservationCount:127,grossRevenueVnd:24000000,commissionRatePercent:10};}
function ticket(n:number){return {reservationId:uid(n),venueName:venues[n%5],venueAddress:'Thành phố Hồ Chí Minh',groupName:'Tennis '+String(n+1),unitNumber:String(n%4+1),slotStart:'2026-12-08T03:00:00Z',slotEnd:'2026-12-08T04:00:00Z',status:n%3?'CONFIRMED':'COMPLETED',lockedPrice:200000,depositAmount:40000,paidOnlineAmount:40000,remainingAtVenue:160000,checkinMode:'QR_AND_PIN',paymentProvider:'PAYOS',providerReference:'AP-DEMO-'+(n+1),paidAt:stamp};}
function complaint(n:number){return {id:uid(n),reservationId:uid(n+100),tenantId:tenant,venueName:venues[n%5],groupName:'Tennis '+(n%4+1),slotStart:'2026-12-08T03:00:00Z',status:'SUBMITTED',category:'SERVICE_QUALITY',subject:'Đề nghị kiểm tra dịch vụ sân #'+(n+1),description:'Khách hàng đề nghị hỗ trợ đối chiếu dịch vụ và lịch đặt sân.',requestedAmount:40000,approvedAmount:0,paidAmount:40000,refundedAmount:0,minimumRefundAmount:0,refundObligationId:null,bankCode:'',recipientAccount:'',recipientName:'',createdAt:stamp,updatedAt:stamp,version:1};}
function row(path:string,n:number,filter:URLSearchParams):any{
 if(path.endsWith('/admin/users/page'))return {id:uid(n),username:'thanhvien_'+(n+1),fullName:names[n%5]+' '+(n+1),email:'thanhvien'+(n+1)+'@example.test',phone:'',status:filter.get('status')||'ACTIVE',failedLoginAttempts:0,createdAt:stamp,lastLoginAt:stamp,roles:[{roleCode:n%4?'USER':'MANAGER',scope:n%4?'PLATFORM':'TENANT',tenantId:n%4?null:tenant}]};
 if(path.endsWith('/admin/tenants/page'))return {...tenantRow(n),id:uid(n+500),status:filter.get('status')||'ACTIVE'};
 if(path.endsWith('/admin/ledger-entries/page'))return {entryId:uid(n),journalId:uid(n+200),tenantId:tenant,tenantName:venues[n%5],reservationId:uid(n+100),accountCode:n%2?'ESCROW_LIABILITY':'BANK_CLEARING',entryType:'RENTAL_PAYMENT',direction:n%2?'CREDIT':'DEBIT',amount:40000,currency:'VND',occurredAt:stamp};
 if(path.endsWith('/admin/audit-logs/page'))return {auditId:uid(n),actorUserId:uid(n+10),actorUsername:'nhanvien_'+(n%5+1),actorRole:'STAFF',tenantId:tenant,tenantName:venues[n%5],action:['BOOKING_CONFIRMED','CHECK_IN_RECORDED','GROUP_PUBLISH_CHANGED'][n%3],entityType:'RESERVATION',entityId:uid(n+100),detailsJson:'{"source":"local_preview"}',createdAt:stamp};
 if(path.endsWith('/internal/lessor-applications/page'))return {id:uid(n),referenceCode:'AP-KYC-'+String(n+1).padStart(4,'0'),businessType:'ENTERPRISE',legalEntityName:'Công ty Thể thao '+venues[n%5],representativeFullName:names[n%5],maskedCccdNumber:'********1234',taxCode:'DEMO-ONLY',businessLicenseNumber:'HS-DEMO',venueName:venues[n%5]+' '+(n+1),venueAddress:'Thành phố Hồ Chí Minh',city:'Hồ Chí Minh',district:'An Phú',sportCodes:'TENNIS,BADMINTON',totalCourts:8,propertyRightType:'OWNERSHIP_CERT',propertyDocumentNumber:'DEMO',pcccCertificateNumber:'DEMO',bankCode:'VCB',maskedBankAccountNumber:'******0000',bankAccountHolder:'DU LIEU MAU',proposedDepositPercent:20,acceptedCommissionRate:10,otpVerified:true,riskScore:5,validationSummary:'Hồ sơ chờ thẩm định',status:filter.get('status')||'PENDING_REVIEW',createdAt:stamp};
 if(path.endsWith('/my-tickets/page')||path.endsWith('/payments/history/page'))return ticket(n);
 if(path.endsWith('/account/notifications/page'))return {id:uid(n),category:n%2?'PAYMENT':'TICKET_QR',title:n%2?'Đã ghi nhận khoản thanh toán':'Lịch đặt sân đã được xác nhận',body:'Lịch Tennis tại '+venues[n%5]+'. Mở chi tiết để kiểm tra thông tin đặt sân.',read:n%3===0,createdAt:stamp,roleScope:'USER',priority:'INFO',targetTab:'BOOKINGS'};
 if(path.endsWith('/finance/complaints/page'))return {...complaint(n),status:filter.get('status')||'SUBMITTED'};
 if(path.endsWith('/finance/refunds/page'))return {id:uid(n),reservationId:uid(n+100),tenantId:tenant,amount:40000,recordedAmount:0,remainingAmount:40000,status:'PENDING',createdAt:stamp};
 if(path.endsWith('/finance/payos/review/page'))return {id:uid(n),reservationId:uid(n+100),orderCode:710000+n,reference:'AP-REVIEW-'+(n+1),amount:40000,reason:'ADDITIONAL_TRANSFER',receivedAt:stamp};
 if(path.endsWith('/checkins/orders/page'))return {orderId:uid(n),reservationId:uid(n+100),providerId:tenant,groupId:uid(0),groupName:'Tennis '+(n%4+1),venueName:'An Phú Sports',sportName:'Tennis',unitNumber:String(n%4+1),slotLabel:'10:00–11:00',customerName:names[n%5],customerPhone:'',courtPrice:200000,addOnSummary:'',addOnTotal:0,paidEscrow:40000,remainingAtVenue:160000,paymentGateway:'PAYOS',qrCode:'',checkinMode:'QR_AND_PIN',status:filter.get('status')||'CONFIRMED',createdAtLabel:'07/12 10:30',slotStart:'2026-12-08T03:00:00Z',slotEnd:'2026-12-08T04:00:00Z'};
 if(path.endsWith('/checkins/history/page'))return {checkInId:uid(n),reservationId:uid(n+100),orderId:uid(n+100),groupId:uid(0),groupName:'Tennis '+(n%4+1),groupCheckinMode:'QR_AND_PIN',unitNumber:String(n%4+1),customerName:names[n%5],customerPhoneLast4:'0000',method:n%2?'QR_SCAN':'PIN_COUNTER',scannedByName:'Nhân viên mẫu',slotStart:'2026-12-07T03:00:00Z',scannedAt:stamp};
 if(path.endsWith('/lessor/reviews/page'))return {id:uid(n),reservationId:uid(n+100),groupId:uid(0),groupName:'Tennis '+(n%4+1),unitNumber:String(n%4+1),userId:uid(n+20),authorDisplayName:names[n%5],anonymous:false,overallRating:5,surfaceRating:5,lightingRating:4,serviceRating:5,quickTags:[],commentText:'Sân sạch đẹp, lịch đặt rõ ràng. Nhân viên hỗ trợ nhiệt tình.',mediaUrls:[],helpfulCount:2,viewerHelpful:false,status:'VISIBLE',playedAt:stamp,createdAt:stamp,editable:false};
 if(path.endsWith('/moderation/posts/page'))return {id:uid(n),authorId:uid(n+100),authorName:names[n%5],authorRole:'USER',postType:'FIND_OPPONENT',sportCode:'TENNIS',title:'Tìm bạn giao lưu Tennis cuối tuần #'+(n+1),body:'Nhóm mình đang tìm thêm bạn giao lưu tại An Phú, trình độ cơ bản đến trung bình.',slotsNeeded:4,slotsFilled:2,matchOpen:true,mediaUrls:[],status:'PENDING_MODERATION',riskScore:10,riskFlags:[],likeCount:0,fireCount:0,loveCount:0,commentCount:0,reportCount:0,createdAt:stamp};
 if(path.endsWith('/moderation/comments/page'))return {id:uid(n),postId:uid(n+100),authorId:uid(n+200),authorName:names[n%5],authorRole:'USER',body:'Bình luận mẫu đang chờ đội ngũ kiểm duyệt xem xét nội dung #'+(n+1),status:'PENDING_MODERATION',riskScore:35,likeCount:0,reportCount:1,createdAt:stamp};
 if(path.endsWith('/moderation/reports/page'))return {id:uid(n),targetType:'POST',targetId:uid(n+100),reporterId:uid(n+200),reporterName:names[n%5],targetAuthorName:names[(n+1)%5],targetExcerpt:'Nội dung bài đăng cần được xem xét bởi kiểm duyệt viên.',reasonCode:'SPAM',details:'Đề nghị xem xét nội dung lặp lại.',status:'OPEN',createdAt:stamp};
 if(path.endsWith('/listings/page'))return listing(n);
 return {};
}
const requests:any[]=[];(window as any).capture={requests,mode};
window.fetch=async(input,init)=>{
 const u=new URL(String(input),location.origin), path=u.pathname, query=u.searchParams;
 if(path.startsWith('/socket.io'))return new Promise((_,reject)=>setTimeout(()=>reject(new Error('Realtime disabled in isolated capture')),250));
 requests.push({path,query:Object.fromEntries(query)});
 if(init?.method && init.method!=='GET')throw Error('Capture fixture permits read requests only');
 let data:any=[];
 if(path.endsWith('/page')){
  const page=Number(query.get('page')||0),size=Number(query.get('size')||20);
  const total=path.endsWith('/complaints/page')&&!path.includes('/finance/')?0:query.get('status')&&query.get('status')!=='ALL'?67:200;
  const items=Array.from({length:Math.max(0,Math.min(size,total-page*size))},(_,i)=>row(path,page*size+i,query));
  data={items,page,size,totalElements:total,totalPages:Math.ceil(total/size),hasNext:(page+1)*size<total,hasPrevious:page>0};
 } else if(path.endsWith('/account/notifications'))data={items:[],unreadCount:18};
 return new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});
};
const profile={id:uid(1000),username:'khachhang_mau',firstName:'Minh',lastName:'Anh',email:'minhanh@example.test',phone:null,status:'ACTIVE',emailVerified:true,phoneVerified:false,emailVerifiedAt:stamp,phoneVerifiedAt:null,emailTicketEnabled:true,emailReceiptEnabled:true,inAppNotificationsEnabled:true,defaultCheckinNote:'',lastLoginAt:stamp,roles:[]};
const report:any={fromTime:'2026-12-01T00:00:00Z',toTime:'2026-12-08T00:00:00Z',doubleEntryBalanced:true};
for(const k of ['queryExecutionMs','totalActiveOrders','completedOrders','confirmedOrders','cancelledOrders','noShowOrders','vatInvoiceRequiredCount','vatInvoiceIssuedCount','grossMerchandiseValue','onlineEscrowCollected','counterRemainingCash','totalCustomerRefunded','pendingCustomerRefunds','totalForfeitedDeposits','realizedCompletedCommission','realizedForfeitCommission','realizedPlatformRevenue','accruedConfirmedCommission','grossSystemRevenue','effectiveTakeRatePct','estimatedVatPayable','estimatedGatewayFeeCost','netPlatformRevenueAfterVat','totalPartnerGrossPayable','totalPartnerAccruedPayable','totalPartnerDisbursed','remainingPartnerPayable'])report[k]=0;
for(const k of ['dailySeries','partnerSettlements','pendingPayoutRequests','settlementHistory','sportBreakdown','gatewayBreakdown','orderRows','vatInvoices'])report[k]=[];
const recon:any={doubleEntryBalanced:true,escrowLiabilityByTenant:[],mismatches:[],totalEscrowCredits:0,totalPlatformCommission:0,totalPartnerPayouts:0,totalForfeitedDeposits:0,totalCustomerRefundsPending:0};
Object.assign(api,{backendConnected:true,getAccessToken:()=> 'isolated-fixture-only',getAccountProfile:async()=>profile,getAccountNotifications:async()=>({items:[],unreadCount:18}),getVenueConversations:async()=>[],fetchAdminTenantsStrict:async()=>[tenantRow(0)],fetchAdminCommissionRulesStrict:async()=>[],listLessorApplicationsStrict:async()=>[],getPayOsReviewQueue:async()=>[],fetchPlatformRevenueReportStrict:async()=>report,getReconciliationStrict:async()=>recon,fetchCommissionAuditStrict:async()=>null,fetchPlatformAnalytics:async()=>null,getModerationOverview:async()=>({pendingPostCount:61,heldCommentCount:61,openReportCount:61,activeKeywordCount:12,mutedUserCount:0,pendingPosts:[],flaggedComments:[],openReports:[]}),listToxicKeywordRules:async()=>[],getModerationKycOverview:async()=>({pendingBankKycCount:0,pendingIdentityKycCount:0,pendingPartnerAppCount:61,bankKycRequests:[],identityKycSubmissions:[]}),getManagedListings:async()=>listings,getCheckInPendingOrders:async()=>[],getVenueCheckInHistory:async()=>[],getPendingCheckIns:async()=>[]});
let role='USER',currentPage='account',lessorTab='ORDERS_CHECKIN',adminTab='USER_ACCOUNTS';
if(['users','partners','kyc'].includes(mode)){role='ADMIN';currentPage='internal';adminTab=mode==='users'?'USER_ACCOUNTS':mode==='partners'?'LESSOR_INSPECTOR':'ADMIN_KYC';}
if(['ledger','audit','payos','refunds','complaints'].includes(mode)){role='ACCOUNTANT';currentPage='internal';adminTab=mode==='ledger'?'FINANCE_LEDGER':mode==='audit'?'AUDIT_TRAIL':'GATEWAY_RECON';}
if(['orders','checkins','reviews'].includes(mode)){role='MANAGER';currentPage='internal';lessorTab=mode==='orders'?'ORDERS_CHECKIN':mode==='checkins'?'QR_CHECKIN':'REVIEWS';}
if(mode.startsWith('mod-')){role='MODERATOR';currentPage='internal';}
if(mode==='catalogue')currentPage='courts';
const session:any={accessToken:'',expiresAt:'2050-01-01T00:00:00Z',userId:uid(1000),username:'preview',email:'preview@example.test',fullName:'Tài khoản xem trước',roles:[{roleCode:role,scope:role==='MANAGER'?'TENANT':'PLATFORM',tenantId:role==='MANAGER'?tenant:null}]};
let child:React.ReactNode;
if(role==='ADMIN')child=<AdminExecutivePortal session={session} activeRole="ADMIN" sports={sports as any} listings={listings as any} reconciliation={recon} kycQueue={[]} reviewingId={null} onReviewApplication={noop} staffChatEnabled onToggleStaffChat={noop} onOpenChatDrawer={noop} onAddSportDemo={async()=>{}} controlledTab={adminTab as any}/>;
else if(['ledger','audit','payos','refunds','complaints'].includes(mode))child=<AccountantAuditPortal session={session} sports={sports as any} controlledTab={adminTab as any}/>;
else if(role==='MANAGER')child=<LessorPartnerPortal session={session} activeRole="MANAGER" sports={sports as any} listings={listings as any} staffChatEnabled onToggleStaffChat={noop} onOpenChatDrawer={noop} controlledTab={lessorTab as any} onUpdateListingPricing={noop} onUpdateListingServices={noop} onToggleListingPublished={noop} onCreateListingSlot={async()=>{}} onCreateNewListing={async()=>{}} onUpdateProviderProfile={noop}/>;
else if(role==='MODERATOR')child=<ModeratorTrustCenter session={session}/>;
else if(mode==='catalogue')child=<MarketplaceExplorerSection sports={sports as any} listings={listings as any} locations={[]} announcements={[]} selectedLocationId="ALL" onSelectLocationId={noop} onOpenAnnouncementsPage={noop} selectedSport="ALL" onSelectSport={noop} checkinFilter="ALL" onChangeCheckinFilter={noop} activeListing={null} activeSlotStart={null} activeQuote={null} quoteLoading={false} countdownLabel="" onSelectSlot={noop} courtPicker={{} as any} onProceedToHold={noop} onOpenVenueChat={noop}/>;
else child=<AccountCenterPage session={session} initialTab={(mode==='bookings'?'BOOKINGS':mode==='notifications'?'NOTIFICATIONS':'PAYMENTS')} onSessionUpdated={noop} onLogout={noop} onBackToCourts={noop}/>;
if(role==='ADMIN')child=<AdminSystemLayout>{child}</AdminSystemLayout>;
else if(role==='ACCOUNTANT')child=<AccountantSystemLayout>{child}</AccountantSystemLayout>;
else if(role==='MANAGER')child=<LessorSystemLayout>{child}</LessorSystemLayout>;
else if(role==='MODERATOR')child=<ModeratorSystemLayout>{child}</ModeratorSystemLayout>;
else if(mode==='catalogue')child=<div className="pt-14 sm:pt-16">{child}</div>;
await i18n.changeLanguage('vi');
(window as any).capture.copy=(key:string)=>i18n.t(key);
createRoot(document.getElementById('root')!).render(<WebAppShell currentPage={currentPage as any} session={session} activeRole={role as any} lessorTab={lessorTab as any} adminTab={adminTab as any} operationNotice={null} onDismissNotice={noop} onNavigate={noop} onSelectRole={noop} onOpenAuthModal={noop} onLogout={noop} onSelectLessorTab={noop} onSelectAdminTab={noop}>{child}</WebAppShell>);
