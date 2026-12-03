package com.yieldengine.controller;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.UserProfileMedia;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.UserProfileMediaRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.file.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"spring.config.import=optional:file:/tmp/arena-social-no-env.properties","elasticsearch.enabled=false","app.mongodb.enabled=false","management.health.mail.enabled=false"})
@ActiveProfiles("test") @AutoConfigureMockMvc
class UserSocialProfileIntegrationTest {
    static final Path STORAGE;
    static{try{STORAGE=Files.createTempDirectory("arena-social-test-media-");}catch(IOException e){throw new ExceptionInInitializerError(e);}}
    @DynamicPropertySource static void storage(DynamicPropertyRegistry r){r.add("storage.profile.base-dir",()->STORAGE.toString());}
    @Autowired MockMvc mvc;@Autowired JdbcTemplate jdbc;@Autowired ObjectMapper json;
    @MockBean SessionStorePort sessions;@MockBean JavaMailSender mail;
    @SpyBean UserProfileMediaRepository photos;
    UUID owner,other;String token,foreign;
    final Map<String,SessionPrincipal> actors=new ConcurrentHashMap<>();
    @BeforeEach void setup(){
        owner=createUser();other=createUser();token=actor(owner);foreign=actor(other);
        when(sessions.findSession(anyString())).thenAnswer(call->Optional.ofNullable(actors.get(call.getArgument(0))));
        jdbc.update("UPDATE users SET bio='Public bio',city='Ha Noi',date_of_birth=DATE '1997-05-12',gender='MALE',email_verified_at=now(),phone_verified_at=now(),email_verification_source='GOOGLE_OIDC' WHERE id=?",owner);
    }
    @AfterEach void clear(){AuthContext.clear();}
    UUID createUser(){
        UUID id=UUID.randomUUID();jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,phone,status) VALUES(?,?,?,'fixture-only','Nguyen','Van An','+84912345678','ACTIVE')",id,"social_"+id,id+"@example.test");return id;
    }
    String actor(UUID id){String value="fixture-"+id;actors.put(value,new SessionPrincipal(id,"social",List.of(new RoleGrant("USER","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600)));return value;}
    String auth(){return "Bearer "+token;}
    String path(){return "/api/v1/community/profiles/"+owner;}
    Map<String,Object> update(){return new HashMap<>(Map.of("firstName","Nguyen","lastName","New Name","bio","Enjoy playing sports","city","Da Nang","hometown","Ha Noi","website","https://example.test/player","favoriteSports",List.of("PICKLEBALL","TENNIS"),"dateOfBirth","1995-04-03","gender","PREFER_NOT_TO_SAY"));}
    JsonNode upload(String kind,String bearer)throws Exception{
        var result=mvc.perform(multipart("/api/v1/account/social-profile/media/"+kind).file(photo()).header("Authorization",bearer)).andExpect(status().isOk()).andReturn();return json.readTree(result.getResponse().getContentAsByteArray());
    }
    MockMultipartFile photo()throws Exception{
        var bytes=new ByteArrayOutputStream();ImageIO.write(new BufferedImage(150,80,BufferedImage.TYPE_INT_ARGB),"png",bytes);return new MockMultipartFile("file","../../private.png","image/png",bytes.toByteArray());
    }
    long files(UUID user)throws Exception{
        Path dir=STORAGE.resolve(user.toString());if(!Files.exists(dir))return 0;
        try(var all=Files.walk(dir)){return all.filter(Files::isRegularFile).count();}
    }
    UUID post(UUID user,String state,Instant at){
        UUID id=UUID.randomUUID();jdbc.update("INSERT INTO community_posts(id,author_id,author_name,author_role,post_type,sport_code,title,body,status,published_at,created_at,moderation_note,risk_score,risk_flags,report_count) VALUES(?,?,'Old Name','USER','EXPERIENCE_SHARE','TENNIS','Profile post','Visible post body',?,?,?,?,10,'[\"fixture-risk\"]'::jsonb,3)",id,user,state,Timestamp.from(Instant.now()),Timestamp.from(at),"internal-moderation-note");return id;
    }
    @Test void legacyContactLoginIdentifierIsNeverPublishedAsAHandle() throws Exception {
        jdbc.update("UPDATE users SET username=? WHERE id=?", "private-address@example.test", owner);
        mvc.perform(get("/api/v1/community/profiles/"+owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value("player-"+owner.toString().substring(0,8)))
                .andExpect(content().string(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString("private-address@example.test"))));
        jdbc.update("UPDATE users SET username=? WHERE id=?", "0912345678", owner);
        mvc.perform(get("/api/v1/community/profiles/"+owner))
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value("player-"+owner.toString().substring(0,8)));
    }

    @Test void publicProfileIsAnExplicitPrivacyAllowlist()throws Exception{
        var result=mvc.perform(get(path())).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andReturn();var data=json.readTree(result.getResponse().getContentAsByteArray());
        assertEquals(owner.toString(),data.path("id").asText());assertEquals("Public bio",data.path("bio").asText());
        for(String key:List.of("email","phone","dateOfBirth","gender","passwordHash","emailVerifiedAt","roles","status","version"))assertFalse(data.has(key),key);
    }
    @Test void privateDetailsRequireTheOwnerSession()throws Exception{
        mvc.perform(get("/api/v1/account/social-profile")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/account/social-profile").header("Authorization",auth())).andExpect(status().isOk()).andExpect(jsonPath("$.dateOfBirth").value("1997-05-12")).andExpect(jsonPath("$.gender").value("MALE"));
        mvc.perform(get("/api/v1/account/social-profile").param("userId",owner.toString()).header("Authorization","Bearer "+foreign)).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(other.toString())).andExpect(jsonPath("$.dateOfBirth").isEmpty());
    }
    @Test void socialEditsPersistWithoutChangingContactsOrVerification()throws Exception{
        var before=jdbc.queryForMap("SELECT email,phone,password_hash,email_verified_at,phone_verified_at,email_verification_source FROM users WHERE id=?",owner);
        var body=update();body.put("email","attacker@example.test");body.put("phone","+14155552671");body.put("emailVerified",false);
        mvc.perform(patch("/api/v1/account/social-profile").header("Authorization",auth()).contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("Nguyen New Name")).andExpect(jsonPath("$.city").value("Da Nang"));
        assertEquals(before,jdbc.queryForMap("SELECT email,phone,password_hash,email_verified_at,phone_verified_at,email_verification_source FROM users WHERE id=?",owner));
        mvc.perform(get("/api/v1/account/social-profile").header("Authorization",auth())).andExpect(jsonPath("$.bio").value("Enjoy playing sports")).andExpect(jsonPath("$.favoriteSports[1]").value("TENNIS"));
    }
    @Test void anotherUserCannotTargetTheOwnersProfileWithAQueryParameter()throws Exception{
        mvc.perform(patch("/api/v1/account/social-profile").param("userId",owner.toString()).header("Authorization","Bearer "+foreign).contentType("application/json").content(json.writeValueAsBytes(update()))).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(other.toString()));
        assertEquals("Van An",jdbc.queryForObject("SELECT last_name FROM users WHERE id=?",String.class,owner));
    }
    @Test void unsafeWebsitesFutureBirthdayAndOversizedTextAreRejected()throws Exception{
        for(String site:List.of("javascript:alert(1)","data:text/html,bad","https://user:password@example.test")){
            var body=update();body.put("website",site);mvc.perform(patch("/api/v1/account/social-profile").header("Authorization",auth()).contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().isBadRequest());
        }
        var body=update();body.put("dateOfBirth","2099-01-01");mvc.perform(patch("/api/v1/account/social-profile").header("Authorization",auth()).contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().isBadRequest());
        body=update();body.put("bio","x".repeat(301));mvc.perform(patch("/api/v1/account/social-profile").header("Authorization",auth()).contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().isBadRequest());
    }
    @Test void uploadsAreRealJpegsAndCacheVersionChangesOnReplacement()throws Exception{
        var one=upload("AVATAR",auth());String first=one.path("avatarUrl").asText();
        var result=mvc.perform(get(first)).andExpect(status().isOk()).andExpect(content().contentType("image/jpeg")).andExpect(header().string("X-Content-Type-Options","nosniff")).andReturn();
        var decoded=ImageIO.read(new ByteArrayInputStream(result.getResponse().getContentAsByteArray()));assertEquals(512,decoded.getWidth());assertEquals(512,decoded.getHeight());
        var two=upload("AVATAR",auth());assertNotEquals(first,two.path("avatarUrl").asText());mvc.perform(get(first)).andExpect(status().isNotFound());assertEquals(1,files(owner));
        var cover=upload("COVER",auth());var image=mvc.perform(get(cover.path("coverUrl").asText())).andExpect(status().isOk()).andReturn();assertEquals(1600,ImageIO.read(new ByteArrayInputStream(image.getResponse().getContentAsByteArray())).getWidth());assertEquals(2,files(owner));
    }
    @Test void removalIsOwnedAndDeletesTheFileAndPublicUrl()throws Exception{
        String avatar=upload("AVATAR",auth()).path("avatarUrl").asText();
        mvc.perform(delete("/api/v1/account/social-profile/media/AVATAR").param("userId",owner.toString()).header("Authorization","Bearer "+foreign)).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(other.toString()));
        mvc.perform(get(avatar)).andExpect(status().isOk());
        mvc.perform(delete("/api/v1/account/social-profile/media/AVATAR").header("Authorization",auth())).andExpect(status().isOk()).andExpect(jsonPath("$.avatarUrl").isEmpty());
        mvc.perform(get(avatar)).andExpect(status().isNotFound());assertEquals(0,files(owner));
    }
    @Test void invalidPhotoKindsAndSvgNeverReachPublicStorage()throws Exception{
        mvc.perform(multipart("/api/v1/account/social-profile/media/AVATAR").file(new MockMultipartFile("file","a.svg","image/jpeg","<svg/>".getBytes())).header("Authorization",auth())).andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/v1/account/social-profile/media/OTHER").file(photo()).header("Authorization",auth())).andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/v1/account/social-profile/media/AVATAR").file(photo())).andExpect(status().isUnauthorized());assertEquals(0,files(owner));
    }
    @Test void inactiveUsersAndTheirPhotosAreNotPublic()throws Exception{
        String image=upload("AVATAR",auth()).path("avatarUrl").asText();jdbc.update("UPDATE users SET status='INACTIVE',deactivated_at=now(),deactivated_by=? WHERE id=?",other,owner);
        mvc.perform(get(path())).andExpect(status().isNotFound());mvc.perform(get(path()+"/posts")).andExpect(status().isNotFound());mvc.perform(get(image)).andExpect(status().isNotFound());
    }
    @Test void failedDatabaseWriteRollsBackTheNewFile()throws Exception{
        doThrow(new DataIntegrityViolationException("isolated media fixture failure")).when(photos).saveAndFlush(any(UserProfileMedia.class));
        var response=mvc.perform(multipart("/api/v1/account/social-profile/media/AVATAR").file(photo()).header("Authorization",auth())).andReturn().getResponse();assertTrue(response.getStatus()>=400);
        assertEquals(0,files(owner));assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM user_profile_media WHERE user_id=?",Integer.class,owner));
    }
    @Test void profileTimelineRespectsAuthorAndModerationForAnonymousAndForeignViewers()throws Exception{
        post(owner,"APPROVED",Instant.now());post(owner,"PENDING_MODERATION",Instant.now());post(owner,"REJECTED",Instant.now());post(owner,"HIDDEN_BY_MOD",Instant.now());post(other,"APPROVED",Instant.now());
        mvc.perform(get(path()+"/posts")).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1)).andExpect(jsonPath("$.items.length()").value(1)).andExpect(jsonPath("$.items[0].status").value("APPROVED")).andExpect(jsonPath("$.items[0].moderationNote").isEmpty());
        mvc.perform(get(path()+"/posts").param("owner","true").header("Authorization","Bearer "+foreign)).andExpect(jsonPath("$.total").value(1));
        mvc.perform(get(path()+"/posts").header("Authorization",auth())).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(jsonPath("$.total").value(4));
        mvc.perform(get(path())).andExpect(jsonPath("$.publishedPostCount").value(1));
    }
    @Test void paginationHasNoDuplicatesAndNeverFallsBackToOtherAuthors()throws Exception{
        Instant same=Instant.parse("2026-01-02T00:00:00Z");for(int i=0;i<7;i++)post(owner,"APPROVED",same);post(other,"APPROVED",same);
        Set<String> ids=new HashSet<>();String cursor=null;int pages=0;
        do{var req=get(path()+"/posts").param("limit","3");if(cursor!=null)req.param("cursor",cursor);var response=mvc.perform(req).andExpect(status().isOk()).andReturn();var data=json.readTree(response.getResponse().getContentAsByteArray());
            for(var item:data.path("items")){assertEquals(owner.toString(),item.path("authorId").asText());assertTrue(ids.add(item.path("id").asText()));}
            cursor=data.path("nextCursor").isNull()?null:data.path("nextCursor").asText();assertTrue(++pages<5);
        }while(cursor!=null);assertEquals(7,ids.size());
        mvc.perform(get(path()+"/posts").param("cursor","bad-cursor")).andExpect(status().isBadRequest());
    }
    @Test void communityFeedShowsCurrentNameAndStoredAvatar()throws Exception{
        UUID id=post(owner,"APPROVED",Instant.now());String avatar=upload("AVATAR",auth()).path("avatarUrl").asText();
        var response=mvc.perform(get("/api/v1/community/posts").param("q","Visible post body")).andExpect(status().isOk()).andReturn();var data=json.readTree(response.getResponse().getContentAsByteArray());JsonNode found=null;
        for(var item:data.path("items"))if(item.path("id").asText().equals(id.toString()))found=item;
        assertNotNull(found);assertEquals("Nguyen Van An",found.path("authorName").asText());assertEquals(avatar,found.path("authorAvatarUrl").asText());
    }
    @Test void twoSimultaneousAvatarChangesLeaveOneCurrentPhoto()throws Exception{
        var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
        Callable<Integer> send=()->{gate.await();return mvc.perform(multipart("/api/v1/account/social-profile/media/AVATAR").file(photo()).header("Authorization",auth())).andReturn().getResponse().getStatus();};
        try{var one=pool.submit(send);var two=pool.submit(send);gate.countDown();assertEquals(200,one.get(30,TimeUnit.SECONDS));assertEquals(200,two.get(30,TimeUnit.SECONDS));}
        finally{pool.shutdownNow();}assertEquals(1,files(owner));assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM user_profile_media WHERE user_id=?",Integer.class,owner));
    }
}
