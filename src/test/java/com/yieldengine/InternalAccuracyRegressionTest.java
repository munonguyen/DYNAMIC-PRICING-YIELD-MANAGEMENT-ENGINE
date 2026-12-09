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

/** Regression expectations for role reporting, directory completeness, and tenant isolation. */
@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-role-audit-no-env.properties",
    "elasticsearch.enabled=false", "vietqr.enabled=false", "spring.mail.host=127.0.0.1", "spring.mail.port=1"})
@AutoConfigureMockMvc
@Transactional
class InternalAccuracyRegressionTest {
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
        Path p=Path.of("target/internal-accuracy-regression.json");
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
    @Test void gatewayCashFlowUsesConfirmationTimeInsteadOfLinkCreation(){
        var r=rental("CONFIRMED",90000);UUID id=payment(r,"FULL_SETTLEMENT",300000,true,"PAYOS",Instant.now());
        db.update("UPDATE payments SET created_at=now()-interval '2 days' WHERE id=?",id);
        var today=java.time.LocalDate.now(VN).atStartOfDay(VN).toInstant();
        assertEquals(300000L,accountant.buildRevenueReport(tenant,today,Instant.now().plusSeconds(1)).gatewayBreakdown().stream().mapToLong(x->x.collectedVolume()).sum());
    }
    @Test void repeatedHideResolvesReportsOpenedAfterTheInitialHide(){
        UUID post=UUID.randomUUID(),report=UUID.randomUUID();
        db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Audit','EXPERIENCE_SHARE','PICKLEBALL','Audit','HIDDEN_BY_MOD')",post,user);
        db.update("INSERT INTO moderation_reports(id,target_type,target_id,reporter_id,reason_code,status) VALUES(?,'POST',?,?,'SPAM','OPEN')",report,post,user);
        moderation.resolveReport(user,report,new com.yieldengine.record.community.ModerationDecisionRequest("HIDE","Recheck hidden post"));
        assertEquals("RESOLVED_ACTIONED",db.queryForObject("SELECT status FROM moderation_reports WHERE id=?",String.class,report));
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
    @Test void paginatedDirectoryReturnsEveryAccountExactlyOnce()throws Exception{
        String prefix="paged_"+UUID.randomUUID().toString().substring(0,8);
        for(int i=0;i<205;i++)db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture','Page','Audit','ACTIVE')",UUID.randomUUID(),prefix+i,prefix+i+"@example.test");
        String bearer=token("ADMIN");var ids=new java.util.HashSet<String>();
        for(int page=0;page<3;page++){
            var response=mvc.perform(get("/api/v1/admin/users").param("q",prefix).param("page",String.valueOf(page)).param("size","100").header("Authorization","Bearer "+bearer)).andReturn().getResponse();
            assertEquals(200,response.getStatus());var rows=json.readTree(response.getContentAsByteArray());assertEquals(page<2?100:5,rows.size());
            for(var row:rows)assertTrue(ids.add(row.path("id").asText()));
        }
        assertEquals(205,ids.size());
        for(String page:List.of("-1","2147483647"))assertEquals(400,mvc.perform(get("/api/v1/admin/users").param("page",page).param("size","100").header("Authorization","Bearer "+bearer)).andReturn().getResponse().getStatus());
    }
    @Test void hideAndReapproveKeepAuthorCountInSync(){
        var post=UUID.randomUUID();db.update("INSERT INTO community_posts(id,author_id,author_name,post_type,sport_code,body,status) VALUES(?,?,'Audit','EXPERIENCE_SHARE','PICKLEBALL','Audit','PENDING_MODERATION')",post,user);
        for(String action:List.of("APPROVE","HIDE","HIDE","APPROVE","APPROVE")){
            moderation.decidePost(user,post,new com.yieldengine.record.community.ModerationDecisionRequest(action,null));
            assertEquals(action.equals("APPROVE")?1L:0L,db.queryForObject("SELECT approved_post_count FROM user_community_profiles WHERE user_id=?",Long.class,user));
        }
    }
    @Test void verifiedPayosChannelMustNotBeLabeledUnpaid(){
        var r=rental("COMPLETED",300000);payment(r,"FULL_SETTLEMENT",300000,true,"PAYOS",Instant.now());
        var channels=analytics.getDashboardAnalytics("LESSOR",tenant,7).channelBreakdown();
        assertEquals(1,channels.size());assertEquals(300000L,channels.get(0).amount());
        check("NEW-AGG-01","MANAGER/ADMIN","paid payOS channel label",true,channels.get(0).label().toLowerCase(java.util.Locale.ROOT).contains("payos"));
    }
}
