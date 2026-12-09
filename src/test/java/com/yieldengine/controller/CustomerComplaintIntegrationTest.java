package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.record.security.*;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.service.AccountantRevenueService;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** HTTP, authorization, append-only evidence and real financial journals on disposable PostgreSQL. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class CustomerComplaintIntegrationTest {
    @Autowired JdbcTemplate db;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired SessionStorePort sessions;
    @Autowired FinanceLedgerService ledger;
    @Autowired AccountantRevenueService revenue;
    @Autowired com.yieldengine.repository.PartnerSettlementRepository settlements;
    UUID user,tenant,reservation,booking,original;
    String customer,finance,stranger;

    @BeforeEach void seed() {
        user=UUID.randomUUID();tenant=UUID.randomUUID();reservation=UUID.randomUUID();booking=UUID.randomUUID();original=UUID.randomUUID();
        UUID group=UUID.randomUUID(),unit=UUID.randomUUID();
        Instant slot=Instant.now().minusSeconds(7200);
        db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture','Case','Customer','ACTIVE')",user,"case_"+user,user+"@example.test");
        db.update("INSERT INTO tenants(id,code,name) VALUES(?,?,'Complaint venue')",tenant,"CASE_"+tenant);
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id) VALUES(?,?,?,'Court',300000,300000,300000,1)",group,tenant,"CASE");
        db.update("INSERT INTO units(id,tenant_id,group_id,unit_number) VALUES(?,?,?,'C01')",unit,tenant,group);
        db.update("INSERT INTO bookings(id,tenant_id,user_id,total_amount,deposit_total,status) VALUES(?,?,?,300000,90000,'CONFIRMED')",booking,tenant,user);
        db.update("""
            INSERT INTO reservations(id,slot_start,slot_end,tenant_id,booking_id,group_id,unit_id,user_id,status,locked_price,deposit_amount,
              checked_in_at,pricing_audit,policy_snapshot) VALUES(?,?,?,?,?,?,?,?,'COMPLETED',300000,90000,now()-interval '2 hours','{}'::jsonb,'{"rentalCommissionPct":10}'::jsonb)
            """,reservation,Timestamp.from(slot),Timestamp.from(slot.plusSeconds(3600)),tenant,booking,group,unit,user);
        db.update("""
            INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at)
            VALUES(?,?,?,'PAYOS',?,'FULL_SETTLEMENT',300000,'SUCCESS',now()-interval '3 hours')
            """,original,tenant,booking,"PAY_"+original);
        ledger.postBalancedJournal("COLLECTION:"+reservation,tenant,reservation,original,"DEPOSIT_COLLECTED","Verified collection fixture",List.of(
                new JournalLeg("GATEWAY_CLEARING","REVENUE","DEBIT",300000),new JournalLeg("PLATFORM_ESCROW_LIABILITY","REVENUE","CREDIT",300000)));
        ledger.postBalancedJournal("COMPLETION:"+reservation,tenant,reservation,null,"RENTAL_COMPLETED","Completed rental fixture",List.of(
                new JournalLeg("PLATFORM_ESCROW_LIABILITY","REVENUE","DEBIT",300000),new JournalLeg("VENUE_PAYABLE","REVENUE","CREDIT",270000),
                new JournalLeg("PLATFORM_COMMISSION_REVENUE","COMMISSION","CREDIT",30000)));
        customer=token(user,"USER");finance=token(user,"ACCOUNTANT");stranger=token(UUID.randomUUID(),"USER");
    }
    String token(UUID actor,String role) {
        Instant now=Instant.now();return "Bearer "+sessions.createSession(new SessionPrincipal(actor,"fixture",List.of(new RoleGrant(role,"PLATFORM",null)),now,now.plusSeconds(3600)),Duration.ofHours(1));
    }
    Map<String,Object> request() {
        return new HashMap<>(Map.of("reservationId",reservation,"category","SERVICE_QUALITY","subject","Court unavailable as booked",
                "description","Fixture detailed report about the unavailable booked court.","requestedAmount",90000,
                "bankCode","VCB","recipientAccount","1234567890","recipientName","CASE CUSTOMER"));
    }
    MockHttpServletResponse postJson(String path,Object body,String token)throws Exception {
        return mvc.perform(post("/api/v1"+path).header("Authorization",token).contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse();
    }
    JsonNode create()throws Exception {
        var response=postJson("/complaints",request(),customer);assertEquals(201,response.getStatus(),response.getContentAsString());
        return json.readTree(response.getContentAsByteArray());
    }
    JsonNode detail(String id,String token)throws Exception {
        var response=mvc.perform(get("/api/v1/complaints/"+id).header("Authorization",token)).andReturn().getResponse();
        assertEquals(200,response.getStatus(),response.getContentAsString());return json.readTree(response.getContentAsByteArray());
    }
    MockHttpServletResponse decide(String id,String action,int version,Long amount)throws Exception {
        Map<String,Object> body=new HashMap<>(Map.of("action",action,"version",version,"note","Reviewed booking, customer evidence and verified payment."));
        if(amount!=null)body.put("approvedAmount",amount);
        return postJson("/finance/complaints/"+id+"/decisions",body,finance);
    }

    @Test void customerToReviewToPartialBankRefundIsVisibleAndBalanced()throws Exception {
        String id=create().path("complaint").path("id").asText();
        assertEquals(1,db.queryForObject("SELECT count(*) FROM rental_settlement_disputes WHERE reservation_id=? AND resolved_at IS NULL",Integer.class,reservation));
        assertEquals(200,decide(id,"START_REVIEW",0,null).getStatus());
        var approved=decide(id,"APPROVE_REFUND",1,90000L);assertEquals(200,approved.getStatus(),approved.getContentAsString());
        var node=json.readTree(approved.getContentAsByteArray()).path("complaint");String obligation=node.path("refundObligationId").asText();
        assertEquals("REFUND_APPROVED",node.path("status").asText());
        assertEquals(0,node.path("refundedAmount").asLong());assertEquals(90000,node.path("approvedAmount").asLong());
        var allocated=revenue.buildRevenueReport(tenant,null,null);
        assertEquals(21000,allocated.realizedPlatformRevenue());
        assertEquals(189000,allocated.totalPartnerGrossPayable());
        assertEquals(21000,ledger.reconcile(tenant,null,null).totalPlatformCommission());
        assertEquals(189000,settlements.balance(tenant).held());
        assertEquals(0,settlements.balance(tenant).debt());
        assertEquals(189000,db.queryForObject("SELECT held FROM partner_settlement_balances WHERE tenant_id=?",Long.class,tenant));
        assertEquals(409,decide(id,"APPROVE_REFUND",1,90000L).getStatus());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM ledger_journals WHERE idempotency_key=?",Integer.class,"COMPLAINT_APPROVAL:"+id));
        for(long amount:List.of(30000L,60000L)) {
            var receipt=postJson("/finance/refunds/"+obligation+"/receipts",Map.of("amount",amount,"bankCode","VCB","transferReference","RF-"+amount,
                    "recipientAccount","1234567890","recipientName","CASE CUSTOMER","evidenceReference","bank/fixture/"+amount,
                    "evidenceSha256","a".repeat(64),"transferredAt",Instant.now().minusSeconds(2).toString(),"reconciliationNote","Fixture verified bank statement and recipient"),finance);
            assertEquals(200,receipt.getStatus(),receipt.getContentAsString());
            var progress=detail(id,customer).path("complaint");
            assertEquals(amount==30000?"REFUND_APPROVED":"REFUNDED",progress.path("status").asText());
        }
        var report=revenue.buildRevenueReport(tenant,null,null);
        assertEquals(90000,report.totalCustomerRefunded());
        assertEquals(210000,report.gatewayBreakdown().stream().mapToLong(r->r.netClearedVolume()).sum());
        assertTrue(ledger.reconcile(tenant,null,null).doubleEntryBalanced());
        assertEquals(0,db.queryForObject("SELECT count(*) FROM rental_settlement_disputes WHERE reservation_id=? AND resolved_at IS NULL",Integer.class,reservation));
    }

    @Test void attachmentsAndMessagesArePrivateAndImmutable()throws Exception {
        String id=create().path("complaint").path("id").asText();
        var file=new MockMultipartFile("file","statement.pdf","application/pdf","%PDF-1.4\nFixture private evidence".getBytes());
        var upload=mvc.perform(multipart("/api/v1/complaints/"+id+"/evidence").file(file).header("Authorization",customer)).andReturn().getResponse();
        assertEquals(200,upload.getStatus(),upload.getContentAsString());
        String evidence=json.readTree(upload.getContentAsByteArray()).path("evidence").get(0).path("id").asText();
        for(String actor:List.of(customer,finance))assertEquals(200,mvc.perform(get("/api/v1/complaints/"+id+"/evidence/"+evidence).header("Authorization",actor)).andReturn().getResponse().getStatus());
        assertEquals(404,mvc.perform(get("/api/v1/complaints/"+id).header("Authorization",stranger)).andReturn().getResponse().getStatus());
        assertEquals(404,mvc.perform(get("/api/v1/complaints/"+id+"/evidence/"+evidence).header("Authorization",stranger)).andReturn().getResponse().getStatus());
        assertEquals(403,postJson("/finance/complaints/"+id+"/decisions",Map.of("action","REJECT","version",1,"note","Unauthorized customer decision"),customer).getStatus());
        assertEquals(200,decide(id,"REQUEST_INFORMATION",1,null).getStatus());
        assertEquals(200,postJson("/complaints/"+id+"/messages",Map.of("message","Here is the additional booking detail."),customer).getStatus());
        assertEquals("UNDER_REVIEW",detail(id,finance).path("complaint").path("status").asText());
        assertThrows(org.springframework.dao.DataAccessException.class,()->db.update("UPDATE customer_complaint_evidence SET filename='changed' WHERE complaint_id=?",UUID.fromString(id)));
    }

    @Test void invalidClaimsAndDecisionConflictsNeverCreateRefundMoney()throws Exception {
        var bad=request();bad.put("requestedAmount",300001);assertEquals(409,postJson("/complaints",bad,customer).getStatus());
        bad.put("requestedAmount",new java.math.BigDecimal("100.5"));assertEquals(400,postJson("/complaints",bad,customer).getStatus());
        String id=create().path("complaint").path("id").asText();
        assertEquals(409,postJson("/complaints",request(),customer).getStatus());
        assertEquals(409,decide(id,"APPROVE_REFUND",0,90001L).getStatus());
        assertEquals(400,decide(id,"TYPO",0,null).getStatus());
        var file=new MockMultipartFile("file","evil.pdf","application/pdf","<script>unsafe</script>".getBytes());
        assertEquals(400,mvc.perform(multipart("/api/v1/complaints/"+id+"/evidence").file(file).header("Authorization",customer)).andReturn().getResponse().getStatus());
        assertEquals(200,decide(id,"REJECT",0,null).getStatus());
        assertEquals("REJECTED",detail(id,customer).path("complaint").path("status").asText());
        assertEquals(0,db.queryForObject("SELECT count(*) FROM payments WHERE tenant_id=? AND payment_type='REFUND'",Integer.class,tenant));
    }

    @Test void legacyReleaseEndpointCannotBypassComplaintDecision()throws Exception {
        create();
        assertEquals(409,postJson("/finance/settlement-disputes/"+reservation+"/release",Map.of("reason","Attempt legacy release without audited decision"),finance).getStatus());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM rental_settlement_disputes WHERE reservation_id=? AND resolved_at IS NULL",Integer.class,reservation));
    }

    @Test void refundReportPeriodUsesConfirmationRatherThanJournalCreation() {
        UUID refund=UUID.randomUUID();
        db.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at) VALUES(?,?,?,'PAYOS',?,'REFUND',20000,'SUCCESS',now()-interval '2 days')",
                refund,tenant,booking,"HISTORICAL_"+refund);
        ledger.postBalancedJournal("HISTORICAL_REFUND:"+refund,tenant,reservation,refund,"CANCELLATION_REFUND","Historical confirmation with imported journal",List.of(
                new JournalLeg("CUSTOMER_REFUND_PAYABLE","REFUND","DEBIT",20000),new JournalLeg("GATEWAY_CLEARING","REFUND","CREDIT",20000)));
        var today=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).atStartOfDay(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        var report=revenue.buildRevenueReport(tenant,today,Instant.now().plusSeconds(1));
        assertEquals(0,report.totalCustomerRefunded());
        assertEquals(0,report.gatewayBreakdown().stream().mapToLong(r->r.refundedVolume()).sum());
    }

    @Test @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void concurrentReviewDecisionsApproveOnlyOnce()throws Exception {
        String id=create().path("complaint").path("id").asText();
        var pool=Executors.newFixedThreadPool(4);var gate=new CountDownLatch(1);
        try {
            var jobs=new ArrayList<Future<Integer>>();
            for(int i=0;i<4;i++)jobs.add(pool.submit(()->{gate.await();return decide(id,"APPROVE_REFUND",0,90000L).getStatus();}));
            gate.countDown();var outcomes=new ArrayList<Integer>();for(var job:jobs)outcomes.add(job.get(30,TimeUnit.SECONDS));
            assertEquals(1,Collections.frequency(outcomes,200));assertEquals(3,Collections.frequency(outcomes,409));
            assertEquals(1,db.queryForObject("SELECT count(*) FROM ledger_journals WHERE idempotency_key=?",Integer.class,"COMPLAINT_APPROVAL:"+id));
            assertEquals(90000,detail(id,customer).path("complaint").path("approvedAmount").asLong());
            assertTrue(ledger.reconcile(tenant,null,null).doubleEntryBalanced());
        } finally {pool.shutdownNow();}
    }

    @Test void approvedRecipientCannotBeReplacedAtBankReconciliation()throws Exception {
        String id=create().path("complaint").path("id").asText();
        var approved=decide(id,"APPROVE_REFUND",0,90000L);assertEquals(200,approved.getStatus());
        String obligation=json.readTree(approved.getContentAsByteArray()).path("complaint").path("refundObligationId").asText();
        var receipt=Map.of("amount",90000,"bankCode","VCB","transferReference","RF-MISMATCH",
                "recipientAccount","9999999999","recipientName","CASE CUSTOMER","evidenceReference","bank/fixture/mismatch",
                "evidenceSha256","a".repeat(64),"transferredAt",Instant.now().toString(),"reconciliationNote","Fixture mismatched recipient account");
        assertEquals(409,postJson("/finance/refunds/"+obligation+"/receipts",receipt,finance).getStatus());
        assertEquals(0,detail(id,customer).path("complaint").path("refundedAmount").asLong());
        assertEquals(0,db.queryForObject("SELECT count(*) FROM customer_refund_receipts WHERE tenant_id=?",Integer.class,tenant));
    }

    @Test void pendingPartnerPayoutMustBeResolvedBeforeNewRefundAllocation()throws Exception {
        db.update("INSERT INTO partner_payout_requests(id,request_code,tenant_id,requested_by,requested_amount,status) VALUES(?,?,?,?,100000,'PENDING')",
                UUID.randomUUID(),"REQ_"+UUID.randomUUID(),tenant,user);
        String id=create().path("complaint").path("id").asText();
        assertEquals(409,decide(id,"APPROVE_REFUND",0,90000L).getStatus());
        assertEquals("SUBMITTED",detail(id,customer).path("complaint").path("status").asText());
        assertEquals(0,db.queryForObject("SELECT count(*) FROM ledger_journals WHERE idempotency_key=?",Integer.class,"COMPLAINT_APPROVAL:"+id));
    }

    @Test void aComplaintHoldsLegacyPartnerCreditsWithoutASnapshot()throws Exception {
        db.update("UPDATE reservations SET policy_snapshot='{}'::jsonb WHERE id=?",reservation);
        assertEquals(270000,settlements.balance(tenant).available());
        String id=create().path("complaint").path("id").asText();
        assertEquals(0,settlements.balance(tenant).available());
        assertEquals(270000,settlements.balance(tenant).held());
        assertEquals(0,db.queryForObject("SELECT available FROM partner_settlement_balances WHERE tenant_id=?",Long.class,tenant));
        assertEquals(200,decide(id,"REJECT",0,null).getStatus());
        assertEquals(270000,settlements.balance(tenant).available());
    }

    @Test void fullNoShowComplaintRefundDoesNotResurrectForfeitedDeposit()throws Exception {
        db.update("UPDATE reservations SET status='NO_SHOW',deposit_amount=300000,forfeited_amount=300000,no_show_marked_at=now()-interval '1 hour' WHERE id=?",reservation);
        var body=request();body.put("requestedAmount",300000);
        var opened=postJson("/complaints",body,customer);assertEquals(201,opened.getStatus());
        String id=json.readTree(opened.getContentAsByteArray()).path("complaint").path("id").asText();
        var approved=decide(id,"APPROVE_REFUND",0,300000L);assertEquals(200,approved.getStatus(),approved.getContentAsString());
        var report=revenue.buildRevenueReport(tenant,null,null);
        assertEquals(0,report.realizedPlatformRevenue());assertEquals(0,report.totalPartnerGrossPayable());
        assertEquals(0,report.totalForfeitedDeposits());
        assertEquals(300000,report.pendingCustomerRefunds());
        assertEquals(0,report.totalCustomerRefunded());
    }

    @Test void anotherReservationRefundCannotCompleteThisComplaint() throws Exception {
        UUID sibling = UUID.randomUUID();
        UUID collection = UUID.randomUUID();
        UUID refund = UUID.randomUUID();
        db.update("UPDATE bookings SET total_amount=600000 WHERE id=?", booking);
        db.update("""
                INSERT INTO reservations(id,slot_start,slot_end,tenant_id,booking_id,group_id,unit_id,user_id,
                    status,locked_price,deposit_amount,checked_in_at,pricing_audit,policy_snapshot)
                SELECT ?,slot_start-interval '1 day',slot_end-interval '1 day',tenant_id,booking_id,group_id,unit_id,user_id,
                    'COMPLETED',locked_price,deposit_amount,checked_in_at-interval '1 day',pricing_audit,policy_snapshot
                FROM reservations WHERE id=?
                """, sibling, reservation);
        db.update("""
                INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at)
                VALUES(?,?,?,'PAYOS',?,'FULL_SETTLEMENT',300000,'SUCCESS',now()-interval '1 day')
                """, collection, tenant, booking, "SIBLING_COLLECTION_" + collection);
        ledger.postBalancedJournal("SIBLING_COLLECTION:" + sibling, tenant, sibling, collection,
                "DEPOSIT_COLLECTED", "Sibling verified collection", List.of(
                        new JournalLeg("GATEWAY_CLEARING", "REVENUE", "DEBIT", 300000),
                        new JournalLeg("PLATFORM_ESCROW_LIABILITY", "REVENUE", "CREDIT", 300000)));
        ledger.postBalancedJournal("SIBLING_COMPLETION:" + sibling, tenant, sibling, null,
                "RENTAL_COMPLETED", "Sibling completed rental", List.of(
                        new JournalLeg("PLATFORM_ESCROW_LIABILITY", "REVENUE", "DEBIT", 300000),
                        new JournalLeg("VENUE_PAYABLE", "REVENUE", "CREDIT", 270000),
                        new JournalLeg("PLATFORM_COMMISSION_REVENUE", "COMMISSION", "CREDIT", 30000)));
        ledger.postBalancedJournal("SIBLING_REFUND_DUE:" + sibling, tenant, sibling, null,
                "MANUAL_ADJUSTMENT", "Sibling refund entitlement", List.of(
                        new JournalLeg("VENUE_PAYABLE", "ADJUSTMENT", "DEBIT", 81000),
                        new JournalLeg("PLATFORM_COMMISSION_REVENUE", "ADJUSTMENT", "DEBIT", 9000),
                        new JournalLeg("CUSTOMER_REFUND_PAYABLE", "REFUND", "CREDIT", 90000)));
        db.update("""
                INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at)
                VALUES(?,?,?,'PAYOS',?,'REFUND',90000,'SUCCESS',now())
                """, refund, tenant, booking, "SIBLING_REFUND_" + refund);
        ledger.postBalancedJournal("SIBLING_REFUND_PAID:" + sibling, tenant, sibling, refund,
                "CANCELLATION_REFUND", "Sibling confirmed refund", List.of(
                        new JournalLeg("CUSTOMER_REFUND_PAYABLE", "REFUND", "DEBIT", 90000),
                        new JournalLeg("GATEWAY_CLEARING", "REFUND", "CREDIT", 90000)));

        String id = create().path("complaint").path("id").asText();
        assertEquals(0, detail(id, customer).path("complaint").path("refundedAmount").asLong());
        var decision = decide(id, "APPROVE_REFUND", 0, 90000L);
        assertEquals(200, decision.getStatus(), decision.getContentAsString());
        var complaint = json.readTree(decision.getContentAsByteArray()).path("complaint");
        assertEquals("REFUND_APPROVED", complaint.path("status").asText());
        assertEquals(0, complaint.path("refundedAmount").asLong());
        assertEquals("PENDING", db.queryForObject("SELECT status FROM payments WHERE id=?", String.class,
                UUID.fromString(complaint.path("refundObligationId").asText())));
        assertTrue(ledger.reconcile(tenant, null, null).doubleEntryBalanced());
    }

    @Test
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    void concurrentEvidenceUploadsRespectLimitAndFinalDecision() throws Exception {
        String id = create().path("complaint").path("id").asText();
        var pool = Executors.newFixedThreadPool(6);
        var gate = new CountDownLatch(1);
        try {
            var jobs = new ArrayList<Future<Integer>>();
            for (int i = 0; i < 6; i++) {
                jobs.add(pool.submit(() -> {
                    gate.await();
                    var file = new MockMultipartFile("file", "evidence.pdf", "application/pdf",
                            "%PDF-1.4\nConcurrent evidence fixture".getBytes());
                    return mvc.perform(multipart("/api/v1/complaints/" + id + "/evidence")
                            .file(file).header("Authorization", customer)).andReturn().getResponse().getStatus();
                }));
            }
            gate.countDown();
            var outcomes = new ArrayList<Integer>();
            for (var job : jobs) outcomes.add(job.get(30, TimeUnit.SECONDS));
            assertEquals(5, Collections.frequency(outcomes, 200));
            assertEquals(1, Collections.frequency(outcomes, 409));
            assertEquals(5, detail(id, finance).path("evidence").size());
            assertEquals(200, decide(id, "REJECT", 5, null).getStatus());
            assertEquals(409, postJson("/complaints/" + id + "/messages",
                    Map.of("message", "Attempt to change a decided case"), customer).getStatus());
            var late = new MockMultipartFile("file", "late.pdf", "application/pdf", "%PDF-1.4\nLate".getBytes());
            assertEquals(409, mvc.perform(multipart("/api/v1/complaints/" + id + "/evidence")
                    .file(late).header("Authorization", customer)).andReturn().getResponse().getStatus());
            assertEquals(5, detail(id, customer).path("evidence").size());
        } finally {
            pool.shutdownNow();
        }
    }
}
