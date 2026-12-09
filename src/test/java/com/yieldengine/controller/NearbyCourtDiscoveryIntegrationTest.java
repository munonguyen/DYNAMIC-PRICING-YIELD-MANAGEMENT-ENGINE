package com.yieldengine.controller;

import com.fasterxml.jackson.databind.*;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-nearby-no-env.properties",
        "elasticsearch.enabled=false","app.mongodb.enabled=false","payos.enabled=false","management.health.mail.enabled=false"})
@ActiveProfiles("test") @AutoConfigureMockMvc
class NearbyCourtDiscoveryIntegrationTest {
    @Autowired MockMvc mvc; @Autowired JdbcTemplate jdbc; @Autowired ObjectMapper json;
    @MockBean SessionStorePort sessions; @MockBean JavaMailSender mail;
    final List<UUID> tenants=new ArrayList<>();
    final List<UUID> users=new ArrayList<>();
    String prefix;UUID near,other,far,missing,draft,inactive;
    @BeforeEach void setup() {
        prefix="nearby_"+UUID.randomUUID();
        near=group(10.0,106.0,"Z nearest","PUBLISHED","ACTIVE","ACTIVE");
        other=group(10.01,106.0,"A further","PUBLISHED","ACTIVE","ACTIVE");
        far=group(11.0,106.0,"B far","PUBLISHED","ACTIVE","ACTIVE");
        missing=group(null,null,"C unknown","PUBLISHED","ACTIVE","ACTIVE");
        draft=group(10.0,106.0,"D draft","DRAFT","ACTIVE","ACTIVE");
        inactive=group(10.0,106.0,"E inactive venue","PUBLISHED","ACTIVE","SUSPENDED");
    }
    @AfterEach void cleanup() {
        for(UUID t:tenants) {jdbc.update("DELETE FROM resource_groups WHERE tenant_id=?",t);jdbc.update("DELETE FROM tenants WHERE id=?",t);}
        tenants.clear();
        for(UUID u:users) jdbc.update("DELETE FROM users WHERE id=?",u);
        users.clear();
    }
    UUID group(Double lat,Double lon,String suffix,String publish,String status,String tenantStatus) {
        UUID t=UUID.randomUUID(),g=UUID.randomUUID();tenants.add(t);
        jdbc.update("INSERT INTO tenants(id,code,name,status,latitude,longitude) VALUES(?,?,?,?,?,?)",t,"N_"+t,prefix+" venue "+suffix,tenantStatus,lat,lon);
        Integer sport=jdbc.queryForObject("SELECT id FROM sport_types WHERE code='TENNIS'",Integer.class);
        jdbc.update("INSERT INTO resource_groups(id,tenant_id,sport_type_id,code,name,base_price,min_price,max_price,status,publish_status) VALUES(?,?,?,?,?,100000,80000,150000,?,?)",g,t,sport,"N_"+g,prefix+" "+suffix,status,publish);
        return g;
    }
    Map<String,Object> request(double lat,double lon,double radius) {
        var r=new LinkedHashMap<String,Object>();r.put("latitude",lat);r.put("longitude",lon);r.put("radiusKm",radius);r.put("q",prefix);return r;
    }
    JsonNode search(Map<String,Object> r)throws Exception {
        var result=mvc.perform(post("/api/v1/search/courts/nearby").contentType("application/json").content(json.writeValueAsBytes(r)))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn();
        return json.readTree(result.getResponse().getContentAsByteArray());
    }
    List<String> ids(JsonNode r){var ids=new ArrayList<String>();r.path("hits").forEach(h->ids.add(h.path("court").path("groupId").asText()));return ids;}

