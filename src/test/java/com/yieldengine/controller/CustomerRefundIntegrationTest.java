package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.record.security.*;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.AccountantRevenueService;
import com.yieldengine.service.FinanceLedgerService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.MockMvc;

import java.sql.Timestamp;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class CustomerRefundIntegrationTest {
    @Autowired JdbcTemplate db;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired SessionStorePort sessions;
    @Autowired FinanceLedgerService ledger;
    @Autowired AccountantRevenueService accountant;
    @Autowired com.yieldengine.service.ModerationService moderation;
    UUID tenant, user, reservation, booking, obligation;
    String financeToken;
    Instant transferredAt;

    @BeforeEach void seed() {
        tenant=UUID.randomUUID();user=UUID.randomUUID();reservation=UUID.randomUUID();booking=UUID.randomUUID();obligation=UUID.randomUUID();
        var group=UUID.randomUUID();var unit=UUID.randomUUID();var original=UUID.randomUUID();
        var slot=Instant.now().plusSeconds(86400).truncatedTo(ChronoUnit.SECONDS);
        transferredAt=Instant.now().minusSeconds(30).truncatedTo(ChronoUnit.MICROS);
        db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture','Refund','Auditor','ACTIVE')",user,"rf_"+user,user+"@example.test");
        db.update("INSERT INTO tenants(id,code,name) VALUES(?,?,'Refund fixture')",tenant,"RF_"+tenant);
        db.update("INSERT INTO resource_groups(id,tenant_id,code,name,base_price,min_price,max_price,sport_type_id) VALUES(?,?,?,'Refund fixture',300000,300000,300000,1)",group,tenant,"RF");
        db.update("INSERT INTO units(id,tenant_id,group_id,unit_number) VALUES(?,?,?,'RF01')",unit,tenant,group);
        db.update("INSERT INTO bookings(id,tenant_id,user_id,total_amount,deposit_total,status) VALUES(?,?,?,300000,90000,'CANCELLED')",booking,tenant,user);
        db.update("""
                INSERT INTO reservations(id,slot_start,slot_end,tenant_id,booking_id,group_id,unit_id,user_id,status,
                    locked_price,deposit_amount,refund_amount,cancelled_at,pricing_audit,policy_snapshot)
                VALUES(?,?,?,?,?,?,?,?,'CANCELLED',300000,90000,90000,now()-interval '2 minutes','{}'::jsonb,'{}'::jsonb)
                """,reservation,Timestamp.from(slot),Timestamp.from(slot.plusSeconds(3600)),tenant,booking,group,unit,user);
        db.update("""
                INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at)
                VALUES(?,?,?,'PAYOS',?,'DEPOSIT',90000,'SUCCESS',now()-interval '10 minutes')
                """,original,tenant,booking,"ORIG_"+original);
        db.update("""
                INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,related_payment_id)
                VALUES(?,?,?,'PLATFORM_REFUND',?,'REFUND',90000,'PENDING',?)
                """,obligation,tenant,booking,"REFUND_"+reservation,original);
        ledger.postBalancedJournal("RF_COLLECT:"+reservation,tenant,reservation,original,"DEPOSIT_COLLECTED","Fixture collection",List.of(
                new JournalLeg("GATEWAY_CLEARING","REVENUE","DEBIT",90000),new JournalLeg("PLATFORM_ESCROW_LIABILITY","REVENUE","CREDIT",90000)));
        ledger.postBalancedJournal("RF_OBLIGATION:"+reservation,tenant,reservation,obligation,"CANCELLATION_REFUND","Fixture refund obligation",List.of(
                new JournalLeg("PLATFORM_ESCROW_LIABILITY","REFUND","DEBIT",90000),new JournalLeg("CUSTOMER_REFUND_PAYABLE","REFUND","CREDIT",90000)));
        financeToken=token("ACCOUNTANT");
    }

    String token(String role) {
        Instant now=Instant.now();return "Bearer "+sessions.createSession(new SessionPrincipal(user,"refund-fixture",
                List.of(new RoleGrant(role,role.equals("STAFF")||role.equals("MANAGER")?"TENANT":"PLATFORM",
                        role.equals("STAFF")||role.equals("MANAGER")?tenant:null)),now,now.plusSeconds(3600)),Duration.ofHours(1));
    }
    Map<String,Object> request(long amount,String ref) {
        return new HashMap<>(Map.of("amount",amount,"bankCode","VCB","transferReference",ref,
                "recipientAccount","1234567890","recipientName","REFUND FIXTURE",
                "evidenceReference","statement/fixture-line-1","evidenceSha256","a".repeat(64),
                "transferredAt",transferredAt.toString(),"reconciliationNote","Statement, amount and recipient reconciled by finance fixture"));
    }
    org.springframework.mock.web.MockHttpServletResponse record(Map<String,Object> body,String token)throws Exception {
        return mvc.perform(post("/api/v1/finance/refunds/"+obligation+"/receipts").header("Authorization",token)
                .contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse();
    }
    long count(String table) { return db.queryForObject("SELECT count(*) FROM "+table+" WHERE tenant_id=?",Long.class,tenant); }

    @Test void fullRefundAndRetryProduceOneReceiptAndOneBalancedPayment()throws Exception {
        var body=request(90000,"RF-FULL");var first=record(body,financeToken);assertEquals(200,first.getStatus(),first.getContentAsString());
        JsonNode receipt=json.readTree(first.getContentAsByteArray());assertEquals("ACCOUNTANT_BANK_RECONCILIATION",receipt.path("confirmationSource").asText());
        var retry=record(body,financeToken);assertEquals(200,retry.getStatus());assertEquals(receipt.path("id"),json.readTree(retry.getContentAsByteArray()).path("id"));
        assertEquals(1,count("customer_refund_receipts"));
        assertEquals("REFUNDED",db.queryForObject("SELECT status FROM payments WHERE id=?",String.class,obligation));
        assertNull(db.queryForObject("SELECT gateway_verified_at FROM payments WHERE id=?",Timestamp.class,UUID.fromString(receipt.path("paymentId").asText())));
        var report=accountant.buildRevenueReport(tenant,null,null);
        assertEquals(90000,report.totalCustomerRefunded());assertEquals(0,report.pendingCustomerRefunds());
        assertEquals(90000,report.gatewayBreakdown().stream().mapToLong(r->r.refundedVolume()).sum());
        assertTrue(ledger.reconcile(tenant,null,null).doubleEntryBalanced());
    }

    @Test void partialRefundsCannotOverpayAndCompleteOnlyTheRecordedAmount()throws Exception {
        assertEquals(200,record(request(30000,"RF-PART-1"),financeToken).getStatus());
        var report=accountant.buildRevenueReport(tenant,null,null);assertEquals(30000,report.totalCustomerRefunded());assertEquals(60000,report.pendingCustomerRefunds());
        assertEquals("REFUND_PENDING",customerStatus());
        assertEquals(409,record(request(60001,"RF-OVER"),financeToken).getStatus());assertEquals(1,count("customer_refund_receipts"));
        assertEquals("PENDING",db.queryForObject("SELECT status FROM payments WHERE id=?",String.class,obligation));
        assertEquals(200,record(request(60000,"RF-PART-2"),financeToken).getStatus());
        assertEquals("REFUNDED",db.queryForObject("SELECT status FROM payments WHERE id=?",String.class,obligation));
        assertEquals(409,record(request(1,"RF-EXTRA"),financeToken).getStatus());
        assertEquals(90000,accountant.buildRevenueReport(tenant,null,null).totalCustomerRefunded());
        assertEquals("REFUNDED",customerStatus());
    }

    String customerStatus()throws Exception {
        var response=mvc.perform(get("/api/v1/bookings/"+reservation+"/payment-status").header("Authorization",token("USER"))).andReturn().getResponse();
        assertEquals(200,response.getStatus());return json.readTree(response.getContentAsByteArray()).path("paymentStatus").asText();
    }

    @Test void priorGatewayRefundAndNoShowUseTheSameOutstandingBalance()throws Exception {
        db.update("UPDATE reservations SET status='NO_SHOW',no_show_marked_at=cancelled_at WHERE id=?",reservation);
        UUID refund=UUID.randomUUID();
        db.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,payment_type,amount,status,gateway_verified_at) VALUES(?,?,?,'PAYOS',?,'REFUND',30000,'SUCCESS',now())",refund,tenant,booking,"OLD_REFUND_"+refund);
        ledger.postBalancedJournal("OLD_REFUND:"+refund,tenant,reservation,refund,"CANCELLATION_REFUND","Historical verified refund",List.of(
                new JournalLeg("CUSTOMER_REFUND_PAYABLE","REFUND","DEBIT",30000),new JournalLeg("GATEWAY_CLEARING","REFUND","CREDIT",30000)));
        var list=mvc.perform(get("/api/v1/finance/refunds").param("tenantId",tenant.toString()).header("Authorization",financeToken)).andReturn().getResponse();
        assertEquals(60000,json.readTree(list.getContentAsByteArray()).get(0).path("remainingAmount").asLong());
        assertEquals("REFUND_PENDING",customerStatus());
        assertEquals(200,record(request(60000,"RF-MIXED"),financeToken).getStatus());
        assertEquals("REFUNDED",db.queryForObject("SELECT status FROM payments WHERE id=?",String.class,obligation));
        assertEquals("REFUNDED",customerStatus());assertEquals(90000,accountant.buildRevenueReport(tenant,null,null).totalCustomerRefunded());
    }

    @Test void changedRetryAndMissingProofNeverChangeMoney()throws Exception {
        var body=request(30000,"RF-IMMUTABLE");assertEquals(200,record(body,financeToken).getStatus());
        body.put("amount",30001);assertEquals(409,record(body,financeToken).getStatus());
        body=request(30000,"RF-NO-PROOF");body.remove("evidenceReference");assertEquals(400,record(body,financeToken).getStatus());
        body=request(30000,"RF-FRACTION");body.put("amount",new java.math.BigDecimal("30000.5"));assertEquals(400,record(body,financeToken).getStatus());
        body=request(30000,"RF-INVALID-TIME");body.put("transferredAt",Instant.now().minusSeconds(3600).toString());assertEquals(400,record(body,financeToken).getStatus());
        assertEquals(1,count("customer_refund_receipts"));
    }

    @Test void everyFinanceEntryPointRequiresPlatformFinanceRole()throws Exception {
        for(String role:List.of("USER","STAFF","MANAGER","MODERATOR")) {
            String bearer=token(role);
            assertEquals(403,mvc.perform(get("/api/v1/finance/refunds").header("Authorization",bearer)).andReturn().getResponse().getStatus());
            assertEquals(403,mvc.perform(get("/api/v1/finance/refunds/"+obligation+"/receipts").header("Authorization",bearer)).andReturn().getResponse().getStatus());
            assertEquals(403,record(request(90000,"RF-ROLE"),bearer).getStatus());
        }
        assertEquals(0,count("customer_refund_receipts"));
    }

    @Test void recordedReceiptIsAppendOnly()throws Exception {
        assertEquals(200,record(request(90000,"RF-APPEND-ONLY"),financeToken).getStatus());
        assertThrows(org.springframework.dao.DataAccessException.class,
                ()->db.update("UPDATE customer_refund_receipts SET amount=1 WHERE obligation_id=?",obligation));
    }

    @Test
    @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void concurrentDecisionsOnDifferentPostsOfOneAuthorKeepExactCount()throws Exception {
        UUID first=UUID.randomUUID(),second=UUID.randomUUID();
        for(UUID post:List.of(first,second))db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Concurrent audit','EXPERIENCE_SHARE','PICKLEBALL','Audit','PENDING_MODERATION')",post,user);
        var pool=Executors.newFixedThreadPool(6);var gate=new CountDownLatch(1);var jobs=new ArrayList<Future<?>>();
        try {
            for(int i=0;i<6;i++) {
                UUID post=i%2==0?first:second;
                jobs.add(pool.submit(()->{gate.await();moderation.decidePost(user,post,new com.yieldengine.record.community.ModerationDecisionRequest("APPROVE",null));return null;}));
            }
            gate.countDown();for(var job:jobs)job.get(30,TimeUnit.SECONDS);
            assertEquals(2,db.queryForObject("SELECT approved_post_count FROM user_community_profiles WHERE user_id=?",Integer.class,user));
        } finally {pool.shutdownNow();}
    }

    @Test
    @Transactional(propagation=Propagation.NOT_SUPPORTED)
    void concurrentRetriesAndDistinctTransfersCannotDoubleRefund()throws Exception {
        var body=request(60000,"RF-CONCURRENT");var pool=Executors.newFixedThreadPool(4);
        try {
            var gate=new CountDownLatch(1);var jobs=new ArrayList<Future<Integer>>();
            for(int i=0;i<4;i++) jobs.add(pool.submit(()->{gate.await();return record(body,financeToken).getStatus();}));
            gate.countDown();for(var job:jobs)assertEquals(200,job.get(30,TimeUnit.SECONDS));
            assertEquals(1,count("customer_refund_receipts"));
            assertEquals(409,record(request(60000,"RF-CONCURRENT-OTHER"),financeToken).getStatus());
            assertEquals(60000,accountant.buildRevenueReport(tenant,null,null).totalCustomerRefunded());
            assertTrue(ledger.reconcile(tenant,null,null).doubleEntryBalanced());
        } finally { pool.shutdownNow(); }
    }
}
