package com.yieldengine.service;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetup;
import com.yieldengine.entity.AccountVerificationChallenge;
import com.yieldengine.entity.User;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.OtpRejectedException;
import com.yieldengine.record.auth.PasswordResetChallengeResponse;
import com.yieldengine.record.auth.PasswordResetCompleteRequest;
import com.yieldengine.record.auth.PasswordResetRequest;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class PasswordResetServiceTest {
    @Mock UserRepository users;
    @Mock AccountVerificationChallengeRepository challenges;
    @Mock ReservationRepository reservations;
    @Mock ContactOtpDeliveryService delivery;
    @Mock PasswordEncoder passwordEncoder;
    @Mock SessionStorePort sessions;
    @Mock ContactVerificationService contacts;

    private final BCryptPasswordEncoder bcrypt = new BCryptPasswordEncoder(4);

    @Test
    void unknownAddressGetsSameGenericChallengeShapeWithoutSendingMail() {
        ContactVerificationService contactService = newContactService();
        when(delivery.available("EMAIL")).thenReturn(true);
        when(users.findByEmail("missing@example.test")).thenReturn(Optional.empty());

        var response = contactService.requestPasswordReset(" Missing@Example.test ");

        assertNotNull(response.challengeId());
        assertEquals(300, response.expiresInSeconds());
        verify(delivery, never()).send(anyString(), anyString(), anyString(), anyString());
        verify(challenges, never()).save(any());
    }

    @Test
    void unavailableEmailDeliveryStillReturnsTheGenericEnvelope() {
        ContactVerificationService contactService = newContactService();
        when(delivery.available("EMAIL")).thenReturn(false);

        var response = contactService.requestPasswordReset("owner@example.test");

        assertNotNull(response.challengeId());
        assertEquals(300, response.expiresInSeconds());
        verify(users, never()).findByEmail(anyString());
        verify(delivery, never()).send(anyString(), anyString(), anyString(), anyString());
    }

    @Test
    void activeAccountReceivesPurposeBoundEmailOtpAndSameResponseShape() {
        ContactVerificationService contactService = newContactService();
        User user = activeUser();
        when(delivery.available("EMAIL")).thenReturn(true);
        when(users.findByEmail("owner@example.test")).thenReturn(Optional.of(user));
        when(users.lockForContactVerification(user.getId())).thenReturn(Optional.of(user));
        when(challenges.findFirstByUserIdAndChannelOrderByCreatedAtDesc(user.getId(), "EMAIL"))
                .thenReturn(Optional.empty());
        when(challenges.save(any())).thenAnswer(call -> {
            AccountVerificationChallenge challenge = call.getArgument(0);
            if (challenge.getId() == null) challenge.setId(UUID.randomUUID());
            return challenge;
        });

        var response = contactService.requestPasswordReset("OWNER@example.test");

        assertNotNull(response.challengeId());
        assertEquals(300, response.expiresInSeconds());
        var saved = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(saved.capture());
        assertEquals("PASSWORD_RESET", saved.getValue().getPurpose());
        assertEquals("EMAIL", saved.getValue().getChannel());
        assertTrue(saved.getValue().isExternallyDelivered());
        assertTrue(bcrypt.matches(captureSentCode(), saved.getValue().getOtpSha256()));
        verify(delivery).send(eq("EMAIL"), eq("owner@example.test"), anyString(), eq("PASSWORD_RESET"));
    }

    @Test
    void resetCodeMustBeDeliveredPurposeBoundAndOneUse() {
        ContactVerificationService contactService = newContactService();
        User user = activeUser();
        UUID challengeId = UUID.randomUUID();
        AccountVerificationChallenge challenge = AccountVerificationChallenge.builder()
                .userId(user.getId()).purpose("PASSWORD_RESET").channel("EMAIL")
                .targetValue("owner@example.test").externallyDelivered(true)
                .otpSha256(bcrypt.encode("123456")).expiresAt(Instant.now().plusSeconds(300)).attempts(0).build();
        challenge.setId(challengeId);
        when(challenges.findOwnerIdByChallengeId(challengeId)).thenReturn(Optional.of(user.getId()));
        when(users.lockForContactVerification(user.getId())).thenReturn(Optional.of(user));
        when(challenges.lockByIdAndUserId(challengeId, user.getId())).thenReturn(Optional.of(challenge));
        when(challenges.save(challenge)).thenReturn(challenge);

        assertSame(user, contactService.consumePasswordResetChallenge(challengeId, "123456"));
        assertNotNull(challenge.getVerifiedAt());
        assertThrows(OtpRejectedException.class,
                () -> contactService.consumePasswordResetChallenge(challengeId, "123456"));
    }

    @Test
    void incorrectCodeCountsAttemptsAndExpiredCodeCannotResetPassword() {
        ContactVerificationService contactService = newContactService();
        User user = activeUser();
        UUID challengeId = UUID.randomUUID();
        AccountVerificationChallenge challenge = AccountVerificationChallenge.builder()
                .userId(user.getId()).purpose("PASSWORD_RESET").channel("EMAIL")
                .targetValue("owner@example.test").externallyDelivered(true)
                .otpSha256(bcrypt.encode("123456")).expiresAt(Instant.now().plusSeconds(300)).attempts(0).build();
        challenge.setId(challengeId);
        when(challenges.findOwnerIdByChallengeId(challengeId)).thenReturn(Optional.of(user.getId()));
        when(users.lockForContactVerification(user.getId())).thenReturn(Optional.of(user));
        when(challenges.lockByIdAndUserId(challengeId, user.getId())).thenReturn(Optional.of(challenge));
        when(challenges.save(challenge)).thenReturn(challenge);

        assertThrows(OtpRejectedException.class, () -> contactService.consumePasswordResetChallenge(challengeId, "000000"));
        assertEquals(1, challenge.getAttempts());
        assertNull(challenge.getVerifiedAt());

        challenge.setExpiresAt(Instant.now().minusSeconds(1));
        assertThrows(OtpRejectedException.class, () -> contactService.consumePasswordResetChallenge(challengeId, "123456"));
        assertEquals(1, challenge.getAttempts());
        assertNull(challenge.getVerifiedAt());
    }

    @Test
    void successfulResetChangesPasswordClearsLockAndRevokesSessions() {
        PasswordResetService service = new PasswordResetService(contacts, passwordEncoder, sessions);
        User user = activeUser();
        user.setPasswordHash("old-hash");
        user.setFailedLoginAttempts((short) 4);
        user.setLockedUntil(Instant.now().plusSeconds(600));
        when(contacts.consumePasswordResetChallenge(any(), eq("123456"))).thenReturn(user);
        when(passwordEncoder.encode("new-password-123")).thenReturn("new-hash");

        service.complete(new PasswordResetCompleteRequest(UUID.randomUUID(), "123456", "new-password-123"));

        assertEquals("new-hash", user.getPasswordHash());
        assertEquals((short) 0, user.getFailedLoginAttempts());
        assertNull(user.getLockedUntil());
        verify(sessions).revokeAllUserSessions(user.getId());
    }

    @Test
    void rejectedCodeDoesNotChangePasswordOrRevokeSessions() {
        PasswordResetService service = new PasswordResetService(contacts, passwordEncoder, sessions);
        when(contacts.consumePasswordResetChallenge(any(), anyString()))
                .thenThrow(new OtpRejectedException("The reset code is invalid or expired."));

        assertThrows(OtpRejectedException.class, () -> service.complete(
                new PasswordResetCompleteRequest(UUID.randomUUID(), "000000", "new-password-123")));

        verifyNoInteractions(passwordEncoder, sessions);
    }

    @Test
    void requestFacadePassesThroughGenericResponse() {
        PasswordResetService service = new PasswordResetService(contacts, passwordEncoder, sessions);
        var response = new PasswordResetChallengeResponse(UUID.randomUUID(), 300);
        when(contacts.requestPasswordReset("owner@example.test")).thenReturn(response);

        assertSame(response, service.request(new PasswordResetRequest("owner@example.test")));
    }

    @Test
    void sendsResetSpecificEmailSubjectAndInstructionsThroughSmtp() throws Exception {
        GreenMail smtp = new GreenMail(new ServerSetup(0, "127.0.0.1", ServerSetup.PROTOCOL_SMTP));
        smtp.start();
        try {
            JavaMailSenderImpl mail = new JavaMailSenderImpl();
            mail.setHost("127.0.0.1");
            mail.setPort(smtp.getSmtp().getPort());
            ContactOtpDeliveryService delivery = new ContactOtpDeliveryService(mail, "noreply@example.test", "", true,
                    "", "", "", "");

            delivery.send("EMAIL", "owner@example.test", "123456", "PASSWORD_RESET");

            assertTrue(smtp.waitForIncomingEmail(2000, 1));
            var message = smtp.getReceivedMessages()[0];
            assertTrue(message.getSubject().contains("Password reset code")
                    || message.getSubject().contains("Mã đặt lại mật khẩu"));
            assertTrue(emailText(message).contains("123456"));
            assertTrue(emailText(message).contains("ignore this email")
                    || emailText(message).contains("bỏ qua email này"));
        } finally {
            smtp.stop();
        }
    }

    private ContactVerificationService newContactService() {
        return new ContactVerificationService(users, challenges, reservations, delivery, bcrypt);
    }

    private static User activeUser() {
        User user = User.builder().email("owner@example.test").status("ACTIVE")
                .passwordHash("old-hash").failedLoginAttempts((short) 0).build();
        user.setId(UUID.randomUUID());
        return user;
    }

    private String captureSentCode() {
        var code = ArgumentCaptor.forClass(String.class);
        verify(delivery).send(eq("EMAIL"), eq("owner@example.test"), code.capture(), eq("PASSWORD_RESET"));
        return code.getValue();
    }
    private static String emailText(jakarta.mail.Part part) throws Exception {
        if (part.isMimeType("text/*")) return (String) part.getContent();
        if (part.getContent() instanceof jakarta.mail.Multipart multipart) {
            StringBuilder text = new StringBuilder();
            for (int i = 0; i < multipart.getCount(); i++) text.append(emailText(multipart.getBodyPart(i)));
            return text.toString();
        }
        return "";
    }

}
