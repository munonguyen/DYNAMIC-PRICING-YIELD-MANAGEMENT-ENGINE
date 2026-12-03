package com.yieldengine.controller;

import com.fasterxml.jackson.databind.*;
import com.yieldengine.record.security.*;
import com.yieldengine.security.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-court-discovery-no-env.properties",
    "elasticsearch.enabled=false","app.mongodb.enabled=false","payos.enabled=false","management.health.mail.enabled=false"})
@ActiveProfiles("test") @AutoConfigureMockMvc
class CourtDiscoveryIntegrationTest {
    @Autowired MockMvc mvc;@Autowired JdbcTemplate jdbc;@Autowired ObjectMapper json;
    @MockBean SessionStorePort sessions;@MockBean JavaMailSender mail;
    final Map<String,SessionPrincipal> actors=new ConcurrentHashMap<>();
    UUID tenant,otherTenant,owner,pickle,football,basket,badminton,tennis,unknown;String token,foreign,user,prefix;
    @BeforeEach void setup(){
        prefix="discovery"+UUID.randomUUID().toString().substring(0,8);tenant=tenant();otherTenant=tenant();owner=user();
        token=actor(owner,List.of(new RoleGrant("MANAGER","TENANT",tenant)));
        foreign=actor(user(),List.of(new RoleGrant("MANAGER","TENANT",otherTenant)));
        user=actor(user(),List.of(new RoleGrant("USER","PLATFORM",null)));
        when(sessions.findSession(anyString())).thenAnswer(c->Optional.ofNullable(actors.get(c.getArgument(0))));
        pickle=group("PICKLEBALL","A Pickleball");football=group("FOOTBALL","B Football");basket=group("BASKETBALL","C Basketball");
        badminton=group("BADMINTON","D Badminton");tennis=group("TENNIS","E Tennis");unknown=group("PICKLEBALL","F Four physical courts unknown");
    }
    @AfterEach void clear(){
        try {
            if(tenant!=null&&otherTenant!=null){
                jdbc.update("DELETE FROM resource_groups WHERE tenant_id IN (?,?)",tenant,otherTenant);
                jdbc.update("DELETE FROM tenants WHERE id IN (?,?)",tenant,otherTenant);
            }
            for(var id:actors.values().stream().map(SessionPrincipal::userId).distinct().toList())jdbc.update("DELETE FROM users WHERE id=?",id);
        } finally {AuthContext.clear();}
    }
    UUID tenant(){UUID id=UUID.randomUUID();jdbc.update("INSERT INTO tenants(id,code,name,status) VALUES(?,?,?,'ACTIVE')",id,"D_"+id,prefix+" venue");return id;}
    UUID user(){UUID id=UUID.randomUUID();jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Discovery','Fixture','ACTIVE')",id,"d_"+id,id+"@example.test");return id;}
    UUID group(String sport,String name){
        UUID id=UUID.randomUUID();Integer sportId=jdbc.queryForObject("SELECT id FROM sport_types WHERE code=?",Integer.class,sport);
        jdbc.update("INSERT INTO resource_groups(id,tenant_id,sport_type_id,code,name,base_price,min_price,max_price,status,publish_status) VALUES(?,?,?,?,?,100000,80000,150000,'ACTIVE','PUBLISHED')",id,tenant,sportId,"D_"+id,prefix+" "+name);return id;
    }
    String actor(UUID who,List<RoleGrant> roles){String t="fixture-"+UUID.randomUUID();actors.put(t,new SessionPrincipal(who,"discovery",roles,Instant.now(),Instant.now().plusSeconds(3600)));return t;}
    String path(UUID id){return "/api/v1/inventory/groups/"+id+"/play-profile";}
    JsonNode save(UUID id,long version,String...codes)throws Exception{
        var r=mvc.perform(put(path(id)).header("Authorization","Bearer "+token).contentType("application/json")
            .content(json.writeValueAsBytes(Map.of("formatCodes",codes,"expectedVersion",version)))).andExpect(status().isOk()).andReturn();
        return json.readTree(r.getResponse().getContentAsByteArray());
    }
    JsonNode search(String...extra)throws Exception{
        var values=new LinkedHashMap<String,String>();values.put("q",prefix);
        for(int i=0;i<extra.length;i+=2)values.put(extra[i],extra[i+1]);
        var q=get("/api/v1/search/courts");values.forEach((k,v)->q.param(k,v));
        return json.readTree(mvc.perform(q).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    }
    @Test void catalogueHasElevenSportSpecificFormatsAndPlayersAreBothSides()throws Exception{
        var data=json.readTree(mvc.perform(get("/api/v1/catalogue/court-formats")).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
        assertEquals(1,data.path("version").asInt());assertEquals(11,data.path("formats").size());
        for(var f:data.path("formats"))assertEquals(2*f.path("playersPerSide").asInt(),f.path("simultaneousPlayers").asInt());
    }
    @Test void undeclaredCourtsAreUnknownAndNeverInferredFromSportOrPhysicalCount()throws Exception{
        var before=mvc.perform(get(path(unknown)).header("Authorization","Bearer "+token)).andExpect(status().isOk()).andReturn();
        JsonNode p=json.readTree(before.getResponse().getContentAsByteArray());assertFalse(p.path("configured").asBoolean());assertEquals(0,p.path("version").asInt());assertTrue(p.path("formats").isEmpty());
        assertEquals(0,search("sport","PICKLEBALL","players","4").path("totalHits").asLong());
    }
    @Test void ownerCanDeclareSinglesAndDoublesWithoutChangingRentalOrInventory()throws Exception{
        var before=jdbc.queryForMap("SELECT base_price,rental_mode,status,publish_status FROM resource_groups WHERE id=?",pickle);
        var p=save(pickle,0,"PICKLEBALL_DOUBLES","PICKLEBALL_SINGLES");assertTrue(p.path("configured").asBoolean());assertEquals(1,p.path("version").asLong());
        assertEquals(List.of(2,4),json.convertValue(p.path("simultaneousPlayerCounts"),List.class));assertEquals(before,jdbc.queryForMap("SELECT base_price,rental_mode,status,publish_status FROM resource_groups WHERE id=?",pickle));
        assertEquals(1,search("sport","PICKLEBALL","players","4").path("totalHits").asLong());
    }
    @Test void crossSportAndUnknownFormatsAreRejectedWithoutPersisting()throws Exception{
        for(String code:List.of("FOOTBALL_7","UNKNOWN"))mvc.perform(put(path(pickle)).header("Authorization","Bearer "+token).contentType("application/json").content(json.writeValueAsBytes(Map.of("formatCodes",List.of(code),"expectedVersion",0)))).andExpect(status().isBadRequest());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM court_play_profiles WHERE group_id=?",Integer.class,pickle));
    }
    @Test void sameTenantOwnerOrAdminIsRequiredForReadAndWrite()throws Exception{
        mvc.perform(get(path(pickle))).andExpect(status().isUnauthorized());
        for(String value:List.of(foreign,user)){
            mvc.perform(get(path(pickle)).header("Authorization","Bearer "+value)).andExpect(status().isForbidden());
            mvc.perform(put(path(pickle)).header("Authorization","Bearer "+value).contentType("application/json").content("{\"formatCodes\":[\"PICKLEBALL_DOUBLES\"],\"expectedVersion\":0}")).andExpect(status().isForbidden());
        }
    }
    @Test void staleVersionCannotOverwriteAndClearingBecomesUnknown()throws Exception{
        save(pickle,0,"PICKLEBALL_DOUBLES");
        mvc.perform(put(path(pickle)).header("Authorization","Bearer "+token).contentType("application/json").content("{\"formatCodes\":[\"PICKLEBALL_SINGLES\"],\"expectedVersion\":0}")).andExpect(status().isConflict());
        var clear=save(pickle,1);assertFalse(clear.path("configured").asBoolean());assertEquals(2,clear.path("version").asLong());assertEquals(0,search("players","4").path("totalHits").asLong());
    }
    @Test void footballSevenMeansFourteenNotSevenTotalPlayers()throws Exception{
        save(football,0,"FOOTBALL_7");assertEquals(1,search("sport","FOOTBALL","players","14").path("totalHits").asLong());assertEquals(0,search("sport","FOOTBALL","players","7").path("totalHits").asLong());
        var hit=search("formatCode","FOOTBALL_7").path("hits").get(0);assertEquals(7,hit.path("playProfile").path("formats").get(0).path("playersPerSide").asInt());
    }
    @Test void sportFormatPlayersAndRentalModeAreCombinedBeforePagination()throws Exception{
        save(pickle,0,"PICKLEBALL_DOUBLES");save(tennis,0,"TENNIS_DOUBLES");save(badminton,0,"BADMINTON_DOUBLES");
        var page=search("players","4","limit","1");assertEquals(3,page.path("totalHits").asLong());assertEquals(1,page.path("hits").size());
        assertEquals(1,search("players","4","sport","TENNIS").path("totalHits").asLong());
        assertEquals(0,search("players","4","rentalMode","METERED").path("totalHits").asLong());
        assertEquals(3,search("players","4","rentalMode","FIXED_SLOT").path("totalHits").asLong());
        assertEquals(3,search("players","4","offset","99").path("totalHits").asLong());
    }
    @Test void unpublishedRetiredAndSuspendedGroupsNeverLeakThroughSearchOrBulk()throws Exception{
        save(pickle,0,"PICKLEBALL_DOUBLES");jdbc.update("UPDATE resource_groups SET publish_status='DRAFT' WHERE id=?",pickle);
        assertEquals(0,search("formatCode","PICKLEBALL_DOUBLES").path("totalHits").asLong());
        var data=json.readTree(mvc.perform(get("/api/v1/catalogue/court-play-profiles").param("groupIds",pickle+","+unknown)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());assertEquals(1,data.size());assertEquals(unknown.toString(),data.get(0).path("groupId").asText());
        jdbc.update("UPDATE tenants SET status='SUSPENDED' WHERE id=?",tenant);assertEquals(0,search().path("totalHits").asLong());
    }
    @Test void retiredCourtsAreExcludedWithoutChangingPlayingDeclaration()throws Exception{
        save(pickle,0,"PICKLEBALL_DOUBLES");jdbc.update("UPDATE resource_groups SET status='RETIRED',deleted_at=now() WHERE id=?",pickle);
        assertEquals(0,search("formatCode","PICKLEBALL_DOUBLES").path("totalHits").asLong());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM court_play_profiles WHERE group_id=?",Integer.class,pickle));
    }
    @Test void contradictoryAndInvalidFiltersAreBadRequests()throws Exception{
        for(String[] pair:List.of(new String[]{"formatCode","NOPE"},new String[]{"players","-1"},new String[]{"rentalMode","CHEAP"},new String[]{"limit","101"},new String[]{"offset","-1"}))mvc.perform(get("/api/v1/search/courts").param(pair[0],pair[1])).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/search/courts").param("sport","TENNIS").param("formatCode","FOOTBALL_7")).andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/search/courts").param("players","4").param("formatCode","TENNIS_SINGLES")).andExpect(status().isBadRequest());
    }
    @Test void keywordFormatAliasesFindOnlyExplicitlyDeclaredCourts()throws Exception{
        save(football,0,"FOOTBALL_7");
        var data=json.readTree(mvc.perform(get("/api/v1/search/courts").param("tenantId",tenant.toString()).param("q","sân 7")).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());assertEquals(1,data.path("totalHits").asLong());
    }
    @Test void literalWildcardsAndSqlLookingTextDoNotWidenResults()throws Exception{
        assertEquals(0,search("q","%'").path("totalHits").asLong());
        var data=json.readTree(mvc.perform(get("/api/v1/search/courts").param("q","' OR 1=1 --")).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());assertEquals(0,data.path("totalHits").asLong());
    }
    @Test void concurrentDeclarationsWithSameVersionHaveOneWinner()throws Exception{
        var pool=Executors.newFixedThreadPool(6);var ready=new CountDownLatch(1);var futures=new ArrayList<Future<Integer>>();
        try{
            for(int i=0;i<6;i++)futures.add(pool.submit(()->{ready.await();return mvc.perform(put(path(pickle)).header("Authorization","Bearer "+token).contentType("application/json").content("{\"formatCodes\":[\"PICKLEBALL_DOUBLES\"],\"expectedVersion\":0}")).andReturn().getResponse().getStatus();}));ready.countDown();
            var results=new ArrayList<Integer>();for(var f:futures)results.add(f.get(15,TimeUnit.SECONDS));assertEquals(1,results.stream().filter(x->x==200).count());assertEquals(5,results.stream().filter(x->x==409).count());
        }finally{pool.shutdownNow();}
    }
    @Test void duplicatesAndUnboundedProfileQueriesAreRejected()throws Exception{
        mvc.perform(put(path(pickle)).header("Authorization","Bearer "+token).contentType("application/json").content("{\"formatCodes\":[\"PICKLEBALL_DOUBLES\",\"PICKLEBALL_DOUBLES\"],\"expectedVersion\":0}")).andExpect(status().isBadRequest());
        String ids=String.join(",",Collections.nCopies(101,pickle.toString()));mvc.perform(get("/api/v1/catalogue/court-play-profiles").param("groupIds",ids)).andExpect(status().isBadRequest());
    }
}
