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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Deliberate audit expectations: failures identify discrepancies, not a repaired implementation.
 * Runner stages this file temporarily; never runs against a public database or bank. */
@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-role-audit-no-env.properties",
    "elasticsearch.enabled=false", "vietqr.enabled=false", "spring.mail.host=127.0.0.1", "spring.mail.port=1"})
@AutoConfigureMockMvc
@Transactional
class RoleHttpBusinessAuditTest {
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
        Path p=Path.of("target/role-http-business-audit.json");
        new ObjectMapper().findAndRegisterModules().writerWithDefaultPrettyPrinter().writeValue(p.toFile(),Map.of("executedAt",Instant.now().toString(),"surface","Isolated PostgreSQL with real repositories/services and MockMvc; expected failures expose current implementation discrepancies","checks",evidence));
    }

    @Test void gatewayFullSettlementMustMatchAuthoritativeCollectedTotal(){
        var r=rental("CONFIRMED",90000);payment(r,"FULL_SETTLEMENT",300000,true,"PAYOS",Instant.now());
        var result=report();assertEquals(300000,result.onlineEscrowCollected());
        check("NEW-ACC-01","ACCOUNTANT","gateway FULL_SETTLEMENT collection vs verified total",300000L,result.gatewayBreakdown().stream().mapToLong(x->x.collectedVolume()).sum());
    }
    @Test void gatewayMustNotCountUnverifiedCollection(){
        var r=rental("CONFIRMED",90000);payment(r,"DEPOSIT",90000,false,"PAYOS",Instant.now());
        var result=report();assertEquals(0,result.onlineEscrowCollected());
        check("NEW-ACC-02","ACCOUNTANT","gateway collected without gateway proof",0L,result.gatewayBreakdown().stream().mapToLong(x->x.collectedVolume()).sum());
    }
    @Test void gatewayMustNotCountUnverifiedRefund(){
        var r=rental("CANCELLED",90000);payment(r,"REFUND",10000,false,"PAYOS",Instant.now());
        var result=report();assertEquals(0,result.totalCustomerRefunded());
        check("NEW-ACC-03","ACCOUNTANT","gateway refund without gateway proof",0L,result.gatewayBreakdown().stream().mapToLong(x->x.refundedVolume()).sum());
    }
    @Test void approvingTheSamePostTwiceMustNotDoubleCountAuthorStats(){
        var post=UUID.randomUUID();db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Audit author','EXPERIENCE_SHARE','PICKLEBALL','Isolated audit','PENDING_MODERATION')",post,user);
        moderation.decidePost(user,post,new com.yieldengine.record.community.ModerationDecisionRequest("APPROVE",null));
        moderation.decidePost(user,post,new com.yieldengine.record.community.ModerationDecisionRequest("APPROVE",null));
        long actual=db.queryForObject("SELECT approved_post_count FROM user_community_profiles WHERE user_id=?",Long.class,user);
        check("NEW-MOD-01","MODERATOR/ADMIN","author approved post count after repeated approval of one post",1L,actual);
    }
    @Test void adminDirectoryMustNotSilentlyDropAccountsAbove200(){
        String prefix="directory_"+UUID.randomUUID().toString().substring(0,8);
        for(int i=0;i<205;i++)db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Directory','Audit','ACTIVE')",UUID.randomUUID(),prefix+i,prefix+i+"@example.test");
        check("NEW-ADM-01","ADMIN/ACCOUNTANT","filtered account directory rows with 205 matching accounts",205,admin.listUsers(prefix,null).size());
    }
    String token(String role){
        boolean venue=role.equals("MANAGER")||role.equals("STAFF");
        return sessions.createSession(new SessionPrincipal(user,"isolated-audit",List.of(new RoleGrant(role,venue?"TENANT":"PLATFORM",venue?tenant:null)),Instant.now(),Instant.now().plusSeconds(3600)),Duration.ofHours(1));
    }
    @Test void extendedRoleReadMatrixMustEnforceEachRole()throws Exception{
        int count=0;
        for(String role:List.of("ADMIN","ACCOUNTANT","MODERATOR","MANAGER","STAFF","USER")){
            String auth=token(role);
            for(String path:List.of("/admin/tenants","/admin/users","/admin/rbac-matrix","/finance/revenue-report?tenantId="+tenant,"/finance/commission-audit?tenantId="+tenant,"/finance/settlement-disputes","/moderation/overview","/moderation/kyc-overview","/analytics/lessor?tenantId="+tenant,"/checkins/orders?tenantId="+tenant,"/checkins/history?tenantId="+tenant,"/inventory/groups?tenantId="+tenant)){
                boolean allowed;
                if(path.startsWith("/moderation/"))allowed=role.equals("ADMIN")||role.equals("MODERATOR");
                else if(path.startsWith("/inventory/"))allowed=role.equals("ADMIN")||role.equals("MANAGER")||role.equals("STAFF");
                else if(path.startsWith("/analytics/lessor")||path.startsWith("/checkins/"))allowed=role.equals("ADMIN")||role.equals("MANAGER")||role.equals("STAFF");
                else allowed=role.equals("ADMIN")||role.equals("ACCOUNTANT");
                int status=mvc.perform(get("/api/v1"+path).header("Authorization","Bearer "+auth)).andReturn().getResponse().getStatus();
                check("NEW-RBAC-"+count,role,path,allowed?200:403,status);count++;
            }
        }
        assertEquals(72,count);
    }
    @Test void foreignTenantCannotBeSelectedForInventoryOrdersOrHistory()throws Exception{
        var foreign=UUID.fromString("00000000-0000-0000-0000-000000000001");int n=0;
        for(String role:List.of("MANAGER","STAFF"))for(String path:List.of("/checkins/orders","/checkins/history","/analytics/lessor","/inventory/groups")){
            String auth=token(role);int status=mvc.perform(get("/api/v1"+path).param("tenantId",foreign.toString()).header("Authorization","Bearer "+auth)).andReturn().getResponse().getStatus();
            check("NEW-TENANT-"+n++,role,path,403,status);
        }
    }
    @Test void verifiedPayosChannelMustNotBeLabeledUnpaid(){
        var r=rental("COMPLETED",300000);payment(r,"FULL_SETTLEMENT",300000,true,"PAYOS",Instant.now());
        var channels=analytics.getDashboardAnalytics("LESSOR",tenant,7).channelBreakdown();
        assertEquals(1,channels.size());assertEquals(300000L,channels.get(0).amount());
        check("NEW-AGG-01","MANAGER/ADMIN","paid payOS channel label",true,channels.get(0).label().toLowerCase(java.util.Locale.ROOT).contains("payos"));
    }

    void http(String role, org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder req, int expected) throws Exception {
        if(role!=null) req.header("Authorization","Bearer "+token(role));
        var response=mvc.perform(req).andReturn().getResponse();
        String code="";try{code=json.readTree(response.getContentAsString()).path("code").asText("");}catch(Exception ignored){}
        evidence.add(Map.of("id","HTTP-"+evidence.size(),"role",role==null?"ANONYMOUS":role,"metric",req.buildRequest(new org.springframework.mock.web.MockServletContext()).getMethod()+" "+req.buildRequest(new org.springframework.mock.web.MockServletContext()).getRequestURI(),"expected",expected,"actual",response.getStatus(),"errorCode",code,"result",expected==response.getStatus()?"PASS":"FAIL"));
    }
    @Test void httpContractMatrix() throws Exception {
        int first=evidence.size();
        http(null,get("/api/v1/admin/users"),401);
        http(null,get("/api/v1/admin/users").header("Authorization","Bearer nonexistent-audit-session"),401);
        http("USER",get("/api/v1/admin/users"),403);
        http("ADMIN",get("/api/v1/finance/revenue-report").param("tenantId","not-a-uuid"),400);
        http("ADMIN",get("/api/v1/inventory/groups/"+UUID.randomUUID()),404);
        http("ADMIN",get("/api/v1/bookings/"+UUID.randomUUID()+"/payment-status"),404);
        http("ADMIN",get("/api/v1/this-route-does-not-exist"),404);
        http("USER",get("/api/v1/sport-types").accept("application/xml"),406);
        http("USER",multipart("/api/v1/account/social-profile/media/AVATAR"),400);
        http("ADMIN",put("/api/v1/admin/users"),405);
        http("ADMIN",post("/api/v1/admin/users").contentType("text/plain").content("audit"),415);
        http("ADMIN",post("/api/v1/admin/users").contentType("application/json").content("{"),400);
        http("ADMIN",post("/api/v1/admin/users").contentType("application/json").content("{}"),400);
        http("ACCOUNTANT",post("/api/v1/finance/settlements/payout").contentType("application/json").content(json.writeValueAsBytes(Map.of("tenantId",tenant,"amount",1000,"bankTransferRef",""))),400);
        http("USER",post("/api/v1/moderation/posts/"+UUID.randomUUID()+"/decision").contentType("application/json").content("{\"action\":\"APPROVE\"}"),403);
        http("MODERATOR",post("/api/v1/moderation/posts/"+UUID.randomUUID()+"/decision").contentType("application/json").content("{\"action\":\"APPROVE\"}"),404);
        http("ADMIN",post("/api/v1/checkins/scan").contentType("application/json").content("{}"),400);
        assertTrue(evidence.subList(first,evidence.size()).stream().allMatch(x->"PASS".equals(x.get("result"))),"See role-http-business-audit.json for mismatches");
    }
    @Test void missingPayoutTenantsMustReturn404RatherThanDatabaseUnavailable() throws Exception {
        int first=evidence.size(); UUID missing=UUID.randomUUID();
        http("ACCOUNTANT",post("/api/v1/finance/settlements/payout").contentType("application/json").content(json.writeValueAsBytes(Map.of("tenantId",missing,"amount",1000,"bankTransferRef","AUDIT-MISSING"))),404);
        http("ADMIN",post("/api/v1/tenants/"+missing+"/payout-requests").contentType("application/json").content("{\"amount\":1000}"),404);
        assertTrue(evidence.subList(first,evidence.size()).stream().allMatch(x->"PASS".equals(x.get("result"))),"Missing tenant HTTP response is misclassified; see evidence");
    }
    @Test void payoutEndpointAcceptsSyntheticMobileReferenceWithoutBankEvidence() throws Exception {
        db.update("UPDATE tenants SET bank_verified=true,bank_code='VCB',bank_account_number='10000001',bank_account_holder='AUDIT' WHERE id=?",tenant);
        ledger.postBalancedJournal("AUDIT_FUND:"+UUID.randomUUID(),tenant,null,null,"MANUAL_ADJUSTMENT","Isolated audit funds",List.of(
            new com.yieldengine.record.finance.JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",10000),
            new com.yieldengine.record.finance.JournalLeg("VENUE_PAYABLE","ADJUSTMENT","CREDIT",10000)));
        var response=mvc.perform(post("/api/v1/finance/settlements/payout").header("Authorization","Bearer "+token("ACCOUNTANT")).contentType("application/json").content(json.writeValueAsBytes(Map.of("tenantId",tenant,"amount",1000,"bankTransferRef","UNC-AUDIT-AUTOGENERATED")))).andReturn().getResponse();
        check("PAYOUT-SYNTHETIC-HTTP","ACCOUNTANT","generated reference accepted by manual payout endpoint",201,response.getStatus());
        check("PAYOUT-SYNTHETIC-DB","ACCOUNTANT","payout row recorded using generated reference",1,db.queryForObject("SELECT count(*) FROM partner_settlements WHERE tenant_id=? AND bank_transfer_ref='UNC-AUDIT-AUTOGENERATED'",Integer.class,tenant));
    }
    @Test void repeatedModerationViaHttpMustNotInflateCount() throws Exception {
        UUID postId=UUID.randomUUID();db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Audit author','EXPERIENCE_SHARE','PICKLEBALL','Isolated audit','PENDING_MODERATION')",postId,user);
        for(int i=0;i<2;i++)http("MODERATOR",post("/api/v1/moderation/posts/"+postId+"/decision").contentType("application/json").content("{\"action\":\"APPROVE\"}"),200);
        check("MOD-HTTP-DB","MODERATOR","approved count for same post after two HTTP approvals",1L,db.queryForObject("SELECT approved_post_count FROM user_community_profiles WHERE user_id=?",Long.class,user));
    }

    @Test void unknownModerationActionMustNotDismissReport() throws Exception {
        UUID id=UUID.randomUUID();db.update("INSERT INTO moderation_reports(id,target_type,target_id,reporter_id,reason_code,status) VALUES(?,'POST',?,?,'SPAM','OPEN')",id,UUID.randomUUID(),user);
        var response=mvc.perform(post("/api/v1/moderation/reports/"+id+"/resolve").header("Authorization","Bearer "+token("MODERATOR")).contentType("application/json").content("{\"action\":\"TYPO\"}")).andReturn().getResponse();
        String state=db.queryForObject("SELECT status FROM moderation_reports WHERE id=?",String.class,id);
        evidence.add(Map.of("id","MOD-UNKNOWN-ACTION","role","MODERATOR","metric","unknown decision must not dismiss report","expected",400,"actual",response.getStatus(),"storedStatus",state,"result",response.getStatus()==400&&state.equals("OPEN")?"PASS":"FAIL"));
        assertEquals(400,response.getStatus());assertEquals("OPEN",state);
    }
}
