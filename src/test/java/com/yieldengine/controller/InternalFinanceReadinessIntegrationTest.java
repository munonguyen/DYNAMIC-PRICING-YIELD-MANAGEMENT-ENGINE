package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.record.security.*;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.service.VenueCourtStatusService;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.MockMvc;
import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Money-operation retries and operational reporting must agree with durable records. */
@SpringBootTest @AutoConfigureMockMvc @Transactional
class InternalFinanceReadinessIntegrationTest {
    @Autowired JdbcTemplate db; @Autowired MockMvc mvc; @Autowired ObjectMapper json;
    @Autowired FinanceLedgerService ledger; @Autowired SearchAndAnalyticsRepositoryCustom orders;
    @Autowired com.yieldengine.service.AccountantRevenueService accountant;
    @Autowired VenueCourtStatusService courts;
    @MockBean SessionStorePort sessions;
    UUID tenant,user,group,unit; String auth;
    @BeforeEach void seed(){
        tenant=UUID.randomUUID();user=UUID.randomUUID();group=UUID.randomUUID();unit=UUID.randomUUID();auth="readiness-"+user;
        db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture','Internal','Auditor','ACTIVE')",user,"ir_"+user,user+"@example.test");
        db.update("INSERT INTO tenants(id,code,name,bank_verified,bank_code,bank_account_number,bank_account_holder) VALUES(?,?,'Readiness fixture',true,'VCB','10000001','FIXTURE')",tenant,"IR_"+tenant);
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id,slot_minutes,publish_status) VALUES(?,?,'IR','Readiness court',300000,300000,300000,1,60,'PUBLISHED')",group,tenant);
        db.update("INSERT INTO units(id,tenant_id,group_id,unit_number) VALUES(?,?,?,'IR01')",unit,tenant,group);
        when(sessions.findSession(anyString())).thenAnswer(call->Optional.of(new SessionPrincipal(user,"fixture",List.of(new RoleGrant("ACCOUNTANT","PLATFORM",null),new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600))));
        ledger.postBalancedJournal("IR_FUND:"+tenant,tenant,null,null,"MANUAL_ADJUSTMENT","Isolated available funds",List.of(new JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",10000),new JournalLeg("VENUE_PAYABLE","ADJUSTMENT","CREDIT",10000)));
    }
    JsonNode payout(long amount,String ref,int status) throws Exception {
        return payout(amount, ref, status, null, "External transfer fixture");
    }
    JsonNode payout(long amount,String ref,int status,UUID requestId,String note) throws Exception {
        Map<String,Object> body=new HashMap<>(Map.of("tenantId",tenant,"amount",amount,"bankTransferRef",ref,"settlementPeriodLabel","Fixture period","note",note));
        if(requestId!=null) body.put("requestId",requestId);
        var response=mvc.perform(post("/api/v1/finance/settlements/payout").header("Authorization","Bearer "+auth).contentType("application/json")
                .content(json.writeValueAsBytes(body)))
                .andExpect(status().is(status)).andReturn().getResponse();
        return json.readTree(response.getContentAsByteArray());
    }
    @Test void retryAfterFullPayoutReturnsOriginalDurableReceipt() throws Exception {
        var first=payout(10000,"IR-FULL",201);var retry=payout(10000,"IR-FULL",201);
        assertEquals(first,retry);assertEquals(1,db.queryForObject("SELECT count(*) FROM partner_settlements WHERE tenant_id=?",Integer.class,tenant));
    }
    @Test void retryCannotChangeAmountForSameBankReference() throws Exception {
        payout(4000,"IR-AMOUNT",201);payout(5000,"IR-AMOUNT",409);
        assertEquals(4000L,db.queryForObject("SELECT sum(disbursed_amount) FROM partner_settlements WHERE tenant_id=?",Long.class,tenant));
    }
    @Test void partialPayoutRetryDoesNotInventNewTimeOrRemainingBalance() throws Exception {
        var first=payout(4000,"IR-PARTIAL",201);var retry=payout(4000,"IR-PARTIAL",201);
        assertEquals(6000L,first.path("remainingPayableAfter").asLong());assertEquals(first,retry);
    }
    @Test void completedPayoutRequestCanReplayWithoutReservingOrSettlingTwice() throws Exception {
        var request=UUID.randomUUID();
        db.update("INSERT INTO partner_payout_requests(id,request_code,tenant_id,requested_by,requested_amount,status) VALUES(?,?,?,?,10000,'PENDING')",request,"IR-"+request,tenant,user);
        var first=payout(10000,"IR-REQUEST",201,request,"External transfer fixture");
        assertEquals("SETTLED",db.queryForObject("SELECT status FROM partner_payout_requests WHERE id=?",String.class,request));
        assertEquals(first,payout(10000," ir-request ",201,request,"External transfer fixture"));
        payout(10000,"IR-REQUEST",409,null,"External transfer fixture");
        assertEquals(1,db.queryForObject("SELECT count(*) FROM partner_settlements WHERE tenant_id=?",Integer.class,tenant));
    }
    @Test void replayRemainsReadableAfterBankVerificationIsRevokedButNewPayoutIsBlocked() throws Exception {
        var first=payout(4000,"IR-OLD-BANK",201);
        db.update("UPDATE tenants SET bank_verified=false WHERE id=?",tenant);
        assertEquals(first,payout(4000,"IR-OLD-BANK",201));
        payout(1000,"IR-NEW-BANK",409);
    }
    @Test void sameReferenceCannotAttachDifferentNote() throws Exception {
        payout(4000,"IR-NOTE",201);
        payout(4000,"IR-NOTE",409,null,"Different external transfer");
    }
    @Test void tenantFilteredAdminGroupsMustReturnOnlyThatTenant() throws Exception {
        var response=mvc.perform(get("/api/v1/admin/resource-groups").param("tenantId",tenant.toString()).header("Authorization","Bearer "+auth)).andExpect(status().isOk()).andReturn().getResponse();
        var groups=json.readTree(response.getContentAsByteArray());assertEquals(1,groups.size());assertEquals(tenant.toString(),groups.get(0).path("tenantId").asText());
    }
    UUID rental(Instant start){
        var booking=UUID.randomUUID();var id=UUID.randomUUID();
        db.update("INSERT INTO bookings(id,tenant_id,user_id,total_amount,deposit_total,status) VALUES(?,?,?,300000,0,'CONFIRMED')",booking,tenant,user);
        db.update("INSERT INTO time_slots(group_id,slot_start,slot_end,tenant_id,total_capacity,status) VALUES(?,?,?,?,1,'OPEN')",group,Timestamp.from(start),Timestamp.from(start.plusSeconds(3600)),tenant);
        db.update("INSERT INTO reservations(id,slot_start,slot_end,duration_slots,tenant_id,booking_id,group_id,unit_id,user_id,status,locked_price,deposit_amount,pricing_audit,policy_snapshot,hold_expires_at) VALUES(?,?,?,2,?,?,?,?,?,'CONFIRMED',300000,0,'{}'::jsonb,'{}'::jsonb,now()+interval '1 hour')",id,Timestamp.from(start),Timestamp.from(start.plusSeconds(7200)),tenant,booking,group,unit,user);
        return id;
    }
    @Test void secondHourOfRentalStillOccupiesCourt() {
        var start=Instant.now().minusSeconds(5400).truncatedTo(ChronoUnit.MINUTES);var reservation=rental(start);
        var snapshot=courts.load(tenant);var court=snapshot.courts().stream().filter(c->c.id().equals(unit)).findFirst().orElseThrow();
        assertEquals(VenueCourtStatusService.CourtStatus.AWAITING_CHECK_IN,court.status());assertEquals(reservation,court.reservationId());
        assertEquals(start.plusSeconds(7200),snapshot.bookings().stream().filter(b->b.reservationId().equals(reservation)).findFirst().orElseThrow().slotEnd());
    }
    @Test void previousDayMultiSlotRentalRemainsInTodayOperationalOrders() {
        var day=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();var reservation=rental(day.minusSeconds(5400));
        var rows=orders.findDayVenueOrders(tenant,day,day.plusSeconds(86400),day.plusSeconds(900));
        assertEquals(1,rows.size());assertEquals(reservation,rows.get(0).reservationId());
    }
    @Test void legacyRentalWithoutEndUsesEntireDurationAndNoDuplicateRows() {
        var day=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        var start=day.minusSeconds(5400);var reservation=rental(start);
        db.update("UPDATE reservations SET slot_end=NULL WHERE id=?",reservation);
        var rows=orders.findDayVenueOrders(tenant,day,day.plusSeconds(86400),day.plusSeconds(900));
        assertEquals(1,rows.size());assertEquals(start.plusSeconds(7200),rows.get(0).slotEnd());
    }
    UUID paid(UUID booking,String type,long amount,Instant at) {
        var payment=UUID.randomUUID();
        db.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at) VALUES(?,?,?,'PAYOS',?,?,?,'SUCCESS',?)",payment,tenant,booking,"IR-PAY-"+payment,type,amount,Timestamp.from(at));
        return payment;
    }
    UUID bookingOf(UUID reservation) { return db.queryForObject("SELECT booking_id FROM reservations WHERE id=?",UUID.class,reservation); }
    void refund(UUID reservation,UUID payment) {
        ledger.postBalancedJournal("IR_REFUND:"+payment,tenant,reservation,payment,"CANCELLATION_REFUND","Verified fixture refund",List.of(
            new JournalLeg("CUSTOMER_REFUND_PAYABLE","REFUND","DEBIT",90000),new JournalLeg("GATEWAY_CLEARING","REFUND","CREDIT",90000)));
    }
    @Test void cashflowUsesPaymentConfirmationDayAndIncludesDaysWithoutOrderEvents() {
        var day=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        var reservation=rental(day.plusSeconds(86400));var booking=bookingOf(reservation);
        db.update("UPDATE reservations SET status='CANCELLED',cancelled_at=?,refund_amount=90000 WHERE id=?",Timestamp.from(day.minusSeconds(7200)),reservation);
        paid(booking,"DEPOSIT",90000,day.minusSeconds(3600));refund(reservation,paid(booking,"REFUND",90000,day.plusSeconds(1)));
        var today=accountant.buildRevenueReport(tenant,day,day.plusSeconds(86400).minusNanos(1));
        assertEquals(90000,today.totalCustomerRefunded());assertEquals(0,today.orderRows().size());
        assertEquals(90000,today.dailySeries().stream().mapToLong(r->r.refundAmount()).sum());
        var yesterday=accountant.buildRevenueReport(tenant,day.minusSeconds(86400),day.minusNanos(1));
        assertEquals(0,yesterday.totalCustomerRefunded());assertEquals(0,yesterday.dailySeries().stream().mapToLong(r->r.refundAmount()).sum());
        assertEquals(90000,yesterday.onlineEscrowCollected());assertEquals(90000,yesterday.dailySeries().stream().mapToLong(r->r.onlineCollected()).sum());
    }
    @Test void refundAttributionAndStaffCollectionsDoNotLeakAcrossSiblingRentals() {
        var start=Instant.now().plusSeconds(86400);var first=rental(start);var sibling=rental(start.plusSeconds(7200));var booking=bookingOf(first);
        db.update("UPDATE reservations SET booking_id=? WHERE id=?",booking,sibling);
        db.update("UPDATE bookings SET total_amount=600000,deposit_total=180000 WHERE id=?",booking);
        db.update("UPDATE reservations SET status='CANCELLED',cancelled_at=now(),refund_amount=90000 WHERE id=?",first);
        paid(booking,"DEPOSIT",180000,Instant.now());refund(first,paid(booking,"REFUND",90000,Instant.now()));
        var report=accountant.buildRevenueReport(tenant,null,null);
        var cancelled=report.orderRows().stream().filter(r->r.reservationId().equals(first)).findFirst().orElseThrow();
        var confirmed=report.orderRows().stream().filter(r->r.reservationId().equals(sibling)).findFirst().orElseThrow();
        assertEquals(90000,cancelled.refundAmount());assertEquals("REFUNDED_ZERO",cancelled.revenueRecognitionState());assertEquals(0,confirmed.refundAmount());
        var rows=orders.findRecentVenueOrders(tenant,20,0);
        assertEquals(180000,rows.stream().mapToLong(r->r.paidAmount()).sum());
    }