    @Test void nearestFirstExcludesHiddenInactiveFarAndUnknownCoordinates()throws Exception {
        var r=search(request(10,106,5));assertEquals(2,r.path("totalHits").asInt());assertEquals(1,r.path("missingCoordinateHits").asInt());
        assertEquals(List.of(near.toString(),other.toString()),ids(r));
        assertEquals(0,r.path("hits").get(0).path("distanceMeters").asDouble(),0.00001);
        assertEquals(1111.95,r.path("hits").get(1).path("distanceMeters").asDouble(),0.1);
        assertFalse(r.has("latitude"));assertFalse(r.has("longitude"));
        assertEquals(10,r.path("hits").get(0).path("latitude").asDouble());
    }
    @Test void exactCircleRejectsBoundingBoxCornersAndRespectsRadius()throws Exception {
        group(10.04,106.04,"corner outside circle","PUBLISHED","ACTIVE","ACTIVE");
        assertEquals(2,search(request(10,106,5)).path("totalHits").asInt());
        assertEquals(1,search(request(10,106,1)).path("totalHits").asInt());
    }
    @Test void allCanonicalFiltersApplyBeforePaginationAndMissingCount()throws Exception {
        UUID editor=UUID.randomUUID();users.add(editor);
        jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Nearby','Editor','ACTIVE')",editor,"near_"+editor,editor+"@example.test");
        jdbc.update("INSERT INTO court_play_profiles(group_id,format_codes,updated_by) VALUES(?,'[\"TENNIS_DOUBLES\"]'::jsonb,?)",other,editor);
        var r=request(10,106,5);r.put("sport","TENNIS");r.put("players",4);r.put("formatCode","TENNIS_DOUBLES");r.put("rentalMode","FIXED_SLOT");r.put("limit",1);
        var result=search(r);assertEquals(List.of(other.toString()),ids(result));assertEquals(0,result.path("missingCoordinateHits").asInt());
        r.put("players",2);mvc.perform(post("/api/v1/search/courts/nearby").contentType("application/json").content(json.writeValueAsBytes(r))).andExpect(status().isBadRequest());
    }
    @Test void paginationIsGlobalNearestStableAndTotalSurvivesEmptyPage()throws Exception {
        for(int i=0;i<103;i++)group(10.02+i*0.00001,106.0,"page "+i,"PUBLISHED","ACTIVE","ACTIVE");
        var a=request(10,106,5);a.put("limit",100);var first=search(a);
        assertEquals(105,first.path("totalHits").asInt());assertEquals(100,first.path("hits").size());
        a.put("offset",100);var last=search(a);assertEquals(5,last.path("hits").size());
        assertTrue(Collections.disjoint(ids(first),ids(last)));assertEquals(ids(last),ids(search(a)));
        a.put("offset",1000);var empty=search(a);assertEquals(105,empty.path("totalHits").asInt());assertTrue(empty.path("hits").isEmpty());
    }
    @Test void antimeridianAndPolesNeverDropNearVenues()throws Exception {
        UUID dateline=group(0.0,-179.99,"dateline","PUBLISHED","ACTIVE","ACTIVE");
        assertEquals(List.of(dateline.toString()),ids(search(request(0,179.99,5))));
        UUID north=group(89.99,170.0,"north","PUBLISHED","ACTIVE","ACTIVE");
        assertEquals(List.of(north.toString()),ids(search(request(90,-30,5))));
        UUID south=group(-89.99,-70.0,"south","PUBLISHED","ACTIVE","ACTIVE");
        assertEquals(List.of(south.toString()),ids(search(request(-90,120,5))));
    }
    @Test void zeroCoordinatesAreRealAndSearchWildcardsAreLiteral()throws Exception {
        UUID zero=group(0.0,0.0,"zero","PUBLISHED","ACTIVE","ACTIVE");
        assertEquals(List.of(zero.toString()),ids(search(request(0,0,1))));
        var r=request(10,106,5);r.put("q",prefix+"%");assertEquals(0,search(r).path("totalHits").asInt());
    }
    @Test void venueAndSportFiltersAndSiblingGroupsRemainDistinct()throws Exception {
        UUID t=jdbc.queryForObject("SELECT tenant_id FROM resource_groups WHERE id=?",UUID.class,near);
        UUID sibling=UUID.randomUUID();
        jdbc.update("INSERT INTO resource_groups(id,tenant_id,sport_type_id,code,name,base_price,min_price,max_price,status,publish_status) SELECT ?,tenant_id,sport_type_id,?, ?,base_price,min_price,max_price,status,publish_status FROM resource_groups WHERE id=?",sibling,"N_"+sibling,prefix+" sibling",near);
        var r=request(10,106,5);r.put("tenantId",t.toString());r.put("sport","TENNIS");
        var sorted=List.of(near.toString(),sibling.toString()).stream().sorted().toList();assertEquals(sorted,ids(search(r)));
        r.put("sport","FOOTBALL");assertEquals(0,search(r).path("totalHits").asInt());
    }
    @Test void validationRejectsMissingInvalidAndUnboundedInputs()throws Exception {
        for(var change:List.of(Map.of("latitude",91),Map.of("longitude",181),Map.of("radiusKm",0),Map.of("radiusKm",51),Map.of("limit",101),Map.of("limit",0),Map.of("offset",-1),Map.of("offset",100001))) {
            var r=request(10,106,5);r.putAll(change);
            mvc.perform(post("/api/v1/search/courts/nearby").contentType("application/json").content(json.writeValueAsBytes(r))).andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/v1/search/courts/nearby").contentType("application/json").content("{}")).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/search/courts/nearby").contentType("application/json").content("{\"latitude\":\"NaN\",\"longitude\":0,\"radiusKm\":5}")).andExpect(status().isBadRequest());
    }
    @Test void ordinaryDiscoveryRetainsCourtsWithoutCoordinatesAndNoDistance()throws Exception {
        var r=mvc.perform(get("/api/v1/search/courts").param("q",prefix)).andExpect(status().isOk()).andReturn();
        var result=json.readTree(r.getResponse().getContentAsByteArray());assertEquals(4,result.path("totalHits").asInt());
        assertFalse(result.path("hits").get(0).has("distanceMeters"));
    }
    @Test void partialVenueCoordinatesAreCountedAsUnknownAndRetiredGroupsAreExcluded()throws Exception {
        group(10.0,null,"partial coordinate","PUBLISHED","ACTIVE","ACTIVE");
        group(10.0,106.0,"retired","PUBLISHED","RETIRED","ACTIVE");
        var result=search(request(10,106,5));
        assertEquals(2,result.path("totalHits").asInt());assertEquals(2,result.path("missingCoordinateHits").asInt());
    }
}
