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
                userRepository, userRoleRepository, challengeRepository,
                notificationService, auditLogService, passwordEncoder, sessionStore,
                null, "", "", false, true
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
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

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
        assertTrue(updated.phoneVerified());
        verify(notificationRepository).save(any(UserNotification.class));
    }

    @Test
    @DisplayName("OTP verification hashes OTP, rejects wrong attempts, and marks phoneVerified on valid 6-digit code")
    void otpVerificationWorkflowEnforcesHashAndMarksVerified() {
        user.setPhoneVerifiedAt(null);
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(challengeRepository.countByUserIdAndChannelAndCreatedAtAfter(eq(userId), eq("PHONE"), any()))
                .thenReturn(0L);
        UUID challengeId = UUID.randomUUID();
        when(challengeRepository.save(any(AccountVerificationChallenge.class))).thenAnswer(inv -> {
            AccountVerificationChallenge ch = inv.getArgument(0);
            try {
                var field = ch.getClass().getSuperclass().getDeclaredField("id");
                field.setAccessible(true);
                if (field.get(ch) == null) field.set(ch, challengeId);
            } catch (ReflectiveOperationException e) {
                throw new RuntimeException(e);
            }
            return ch;
        });

        AccountVerificationResponse challenge = accountService.requestVerificationChallenge(
                userId, new AccountVerificationRequest("PHONE", "0988776655")
        );
        assertNotNull(challenge.sandboxHintOtp());
        assertEquals(6, challenge.sandboxHintOtp().length());

        AccountVerificationChallenge stored = AccountVerificationChallenge.builder()
                .userId(userId)
                .channel("PHONE")
                .targetValue("0988776655")
                .otpSha256(CryptoHashUtils.sha256Hex(challenge.sandboxHintOtp()))
                .expiresAt(Instant.now().plusSeconds(300))
                .attempts(0)
                .build();

        when(challengeRepository.findByIdAndUserId(challengeId, userId)).thenReturn(Optional.of(stored));
        assertThrows(IllegalArgumentException.class,
                () -> accountService.verifyChallenge(userId, new AccountVerifyCodeRequest(challengeId, "000000"), actor));
        assertEquals(1, stored.getAttempts());

        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(userRoleRepository.findActiveByUserId(userId)).thenReturn(List.of());
        AccountProfileResponse verified = accountService.verifyChallenge(
                userId, new AccountVerifyCodeRequest(challengeId, challenge.sandboxHintOtp()), actor
        );
        assertTrue(verified.phoneVerified());
        assertNotNull(verified.phoneVerifiedAt());
    }

    @Test
    @DisplayName("Disables sandbox OTP disclosure when sandboxHintEnabled=false and external mail is absent")
    void rejectsOtpWhenSandboxDisabledAndSmtpNotConfigured() {
        AccountCenterService strictService = new AccountCenterService(
                userRepository, userRoleRepository, challengeRepository,
                notificationService, auditLogService, passwordEncoder, sessionStore,
                null, "", "", false, false
        );
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
        when(challengeRepository.countByUserIdAndChannelAndCreatedAtAfter(eq(userId), eq("PHONE"), any()))
                .thenReturn(0L);

        assertThrows(AppException.class, () -> strictService.requestVerificationChallenge(
                userId, new AccountVerificationRequest("PHONE", "0988776655")
        ));
    }

    @Test
    @DisplayName("Changing password revokes existing sessions and issues a new token when requested")
    void changePasswordRevokesSessionsAndRefreshesToken() {
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));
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
        when(userRepository.findById(userId)).thenReturn(Optional.of(user));

        notificationService.recordNotification(userId, "TICKET_QR", "Hold", "Body", UUID.randomUUID(), "BOOKINGS", false);
        verify(notificationRepository, never()).save(any());

        notificationService.recordNotification(userId, "SECURITY", "Security", "Alert", null, "SETTINGS", true);
        ArgumentCaptor<UserNotification> cap = ArgumentCaptor.forClass(UserNotification.class);
        verify(notificationRepository).save(cap.capture());
        assertEquals("SECURITY", cap.getValue().getCategory());
    }
}

