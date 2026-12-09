package com.yieldengine.service;

import com.yieldengine.entity.AccountVerificationChallenge;
import com.yieldengine.entity.Role;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserNotification;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.record.account.*;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.UserNotificationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.utils.CryptoHashUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("AccountCenterService & UserNotificationService Business Rules Tests")
class AccountCenterServiceTest {

    @Mock private UserRepository userRepository;
    @Mock private UserRoleRepository userRoleRepository;
    @Mock private AccountVerificationChallengeRepository challengeRepository;
    @Mock private UserNotificationRepository notificationRepository;
    @Mock private AuditLogService auditLogService;
    @Mock private SessionStorePort sessionStore;
    @Mock private ContactVerificationService contactVerification;

    private PasswordEncoder passwordEncoder;
    private UserNotificationService notificationService;
    private AccountCenterService accountService;
    private UUID userId;
    private User user;
    private SessionPrincipal actor;

    @BeforeEach
    void setUp() {
        passwordEncoder = new BCryptPasswordEncoder(4);
        notificationService = new UserNotificationService(notificationRepository, userRepository);
        accountService = new AccountCenterService(
                userRepository, userRoleRepository, notificationService, auditLogService, passwordEncoder, sessionStore,
                contactVerification
        );

        userId = UUID.randomUUID();
        user = User.builder()
                .username("khach.thuesan")
                .email("old@arenapulse.vn")
                .passwordHash(passwordEncoder.encode("SecretPass123!"))
                .firstName("Nguyễn")
                .lastName("Quân")
                .phone("0988776655")
                .emailVerifiedAt(Instant.now())
                .phoneVerifiedAt(Instant.now())
                .build();
        try {
            var field = user.getClass().getSuperclass().getDeclaredField("id");
            field.setAccessible(true);
            field.set(user, userId);
        } catch (ReflectiveOperationException e) {
            throw new RuntimeException(e);
        }
        actor = new SessionPrincipal(
                userId, "khach.thuesan",
                List.of(new RoleGrant("USER", "PLATFORM", null)),
                Instant.now(), Instant.now().plusSeconds(3600)
        );
    }

