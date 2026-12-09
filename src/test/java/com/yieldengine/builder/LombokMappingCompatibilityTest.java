package com.yieldengine.builder;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.yieldengine.entity.User;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.repository.custom.CommunityHubRepositoryCustom;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.AccountCenterService;
import com.yieldengine.service.AuditLogService;
import com.yieldengine.service.ContactVerificationService;
import com.yieldengine.service.UserNotificationService;
import com.yieldengine.service.UserProfileMediaService;
import com.yieldengine.service.UserSocialProfileService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LombokMappingCompatibilityTest {
    private static final UUID USER_ID = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules()
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);

    @Test
    void publicAndPersonalProfilesKeepFieldMappingAndPrivacy() throws Exception {
        var users = mock(UserRepository.class);
        var media = mock(UserProfileMediaService.class);
        var posts = mock(CommunityHubRepositoryCustom.class);
        var sports = new ArrayList<>(List.of("TENNIS", "BADMINTON"));
        var user = User.builder().username("private@example.test").email("private@example.test")
                .phone("+84912345678").firstName("First").lastName("Last").status("ACTIVE")
                .bio("Biography").city("City").hometown("Hometown").website("https://example.test")
                .favoriteSports(sports).dateOfBirth(LocalDate.of(1990, 2, 3)).gender("OTHER").build();
        user.setId(USER_ID);
        user.setCreatedAt(Instant.parse("2026-01-02T03:04:05Z"));
        when(users.findById(USER_ID)).thenReturn(Optional.of(user));
        when(media.urls(USER_ID)).thenReturn(Map.of("AVATAR", "/avatar.jpg", "COVER", "/cover.jpg"));
        when(posts.countProfilePosts(USER_ID, false)).thenReturn(43L);
        var service = new UserSocialProfileService(users, media, posts);

        var expectedPublic = json.readTree("""
                {"id":"20000000-0000-0000-0000-000000000001","username":"player-20000000",
                 "fullName":"First Last","avatarUrl":"/avatar.jpg","coverUrl":"/cover.jpg",
                 "bio":"Biography","city":"City","hometown":"Hometown","website":"https://example.test",
                 "favoriteSports":["TENNIS","BADMINTON"],"joinedAt":"2026-01-02T03:04:05Z","publishedPostCount":43}
                """);
        var publicProfile = service.getPublic(USER_ID);
        assertEquals(expectedPublic, json.readTree(json.writeValueAsBytes(publicProfile)));
        assertThrows(UnsupportedOperationException.class, () -> publicProfile.favoriteSports().add("FOOTBALL"));
        sports.add("FOOTBALL");
        assertEquals(2, publicProfile.favoriteSports().size());

        var expectedPersonal = (com.fasterxml.jackson.databind.node.ObjectNode) expectedPublic.deepCopy();
        expectedPersonal.withArray("favoriteSports").add("FOOTBALL");
        expectedPersonal.put("firstName", "First");
        expectedPersonal.put("lastName", "Last");
        expectedPersonal.put("dateOfBirth", "1990-02-03");
        expectedPersonal.put("gender", "OTHER");
        assertEquals(expectedPersonal, json.readTree(json.writeValueAsBytes(service.getPersonal(USER_ID))));

        user.setFavoriteSports(null);
        assertEquals(List.of(), service.getPublic(USER_ID).favoriteSports());
    }

    @Test
    void searchMappingKeepsEveryFieldAndExistingMissingFieldDefaults() throws Exception {
        var input = json.readTree("""
                {"hits":{"hits":[{"_score":4.25,"_source":{
                  "groupId":"20000000-0000-0000-0000-000000000001","groupCode":"GROUP_CODE","groupName":"Group Name",
                  "tenantId":"30000000-0000-0000-0000-000000000002","venueName":"Venue Name","venueAddress":"Venue Address",
                  "sportCode":"TENNIS","sportName":"Tennis","basePrice":240000,"minPrice":110000,"maxPrice":390000,
                  "depositPercent":23,"slotMinutes":90}}]}}
                """);
        var expected = json.readTree("""
                {"groupId":"20000000-0000-0000-0000-000000000001","groupCode":"GROUP_CODE","groupName":"Group Name",
                 "tenantId":"30000000-0000-0000-0000-000000000002","venueName":"Venue Name","venueAddress":"Venue Address",
                 "sportCode":"TENNIS","sportName":"Tennis","basePrice":240000,"minPrice":110000,"maxPrice":390000,
                 "depositPercent":23,"slotMinutes":90,"score":4.25}
                """);
        var response = AdminAndAnalyticsBuilder.courtSearchFromElasticsearch(input, System.currentTimeMillis());
        assertEquals(expected, json.readTree(json.writeValueAsBytes(response.hits().get(0))));
        var source = (com.fasterxml.jackson.databind.node.ObjectNode) input.at("/hits/hits/0/_source");
        source.remove(List.of("depositPercent", "slotMinutes"));
        ((com.fasterxml.jackson.databind.node.ObjectNode) input.at("/hits/hits/0")).putNull("_score");
        var defaults = AdminAndAnalyticsBuilder.courtSearchFromElasticsearch(input, System.currentTimeMillis()).hits().get(0);
        assertEquals(35, defaults.depositPercent());
        assertEquals(60, defaults.slotMinutes());
        assertEquals(1.0, defaults.score());
    }

    @Test
    void springStillInjectsTheSingleAccountServiceConstructor() {
        new ApplicationContextRunner().withUserConfiguration(AccountCenterService.class)
                .withBean(UserRepository.class, () -> mock(UserRepository.class))
                .withBean(UserRoleRepository.class, () -> mock(UserRoleRepository.class))
                .withBean(UserNotificationService.class, () -> mock(UserNotificationService.class))
                .withBean(AuditLogService.class, () -> mock(AuditLogService.class))
                .withBean(PasswordEncoder.class, () -> mock(PasswordEncoder.class))
                .withBean(SessionStorePort.class, () -> mock(SessionStorePort.class))
                .withBean(ContactVerificationService.class, () -> mock(ContactVerificationService.class))
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    var user = User.builder().username("player").status("ACTIVE").build();
                    user.setId(USER_ID);
                    when(context.getBean(UserRepository.class).findById(USER_ID)).thenReturn(Optional.of(user));
                    when(context.getBean(UserRoleRepository.class).findActiveByUserId(USER_ID)).thenReturn(List.of());
                    assertEquals(USER_ID, context.getBean(AccountCenterService.class).getProfile(USER_ID).id());
                });
    }
}