    @Test void staffAllocationPreservesEveryDongAcrossSiblingRentals() {
        var start=Instant.now().plusSeconds(86400);var first=rental(start);var second=rental(start.plusSeconds(7200));
        var third=rental(start.plusSeconds(14400));var booking=bookingOf(first);
        db.update("UPDATE reservations SET booking_id=?,locked_price=1 WHERE id IN (?,?,?)",booking,first,second,third);
        paid(booking,"DEPOSIT",1,Instant.now());
        var rows=orders.findRecentVenueOrders(tenant,20,0);
        assertEquals(3,rows.size());assertEquals(1,rows.stream().mapToLong(r->r.paidAmount()).sum());
        assertTrue(rows.stream().allMatch(r->r.paidAmount()>=0 && r.paidAmount()<=1));
    }

    @Test void periodCashflowExcludesUnverifiedReceiptsAndOtherTenants() {
        var day=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        var reservation=rental(day.plusSeconds(86400));var booking=bookingOf(reservation);
        paid(booking,"DEPOSIT",90000,day.plusSeconds(1));
        var unverified=paid(booking,"FULL_SETTLEMENT",300000,day.plusSeconds(2));
        db.update("UPDATE payments SET gateway_verified_at=NULL WHERE id=?",unverified);
        paid(booking,"BALANCE",10000,day.minusSeconds(1));
        var other=UUID.randomUUID();
        db.update("INSERT INTO tenants(id,code,name) VALUES(?,?,'Other fixture')",other,"IR_"+other);
        var foreignPayment=paid(booking,"DEPOSIT",300000,day.plusSeconds(3));
        db.update("UPDATE payments SET tenant_id=? WHERE id=?",other,foreignPayment);
        var report=accountant.buildRevenueReport(tenant,day,day.plusSeconds(86400).minusNanos(1));
        assertEquals(90000,report.onlineEscrowCollected());
        assertEquals(90000,report.dailySeries().stream().mapToLong(r->r.onlineCollected()).sum());
        var lifetime=accountant.buildRevenueReport(tenant,null,null);
        assertEquals(100000,lifetime.orderRows().stream().mapToLong(r->r.onlinePaid()).sum());
    }
}