    @Test
    @DisplayName("Changing email requires current password and resets email verification timestamp")
    void changingEmailRequiresPasswordAndResetsVerification() {
        lenient().when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        lenient().when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));

        assertThrows(UnauthorizedException.class, () -> accountService.updateProfile(
                userId,
                new UpdateAccountProfileRequest("Nguyễn", "Quân", "new@arenapulse.vn", "0988776655", "WrongPass"),
                actor
        ));

        when(userRepository.findByEmail("new@arenapulse.vn")).thenReturn(Optional.empty());
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRoleRepository.findActiveByUserId(userId)).thenReturn(List.of());

        AccountProfileResponse updated = accountService.updateProfile(
                userId,
                new UpdateAccountProfileRequest("Nguyễn", "Quân", "new@arenapulse.vn", "0988776655", "SecretPass123!"),
                actor
        );
        assertEquals("new@arenapulse.vn", updated.email());
        assertFalse(updated.emailVerified());
        assertFalse(updated.phoneVerified()); // Legacy/sandbox timestamps alone no longer authorize checkout.
        verify(notificationRepository).save(any(UserNotification.class));
    }

    @Test
    void accountVerificationReusesTheRealDeliveryVerificationService() {
        var response = new AccountVerificationResponse(UUID.randomUUID(), "EMAIL", "ol***@arenapulse.vn", 300, true, "Da gui ma", null);
        var request = new AccountVerificationRequest("EMAIL", user.getEmail());
        when(contactVerification.requestProfile(userId, request)).thenReturn(response);
        assertEquals(response, accountService.requestVerificationChallenge(userId, request));
    }

    @Test
    @DisplayName("Changing password revokes existing sessions and issues a new token when requested")
    void changePasswordRevokesSessionsAndRefreshesToken() {
        lenient().when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        lenient().when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));
        Role role = Role.builder().code("USER").name("Player").scope("PLATFORM").build();
        when(userRoleRepository.findActiveByUserId(userId))
                .thenReturn(List.of(UserRole.builder().user(user).role(role).roleScope("PLATFORM").build()));
        when(sessionStore.createSession(any(), any())).thenReturn("new-session-token");

        ChangePasswordResponse res = accountService.changePassword(
                userId,
                new ChangePasswordRequest("SecretPass123!", "NewStrongPass2026!", true),
                actor
        );
        assertTrue(res.changed());
        assertEquals("new-session-token", res.accessToken());
        verify(sessionStore).revokeAllUserSessions(userId);
    }

    @Test
    @DisplayName("Skips booking notifications when recipient account no longer exists")
    void skipsLegacyBookingNotificationsWithoutAnAccount() {
        UUID missingUser = UUID.randomUUID();
        when(userRepository.findById(missingUser)).thenReturn(Optional.empty());

        notificationService.recordNotification(missingUser, "TICKET_QR", "Vé sân", "Nội dung",
                UUID.randomUUID(), "BOOKINGS", false);

        verify(notificationRepository, never()).save(any());
    }

    @Test
    @DisplayName("Operational notifications respect user preference while security alerts always persist")
    void notificationPreferenceGatesOperationalAlerts() {
        user.setInAppNotificationsEnabled(false);
        lenient().when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        lenient().when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));

        notificationService.recordNotification(userId, "TICKET_QR", "Hold", "Body", UUID.randomUUID(), "BOOKINGS", false);
        verify(notificationRepository, never()).save(any());

        notificationService.recordNotification(userId, "SECURITY", "Security", "Alert", null, "SETTINGS", true);
        ArgumentCaptor<UserNotification> cap = ArgumentCaptor.forClass(UserNotification.class);
        verify(notificationRepository).save(cap.capture());
        assertEquals("SECURITY", cap.getValue().getCategory());
    }
    @Test
    void changingPhoneRequiresPasswordAndInvalidatesOnlyItsVerification() {
        when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));
        var request = new UpdateAccountProfileRequest("Nguyễn", "Quân", user.getEmail(), "+14155552671", null);
        assertThrows(UnauthorizedException.class, () -> accountService.updateProfile(userId, request, actor));
        when(userRepository.save(any(User.class))).thenAnswer(call -> call.getArgument(0));
        when(userRoleRepository.findActiveByUserId(userId)).thenReturn(List.of());
        Instant emailAt = user.getEmailVerifiedAt();
        accountService.updateProfile(userId, new UpdateAccountProfileRequest("Nguyễn", "Quân", user.getEmail(), "+14155552671", "SecretPass123!"), actor);
        assertNull(user.getPhoneVerifiedAt());
        assertEquals(emailAt, user.getEmailVerifiedAt());
        verify(contactVerification).invalidateProfileChallenges(userId, "PHONE");
        verify(contactVerification, never()).invalidateProfileChallenges(userId, "EMAIL");
    }

    @Test
    void recentlyAuthenticatedGoogleSessionCanUpdateContactsButStaleOrPasswordSessionsCannot() {
        when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));
        var request = new UpdateAccountProfileRequest("Nguyễn", "Quân", user.getEmail(), "+14155552671", null);
        var stale = new SessionPrincipal(userId, actor.username(), actor.roles(), Instant.now().minusSeconds(301), Instant.now().plusSeconds(3600), "GOOGLE");
        assertThrows(UnauthorizedException.class, () -> accountService.updateProfile(userId, request, stale));
        assertThrows(UnauthorizedException.class, () -> accountService.updateProfile(userId, request, actor));
        var google = new SessionPrincipal(userId, actor.username(), actor.roles(), Instant.now(), Instant.now().plusSeconds(3600), "GOOGLE");
        when(userRepository.save(any(User.class))).thenAnswer(call -> call.getArgument(0));
        when(userRoleRepository.findActiveByUserId(userId)).thenReturn(List.of());
        assertEquals("+14155552671", accountService.updateProfile(userId, request, google).phone());
    }

    @Test
    void blankCurrentPasswordCannotChangeThePasswordWithoutGoogleReauthentication() {
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        assertThrows(UnauthorizedException.class, () -> accountService.changePassword(userId,
                new ChangePasswordRequest(null, "NewStrongPass2026!", true), actor));
        verify(sessionStore, never()).revokeAllUserSessions(any());
    }

    @Test
    @DisplayName("Profile info updates record profileUpdatedAt and updatedByScope without exposing admin identity")
    void profileUpdatesRecordAccurateTimestampAndActorScope() {
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(userRepository.lockForContactVerification(userId)).thenReturn(Optional.of(user));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRoleRepository.findActiveByUserId(userId)).thenReturn(List.of());

        // Routine login metadata alone must not fabricate profileUpdatedAt / updatedByScope.
        user.setLastLoginAt(Instant.now());
        AccountProfileResponse beforeEdit = accountService.getProfile(userId);
        assertNull(beforeEdit.profileUpdatedAt());
        assertNull(beforeEdit.updatedByScope());

        // Self name update marks profileUpdatedAt + SELF scope and logs USER_PROFILE_UPDATED.
        AccountProfileResponse afterSelfEdit = accountService.updateProfile(
                userId,
                new UpdateAccountProfileRequest("Nguyễn Minh", "Quân", user.getEmail(), user.getPhone(), null),
                actor
        );
        assertNotNull(afterSelfEdit.profileUpdatedAt());
        assertEquals("SELF", afterSelfEdit.updatedByScope());
        assertEquals(userId, user.getUpdatedBy());
        verify(auditLogService).record(eq(userId), eq("USER"), isNull(), eq("USER_PROFILE_UPDATED"),
                eq("USER"), eq(userId.toString()), any());

        // Admin-originated modification marks ADMIN scope without leaking admin ID in AccountProfileResponse.
        UUID adminId = UUID.randomUUID();
        Instant adminActionAt = Instant.now().plusSeconds(10);
        user.markInfoUpdated(adminId, adminActionAt);
        AccountProfileResponse afterAdminAction = accountService.getProfile(userId);
        assertEquals(adminActionAt, afterAdminAction.profileUpdatedAt());
        assertEquals("ADMIN", afterAdminAction.updatedByScope());
    }

}

