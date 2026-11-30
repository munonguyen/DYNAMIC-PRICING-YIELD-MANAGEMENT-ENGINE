package com.yieldengine;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.repository.PartnerSettlementRepository;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.TimestampRange;
import com.yieldengine.security.*;
import com.yieldengine.record.security.*;
import com.yieldengine.service.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import java.nio.file.*;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/** Deliberate audit expectations: failures identify discrepancies, not a repaired implementation.
 * Runner stages this file temporarily; never runs against a public database or bank. */
@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-role-audit-no-env.properties",
    "elasticsearch.enabled=false", "vietqr.enabled=false", "spring.mail.host=127.0.0.1", "spring.mail.port=1"})
@AutoConfigureMockMvc
@Transactional
class InternalRoleAggregationAuditTest {
    static final ZoneId VN=ZoneId.of("Asia/Ho_Chi_Minh");
    static final List<Map<String,Object>> evidence=Collections.synchronizedList(new ArrayList<>());
    @Autowired JdbcTemplate db;
    @Autowired SearchAndAnalyticsSyncService analytics;
    @Autowired SearchAndAnalyticsRepositoryCustom analyticsRepo;
    @Autowired AccountantRevenueService accountant;
    @Autowired AdminGovernanceService admin;
    @Autowired VenueOperationsDashboard staff;
    @Autowired ModerationService moderation;
    @Autowired PartnerSettlementRepository settlements;
    @Autowired FinanceLedgerService ledger;
    @Autowired SessionStorePort sessions;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AuthService auth;
    @Autowired jakarta.persistence.EntityManager entityManager;
    UUID tenant,group,unit,user;
    Instant start;
    @BeforeEach void seed(){
        tenant=UUID.randomUUID();group=UUID.randomUUID();unit=UUID.randomUUID();
        String username="audit_"+UUID.randomUUID().toString().substring(0,8);
        user=auth.register(new com.yieldengine.record.auth.RegisterRequest(username,username+"@example.test","AuditFixture123!","Audit","User",null)).id();
        entityManager.flush();
        start=LocalDate.now(VN).atTime(10,0).atZone(VN).toInstant();
        db.update("INSERT INTO tenants(id,code,name) VALUES(?,?,?)",tenant,"AUDIT_"+tenant.toString().substring(0,8),"Audit isolated venue");
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id,publish_status) VALUES(?,?,?,'Audit court',300000,300000,300000,1,'PUBLISHED')",group,tenant,"AUDIT");
        db.update("INSERT INTO units(id,tenant_id,group_id,unit_number) VALUES(?,?,?,'AUDIT_01')",unit,tenant,group);
    }
    record Rental(UUID booking,UUID reservation){}
    Rental rental(String status,long deposit){return rental(status,deposit,start,1);}
    Rental rental(String status,long deposit,Instant at,int duration){
        UUID b=UUID.randomUUID(),r=UUID.randomUUID();
        db.update("INSERT INTO bookings(id,tenant_id,user_id,total_amount,deposit_total,status) VALUES(?,?,?,300000,?,'CONFIRMED')",b,tenant,user,deposit);
        db.update("INSERT INTO reservations(id,slot_start,slot_end,duration_slots,tenant_id,booking_id,group_id,unit_id,user_id,status,locked_price,deposit_amount,pricing_audit,policy_snapshot,hold_expires_at,confirmed_at,checked_in_at) VALUES(?,?,?,?,?,?,?,?,?,?,300000,?,'{}'::jsonb,'{\"rentalCommissionPct\":10,\"forfeitCommissionPct\":10,\"balancePaymentMode\":\"ONLINE_OPTIONAL\"}'::jsonb,now()+interval '1 hour',now(),?)",
            r,ts(at),ts(at.plusSeconds(3600L*duration)),duration,tenant,b,group,unit,user,status,deposit,"COMPLETED".equals(status)?ts(Instant.now()):null);
        return new Rental(b,r);
    }
    UUID payment(Rental r,String type,long amount,boolean verified,String provider,Instant at){
        UUID id=UUID.randomUUID();
        db.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,amount,status,payment_type,gateway_verified_at) VALUES(?,?,?,?,?,?,'SUCCESS',?,?)",id,tenant,r.booking,provider,"AUDIT_"+UUID.randomUUID(),amount,type,verified?ts(at):null);
        return id;
    }
    void journal(Rental r,String event,String[] accounts,String[] directions,long[] amounts){
        journal(r,event,accounts,directions,amounts,"AUDIT_"+UUID.randomUUID(),null);
    }
    void journal(Rental r,String event,String[] accounts,String[] directions,long[] amounts,String key,UUID paymentId){
        UUID j=UUID.randomUUID();long total=0;for(int i=0;i<amounts.length;i++)if(directions[i].equals("DEBIT"))total+=amounts[i];
        db.update("INSERT INTO ledger_journals(id,idempotency_key,tenant_id,reservation_id,event_type,total_amount) VALUES(?,?,?,?,?,?)",j,key,tenant,r.reservation,event,total);
        for(int i=0;i<amounts.length;i++)db.update("INSERT INTO ledger_entries(id,journal_id,tenant_id,reservation_id,account_code,entry_type,direction,amount,payment_id) VALUES(?,?,?,?,?,'REVENUE',?,?,?)",UUID.randomUUID(),j,tenant,r.reservation,accounts[i],directions[i],amounts[i],paymentId);
    }
    static Timestamp ts(Instant i){return Timestamp.from(i);}
    com.yieldengine.record.finance.PlatformRevenueReportResponse report(){return accountant.buildRevenueReport(tenant,null,null);}
    void check(String id,String role,String metric,Object expected,Object actual){
        boolean pass=Objects.equals(expected,actual);evidence.add(Map.of("id",id,"role",role,"metric",metric,"expected",expected,"actual",actual,"result",pass?"PASS":"FAIL"));
        assertEquals(expected,actual,id+" "+metric);
    }
    @AfterEach void clear(){AuthContext.clear();}
    @AfterAll static void save()throws Exception{
        Path p=Path.of("target/internal-role-aggregation-audit.json");
        new ObjectMapper().findAndRegisterModules().writerWithDefaultPrettyPrinter().writeValue(p.toFile(),Map.of("executedAt",Instant.now().toString(),"surface","Isolated PostgreSQL with real repositories/services and MockMvc; expected failures expose current implementation discrepancies","checks",evidence));
    }
    @Test void accountantMustExcludeUnverifiedSuccess(){
        var r=rental("CONFIRMED",90000);payment(r,"DEPOSIT",90000,false,"VIETQR_NAPAS",Instant.now());
        check("ACC-01","ACCOUNTANT","onlineEscrowCollected without gateway proof",0L,report().onlineEscrowCollected());
    }
    @Test void accountantMustIncludeFullSettlement(){
        var r=rental("CONFIRMED",90000);payment(r,"FULL_SETTLEMENT",300000,true,"VIETQR_NAPAS",Instant.now());
        check("ACC-02","ACCOUNTANT","onlineEscrowCollected after full payment",300000L,report().onlineEscrowCollected());
    }
    @Test void commissionDebtMustNotBeCalledPartnerDisbursement(){
        var r=rental("COMPLETED",0);journal(r,"RENTAL_COMPLETED",new String[]{"VENUE_PAYABLE","PLATFORM_COMMISSION_REVENUE"},new String[]{"DEBIT","CREDIT"},new long[]{30000,30000});
        check("ACC-03","ACCOUNTANT","totalPartnerDisbursed with commission debt and no payout",0L,report().totalPartnerDisbursed());
    }
    @Test void refundEntitlementMustNotBeReportedAsAlreadyRefunded(){
        var r=rental("CANCELLED",90000);db.update("UPDATE reservations SET refund_amount=90000,cancelled_at=now() WHERE id=?",r.reservation);
        payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now());
        journal(r,"CANCELLATION_REFUND",new String[]{"PLATFORM_ESCROW_LIABILITY","CUSTOMER_REFUND_PAYABLE"},new String[]{"DEBIT","CREDIT"},new long[]{90000,90000});
        check("ACC-04","ACCOUNTANT","totalCustomerRefunded before verified refund",0L,report().totalCustomerRefunded());
    }
    @Test void analyticsWithdrawableMustRespectHeldFunds(){
        var r=rental("COMPLETED",300000);payment(r,"FULL_SETTLEMENT",300000,true,"VIETQR_NAPAS",Instant.now());
        journal(r,"RENTAL_COMPLETED",new String[]{"PLATFORM_ESCROW_LIABILITY","PLATFORM_COMMISSION_REVENUE","VENUE_PAYABLE"},new String[]{"DEBIT","CREDIT","CREDIT"},new long[]{300000,30000,270000});
        long available=settlements.balance(tenant).available();assertEquals(0,available);
        check("AGG-01","MANAGER/ADMIN","analytics withdrawable vs authoritative available during 24h hold",available,analytics.getDashboardAnalytics("LESSOR",tenant,7).withdrawableBalance());
    }
    @Test void multiHourRentalMustOccupyEveryCoveredSlot(){
        rental("CONFIRMED",90000,start,2);
        for(int h=0;h<2;h++){Instant at=start.plusSeconds(h*3600L);db.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity) VALUES(?,?,?,?,1)",group,ts(at),tenant,ts(at.plusSeconds(3600)));db.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,confirmed_count,total_capacity) VALUES(?,?,?,1,1)",group,ts(at),tenant);}
        var slots=analyticsRepo.findSlotCapacities(new TimestampRange(start,start.plusSeconds(7200)),tenant);
        check("AGG-02","MANAGER/ADMIN","booked slot-units for a two-hour rental",2L,slots.stream().mapToLong(s->s.booked()).sum());
    }
    @Test void paymentChannelTotalsMustRetainEachProvider(){
        var r=rental("COMPLETED",90000);payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now().minusSeconds(60));payment(r,"BALANCE",210000,true,"MOMO_WALLET",Instant.now());
        var rows=analytics.getDashboardAnalytics("LESSOR",tenant,7).channelBreakdown();
        check("AGG-03","MANAGER","distinct channels for VietQR deposit plus MoMo balance",2,rows.size());
    }
    @Test void adminTenantGmvMustNotIncludeUnconfirmedHold(){
        rental("HELD",90000);
        var row=admin.listTenantOverviews().stream().filter(t->t.id().equals(tenant)).findFirst().orElseThrow();
        check("ADM-01","ADMIN","tenant grossRevenueVnd with only an unpaid HELD reservation",0L,row.grossRevenueVnd());
    }
    @Test void staffOnlineRevenueMustNetOnlyVerifiedGatewayFlows(){
        var r=rental("COMPLETED",90000);payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now().minusSeconds(2));payment(r,"REFUND",10000,true,"VIETQR_NAPAS",Instant.now().minusSeconds(1));payment(r,"BALANCE",210000,false,"MOMO_WALLET",Instant.now());
        check("STAFF-01","STAFF","verified online receipts net of verified refunds",80000L,staff.load(tenant).revenue().today());
    }
    @Test void staffMustUseVietnameseDayBoundaries(){
        var r=rental("COMPLETED",90000);Instant boundary=LocalDate.now(VN).atStartOfDay(VN).toInstant();payment(r,"DEPOSIT",50000,true,"VIETQR_NAPAS",boundary.plusSeconds(60));payment(r,"DEPOSIT",40000,true,"VIETQR_NAPAS",boundary.minusSeconds(60));
        check("STAFF-02","STAFF","today receipts around Vietnamese midnight",50000L,staff.load(tenant).revenue().today());
    }
    @Test void staffMustSeparateOnlineAndCounterReceipts(){
        var r=rental("COMPLETED",90000);payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now().minusSeconds(2));
        db.update("INSERT INTO counter_rental_receipts(reservation_id,tenant_id,amount,received_by) VALUES(?,?,210000,?)",r.reservation,tenant,user);
        var result=staff.load(tenant);assertEquals(90000,result.revenue().today());assertEquals(210000,result.counterRevenue().today());
        check("STAFF-03","STAFF","total receipts includes online and recorded cash exactly once",300000L,result.totalRevenue().today());
    }
    @Test void moderatorTotalMustNotBeTruncatedToQueuePage(){
        long before=moderation.getDashboardOverview().pendingPostCount();
        for(int i=0;i<65;i++)db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Audit user','EXPERIENCE_SHARE','PICKLEBALL','Isolated aggregation audit','PENDING_MODERATION')",UUID.randomUUID(),user);
        var result=moderation.getDashboardOverview();assertEquals(60,result.pendingPosts().size());
        check("MOD-01","MODERATOR","pending count includes rows beyond first 60",before+65,result.pendingPostCount());
    }
    @Test void balancedLedgerMustRemainBalanced(){
        var r=rental("COMPLETED",0);journal(r,"RENTAL_COMPLETED",new String[]{"VENUE_PAYABLE","PLATFORM_COMMISSION_REVENUE"},new String[]{"DEBIT","CREDIT"},new long[]{30000,30000});
        check("LEDGER-01","ACCOUNTANT","balanced journal reconciliation",true,ledger.reconcile(tenant,null,null).doubleEntryBalanced());
    }
    @Test void invoiceCommissionMustMatchFrozenRentalCommission(){
        var r=rental("COMPLETED",90000);payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now());
        journal(r,"RENTAL_COMPLETED",new String[]{"PLATFORM_ESCROW_LIABILITY","PLATFORM_COMMISSION_REVENUE","VENUE_PAYABLE"},new String[]{"DEBIT","CREDIT","CREDIT"},new long[]{90000,30000,60000});
        var actor=new SessionPrincipal(user,"isolated-audit",List.of(new RoleGrant("ACCOUNTANT","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        accountant.issueVatInvoice(r.booking,new com.yieldengine.record.finance.IssueVatInvoiceRequest("AUDIT-"+UUID.randomUUID(),"Audit venue","0100000000","Isolated fixture"),actor);
        long actual=db.queryForObject("SELECT taxable_commission_amount FROM vat_invoices WHERE booking_id=?",Long.class,r.booking);
        check("ACC-05","ACCOUNTANT","VAT invoice commission vs locked price 300000 at 10%",30000L,actual);
    }
    @Test void orderSheetMustCoverAllReportedOrders(){
        for(int i=0;i<260;i++)rental("CONFIRMED",0,start.minusSeconds(i*3600L),1);
        var report=report();assertEquals(260,report.confirmedOrders());
        check("ACC-06","ACCOUNTANT","order detail rows available for CSV with 260 confirmed orders",260,report.orderRows().size());
    }
    @Test void genuinePayoutMustStillBeCounted(){
        var r=rental("COMPLETED",0);
        journal(r,"MANUAL_ADJUSTMENT",new String[]{"VENUE_PAYABLE","GATEWAY_CLEARING"},new String[]{"DEBIT","CREDIT"},new long[]{30000,30000},"PARTNER_PAYOUT:"+tenant+":FIXTURE",null);
        check("FIX-01","ACCOUNTANT","actual payout journal still included",30000L,report().totalPartnerDisbursed());
    }
    @Test void verifiedPartialRefundMustStaySeparateFromRemainingRefund(){
        var r=rental("CANCELLED",90000);db.update("UPDATE reservations SET refund_amount=90000,cancelled_at=now() WHERE id=?",r.reservation);
        payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now());
        journal(r,"CANCELLATION_REFUND",new String[]{"PLATFORM_ESCROW_LIABILITY","CUSTOMER_REFUND_PAYABLE"},new String[]{"DEBIT","CREDIT"},new long[]{90000,90000});
        UUID refund=payment(r,"REFUND",30000,true,"VIETQR_NAPAS",Instant.now());
        journal(r,"MANUAL_ADJUSTMENT",new String[]{"CUSTOMER_REFUND_PAYABLE","GATEWAY_CLEARING"},new String[]{"DEBIT","CREDIT"},new long[]{30000,30000},"AUDIT_REFUND:"+refund,refund);
        var report=report();assertEquals(60000,report.pendingCustomerRefunds());assertEquals(30000,report.orderRows().get(0).refundAmount());assertEquals("REFUND_PENDING",report.orderRows().get(0).revenueRecognitionState());
        check("FIX-02","ACCOUNTANT","verified partial refund is counted as paid, not entire entitlement",30000L,report.totalCustomerRefunded());
    }
    @Test void cashCommissionDebtMustReducePayableWithoutFakePayout(){
        var paid=rental("COMPLETED",90000);payment(paid,"FULL_SETTLEMENT",300000,true,"VIETQR_NAPAS",Instant.now());
        journal(paid,"RENTAL_COMPLETED",new String[]{"PLATFORM_ESCROW_LIABILITY","PLATFORM_COMMISSION_REVENUE","VENUE_PAYABLE"},new String[]{"DEBIT","CREDIT","CREDIT"},new long[]{300000,30000,270000});
        var cash=rental("COMPLETED",0,start.plusSeconds(3600),1);journal(cash,"RENTAL_COMPLETED",new String[]{"VENUE_PAYABLE","PLATFORM_COMMISSION_REVENUE"},new String[]{"DEBIT","CREDIT"},new long[]{30000,30000});
        var report=report();assertEquals(0,report.totalPartnerDisbursed());
        check("FIX-03","ACCOUNTANT","cash commission debt offsets partner payable",240000L,report.remainingPartnerPayable());
    }
    @Test void matureBalanceMustExcludePendingWithdrawalAndIgnoreReportWindow(){
        var r=rental("COMPLETED",90000,start.minusSeconds(10*86400),1);
        db.update("UPDATE reservations SET checked_in_at=slot_end WHERE id=?",r.reservation);
        journal(r,"RENTAL_COMPLETED",new String[]{"PLATFORM_ESCROW_LIABILITY","PLATFORM_COMMISSION_REVENUE","VENUE_PAYABLE"},new String[]{"DEBIT","CREDIT","CREDIT"},new long[]{300000,30000,270000});
        db.update("UPDATE tenants SET bank_verified=true,bank_code='VCB',bank_account_number='10000001',bank_account_holder='AUDIT VENUE' WHERE id=?",tenant);
        db.update("INSERT INTO partner_payout_requests(id,request_code,tenant_id,requested_by,requested_amount,status) VALUES(?,?,?, ?,100000,'PENDING')",UUID.randomUUID(),"AUDIT-REQ-"+UUID.randomUUID().toString().substring(0,8),tenant,user);
        var result=analytics.getDashboardAnalytics("LESSOR",tenant,3);assertEquals(0,result.totalBookings());
        check("FIX-04","MANAGER/ADMIN","mature carried balance net of pending withdrawal",170000L,result.withdrawableBalance());
    }
    @Test void mixedChannelsMustKeepExactAmounts(){
        var r=rental("COMPLETED",90000);payment(r,"DEPOSIT",90000,true,"VIETQR_NAPAS",Instant.now().minusSeconds(60));payment(r,"BALANCE",210000,true,"MOMO_WALLET",Instant.now());
        var channels=analytics.getDashboardAnalytics("LESSOR",tenant,7).channelBreakdown();
        var amounts=new HashMap<String,Long>();for(var c:channels)amounts.put(c.label(),c.amount());
        check("FIX-05","MANAGER","provider volumes remain exact",Map.of("VietQR Napas 247",90000L,"Ví MoMo",210000L),amounts);
    }
    @Test void invoiceRetryMustPreserveFrozenAmountsAfterRateChange(){
        var r=rental("COMPLETED",90000);String number="AUDIT-"+UUID.randomUUID();
        var actor=new SessionPrincipal(user,"isolated-audit",List.of(new RoleGrant("ACCOUNTANT","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        var request=new com.yieldengine.record.finance.IssueVatInvoiceRequest(number,"Audit venue","0100000000","Isolated fixture");
        var first=accountant.issueVatInvoice(r.booking,request,actor);
        ledger.createCommissionRule(new com.yieldengine.record.finance.CreateCommissionRuleRequest(tenant,null,new java.math.BigDecimal("25"),"LOCKED_PRICE",true,Instant.now().minusSeconds(86400),Instant.now().plusSeconds(86400)),user);
        var second=accountant.issueVatInvoice(r.booking,request,actor);assertEquals(first.get("vatAmount"),second.get("vatAmount"));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM vat_invoices WHERE booking_id=?",Integer.class,r.booking));
        check("FIX-06","ACCOUNTANT","issued invoice commission remains frozen on retry",30000L,db.queryForObject("SELECT taxable_commission_amount FROM vat_invoices WHERE booking_id=?",Long.class,r.booking));
    }
    @Test void sharedBookingPaymentMustNotBeCountedPerReservation(){
        var a=rental("CONFIRMED",90000);
        var b=rental("CONFIRMED",90000,start.plusSeconds(3600),1);
        db.update("UPDATE reservations SET booking_id=? WHERE id=?",a.booking,b.reservation);
        db.update("UPDATE bookings SET total_amount=600000 WHERE id=?",a.booking);
        payment(a,"DEPOSIT",300000,true,"VIETQR_NAPAS",Instant.now());
        check("FIX-07","MANAGER/ADMIN","one booking payment allocated once across reservations",300000L,analytics.getDashboardAnalytics("LESSOR",tenant,7).escrowHeld());
    }
    @Test void invoiceChangeMustNotRewriteIssuedDocument(){
        var r=rental("COMPLETED",90000);var actor=new SessionPrincipal(user,"isolated-audit",List.of(new RoleGrant("ACCOUNTANT","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        accountant.issueVatInvoice(r.booking,new com.yieldengine.record.finance.IssueVatInvoiceRequest("AUDIT-FIRST","Audit venue","0100000000","Fixture"),actor);
        assertThrows(com.yieldengine.exception.BusinessConflictException.class,()->accountant.issueVatInvoice(r.booking,new com.yieldengine.record.finance.IssueVatInvoiceRequest("AUDIT-REWRITE","Other name","0100000001","Fixture"),actor));
        check("FIX-08","ACCOUNTANT","issued invoice number remains immutable","AUDIT-FIRST",db.queryForObject("SELECT invoice_number FROM vat_invoices WHERE booking_id=?",String.class,r.booking));
    }
    String token(String role){
        boolean tenantRole=role.equals("MANAGER")||role.equals("STAFF");
        return sessions.createSession(new SessionPrincipal(user,"isolated-audit",List.of(new RoleGrant(role,tenantRole?"TENANT":"PLATFORM",tenantRole?tenant:null)),Instant.now(),Instant.now().plusSeconds(3600)),Duration.ofHours(1));
    }
    int status(String token,String path)throws Exception{return mvc.perform(get(path).header("Authorization","Bearer "+token)).andReturn().getResponse().getStatus();}
    @Test void platformRoleMatrixMustProtectAggregationEndpoints()throws Exception{
        int checked=0;
        for(String role:List.of("ADMIN","ACCOUNTANT","MODERATOR","MANAGER","STAFF","USER")){
            String token=token(role);boolean finance=role.equals("ADMIN")||role.equals("ACCOUNTANT"),mod=role.equals("ADMIN")||role.equals("MODERATOR");
            assertEquals(finance?200:403,status(token,"/api/v1/analytics/platform?days=7"),role+" analytics");checked++;
            assertEquals(finance?200:403,status(token,"/api/v1/finance/revenue-report?tenantId="+tenant),role+" finance");checked++;
            assertEquals(mod?200:403,status(token,"/api/v1/moderation/overview"),role+" moderation");checked++;
        }
        check("RBAC-01","ALL","platform-role HTTP status checks",18,checked);
    }
    @Test void managerAndStaffMustStayInsideTheirTenant()throws Exception{
        UUID other=UUID.fromString("00000000-0000-0000-0000-000000000001");int checked=0;
        for(String role:List.of("MANAGER","STAFF")){
            String token=token(role);assertEquals(200,status(token,"/api/v1/analytics/lessor?tenantId="+tenant));checked++;
            assertEquals(403,status(token,"/api/v1/analytics/lessor?tenantId="+other));checked++;
            assertEquals(200,status(token,"/api/v1/checkins/dashboard?tenantId="+tenant));checked++;
            assertEquals(403,status(token,"/api/v1/checkins/dashboard?tenantId="+other));checked++;
        }
        check("RBAC-02","MANAGER/STAFF","tenant-isolation HTTP status checks",8,checked);
    }
}
