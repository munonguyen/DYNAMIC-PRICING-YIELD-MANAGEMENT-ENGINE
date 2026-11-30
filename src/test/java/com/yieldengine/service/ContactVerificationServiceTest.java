package com.yieldengine.service;

import com.yieldengine.entity.*;
import com.yieldengine.exception.*;
import com.yieldengine.record.account.*;
import com.yieldengine.repository.*;
import com.yieldengine.utils.ContactDetailsValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ContactVerificationServiceTest {
    @Mock UserRepository users;
    @Mock AccountVerificationChallengeRepository challenges;
    @Mock ReservationRepository reservations;
    @Mock ContactOtpDeliveryService delivery;
    final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);
    ContactVerificationService service;
    UUID owner = UUID.randomUUID(), reservationId = UUID.randomUUID();
    User user;
    Reservation hold;

    @BeforeEach
    void setup() {
        service = new ContactVerificationService(users, challenges, reservations, delivery, encoder);
        user = User.builder().firstName("Nguyễn").lastName("Văn An").email("an@example.test").phone("+84912345678").build();
        user.setId(owner);
        hold = Reservation.builder().id(new ReservationId(reservationId, Instant.now().plusSeconds(3600)))
                .userId(owner).status("HELD").holdExpiresAt(Instant.now().plusSeconds(600)).policySnapshot(new HashMap<>()).build();
        lenient().when(users.findById(owner)).thenReturn(Optional.of(user));
        lenient().when(users.lockForContactVerification(owner)).thenReturn(Optional.of(user));
        lenient().when(reservations.lockByReservationId(reservationId)).thenReturn(Optional.of(hold));
        lenient().when(challenges.save(any())).thenAnswer(call -> {
            AccountVerificationChallenge value = call.getArgument(0);
            if (value.getId() == null) value.setId(UUID.randomUUID());
            return value;
        });
    }

    @ParameterizedTest
    @CsvSource({"0912 345 678,VN,+84912345678", "+1 415 555 2671,US,+14155552671", "07400 123456,GB,+447400123456", "8123 4567,SG,+6581234567"})
    void normalizesValidInternationalPhones(String raw, String country, String expected) {
        assertEquals(expected, ContactDetailsValidator.phone(raw, country));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "123", "0000000000", "+84912345678abc", "+84912345678 ext 1", "0912345678+", "+12345678901234567890"})
    void rejectsInvalidOrPartiallyParsedPhoneNumbers(String raw) {
        assertThrows(IllegalArgumentException.class, () -> ContactDetailsValidator.phone(raw, "VN"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "Nam", "Nguyễn 123", "<script> Van", "A_ B", "\u0301 \u0302"})
    void requiresAFullNameWithValidUnicodeWords(String raw) {
        assertThrows(IllegalArgumentException.class, () -> ContactDetailsValidator.fullName(raw));
    }

    @Test
    void acceptsNamesWithDiacriticsApostrophesAndHyphens() {
        assertEquals("Nguyễn Văn An", ContactDetailsValidator.fullName("  Nguyễn  Văn\u00a0An "));
        assertEquals("Anne-Marie O’Neill", ContactDetailsValidator.fullName("Anne-Marie O’Neill"));
        assertEquals("王 小明", ContactDetailsValidator.fullName("王 小明"));
    }

    @Test
    void checkoutOtpIsDeliveredHashedAndBoundToTheReservationWithoutChangingProfile() {
        when(delivery.available("EMAIL")).thenReturn(true);
        var response = service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", " Other@Example.test ", null));
        var rawCode = ArgumentCaptor.forClass(String.class);
        verify(delivery).send(eq("EMAIL"), eq("other@example.test"), rawCode.capture());
        assertTrue(rawCode.getValue().matches("[0-9]{6}"));
        var stored = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(stored.capture());
        var challenge = stored.getValue();
        assertNotEquals(rawCode.getValue(), challenge.getOtpSha256());
        assertTrue(encoder.matches(rawCode.getValue(), challenge.getOtpSha256()));
        assertTrue(challenge.isExternallyDelivered());
        assertEquals(reservationId, challenge.getReservationId());
        assertEquals(owner, challenge.getUserId());
        assertEquals("CHECKOUT", challenge.getPurpose());
        assertEquals("an@example.test", user.getEmail());
        assertNull(response.sandboxHintOtp());
        assertTrue(response.deliveredViaExternalChannel());
        verify(users, never()).save(any());
        verify(challenges).expireOutstanding(eq(owner), eq("EMAIL"), any());
    }

    @Test
    void unavailableSmsNeverReturnsASandboxCode() {
        assertThrows(AppException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("PHONE", "0912345678", "VN")));
        verify(challenges, never()).save(any());
        verify(delivery, never()).send(any(), any(), any());
    }

    @Test
    void failedDeliveryKeepsANonUsableChallengeForRateLimiting() {
        when(delivery.available("EMAIL")).thenReturn(true);
        doThrow(new OtpDeliveryException()).when(delivery).send(any(), any(), any());
        assertThrows(OtpDeliveryException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "an@example.test", null)));
        var stored = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(stored.capture());
        assertFalse(stored.getValue().isExternallyDelivered());
        assertTrue(stored.getValue().getExpiresAt().isBefore(Instant.now().plusSeconds(1)));
    }

    @Test
    void resendCooldownIsEnforcedBeforeDelivery() {
        when(delivery.available("EMAIL")).thenReturn(true);
        var previous = AccountVerificationChallenge.builder().build();
        previous.setCreatedAt(Instant.now());
        when(challenges.findFirstByUserIdAndChannelOrderByCreatedAtDesc(owner, "EMAIL")).thenReturn(Optional.of(previous));
        assertThrows(BusinessConflictException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "an@example.test", null)));
        verify(delivery, never()).send(any(), any(), any());
    }

    @Test
    void rateLimitCannotBeResetByChangingTargetOrChannel() {
        when(delivery.available("EMAIL")).thenReturn(true);
        when(challenges.countByUserIdAndCreatedAtAfter(eq(owner), any())).thenReturn(5L);
        assertThrows(BusinessConflictException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "another@example.test", null)));
        verify(delivery, never()).send(any(), any(), any());
    }

    @Test
    void fiveWrongCodesRemainCountedAndCorrectCodeIsBlockedAfterTheLimit() {
        var challenge = issuedChallenge("EMAIL", "an@example.test");
        for (int attempt = 0; attempt < 5; attempt++) {
            assertThrows(OtpRejectedException.class, () -> service.verifyCheckout(owner, reservationId,
                    new AccountVerifyCodeRequest(challenge.getId(), "000000")));
        }
        assertEquals(5, challenge.getAttempts());
        assertThrows(OtpRejectedException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
        assertNull(challenge.getVerifiedAt());
    }

    @Test
    void otpCanBeUsedOnlyOnceAndDoesNotVerifyTheOtherChannel() {
        var challenge = issuedChallenge("EMAIL", "other@example.test");
        var proof = service.verifyCheckout(owner, reservationId, new AccountVerifyCodeRequest(challenge.getId(), "123456"));
        assertEquals("EMAIL", proof.channel());
        assertEquals("other@example.test", proof.targetValue());
        assertNotNull(proof.verifiedAt());
        assertTrue(proof.validUntil().isAfter(proof.verifiedAt()));
        assertNull(user.getPhoneVerifiedAt());
        assertNull(user.getEmailVerifiedAt());
        assertThrows(BusinessConflictException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
    }

    @Test
    void expiredSandboxOrCrossPurposeOtpNeverProducesAProof() {
        var challenge = issuedChallenge("EMAIL", "an@example.test");
        challenge.setExpiresAt(Instant.now().minusSeconds(1));
        assertThrows(OtpRejectedException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
        challenge.setExpiresAt(Instant.now().plusSeconds(300));
        challenge.setExternallyDelivered(false);
        assertThrows(BusinessConflictException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
        challenge.setExternallyDelivered(true);
        challenge.setPurpose("PROFILE");
        assertThrows(ForbiddenAccessException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
        challenge.setPurpose("CHECKOUT");
        challenge.setReservationId(UUID.randomUUID());
        assertThrows(ForbiddenAccessException.class, () -> service.verifyCheckout(owner, reservationId,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));
        assertNull(challenge.getVerifiedAt());
    }

    @Test
    void oneVerifiedEmailAllowsCheckoutWithAnUnverifiedPhoneAndStoresEvidence() {
        var proof = issuedChallenge("EMAIL", "other@example.test");
        proof.setVerifiedAt(Instant.now());
        when(challenges.findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                eq(owner), eq("CHECKOUT"), eq(reservationId), eq("EMAIL"), eq("other@example.test"), any()))
                .thenReturn(Optional.of(proof));
        var contact = service.requireVerifiedContact(hold, owner, " Nguyen Van An ", "0912 345 678", "Other@Example.test");
        assertEquals("+84912345678", contact.phone());
        assertEquals("other@example.test", contact.email());
        assertEquals("Nguyen Van An", contact.fullName());
        Map<?, ?> evidence = (Map<?, ?>) hold.getPolicySnapshot().get("contactVerification");
        assertEquals("EMAIL", evidence.get("channel"));
        assertEquals("CHECKOUT", evidence.get("source"));
        verify(reservations).save(hold);
        verify(users, never()).save(any());
    }

    @Test
    void verifiedPhoneCannotReplaceRequiredEmailVerification() {
        var proof = issuedChallenge("PHONE", "+14155552671");
        proof.setVerifiedAt(Instant.now());
        lenient().when(challenges.findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                eq(owner), eq("CHECKOUT"), eq(reservationId), eq("PHONE"), eq("+14155552671"), any()))
                .thenReturn(Optional.of(proof));
        var error = assertThrows(BusinessConflictException.class, () -> service.requireVerifiedContact(hold, owner,
                "Anne Marie", "+14155552671", "unverified@example.test"));
        assertEquals("EMAIL_VERIFICATION_REQUIRED", error.getErrorCode());
        verify(reservations, never()).save(any());
    }

    @Test
    void phoneOtpCannotBeRequestedBeforeProfileEmailIsVerified() {
        var error = assertThrows(BusinessConflictException.class, () -> service.requestProfile(owner,
                new AccountVerificationRequest("PHONE", user.getPhone())));
        assertEquals("EMAIL_VERIFICATION_REQUIRED", error.getErrorCode());
        verify(delivery, never()).send(any(), any(), any());
        verify(challenges, never()).save(any());
    }

    @Test
    void unavailableEmailOtpDoesNotSuggestUsingPhoneInstead() {
        when(delivery.available("EMAIL")).thenReturn(false);
        var error = assertThrows(AppException.class, () -> service.requestProfile(owner,
                new AccountVerificationRequest("EMAIL", user.getEmail())));
        assertEquals("OTP_CHANNEL_UNAVAILABLE", error.getErrorCode());
        assertEquals("Kênh email chưa sẵn sàng. Vui lòng thử lại sau khi kênh được cấu hình.", error.getMessage());
        verify(delivery, never()).send(any(), any(), any());
    }

    @Test
    void checkoutPhoneOtpCannotBeRequestedBeforeProfileEmailIsVerified() {
        var error = assertThrows(BusinessConflictException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("PHONE", "+14155552671", "US")));
        assertEquals("EMAIL_VERIFICATION_REQUIRED", error.getErrorCode());
        verify(delivery, never()).send(any(), any(), any());
        verify(challenges, never()).save(any());
    }

    @Test
    void profilePhoneOtpCanBeRequestedAfterRealEmailVerification() {
        user.setEmailVerifiedAt(Instant.now());
        when(challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                owner, "PROFILE", "EMAIL", user.getEmail(), user.getEmailVerifiedAt())).thenReturn(true);
        when(delivery.available("PHONE")).thenReturn(true);

        var response = service.requestProfile(owner, new AccountVerificationRequest("PHONE", user.getPhone()));

        assertEquals("PHONE", response.channel());
        verify(delivery).send(eq("PHONE"), eq("+84912345678"), matches("[0-9]{6}"));
    }

    @Test
    void profilePhoneChallengeCannotBeVerifiedIfEmailIsNoLongerVerified() {
        var challenge = AccountVerificationChallenge.builder().userId(owner).purpose("PROFILE").channel("PHONE")
                .targetValue("+84912345678").externallyDelivered(true).otpSha256(encoder.encode("123456"))
                .expiresAt(Instant.now().plusSeconds(300)).build();
        challenge.setId(UUID.randomUUID());
        when(challenges.lockByIdAndUserId(challenge.getId(), owner)).thenReturn(Optional.of(challenge));

        var error = assertThrows(BusinessConflictException.class, () -> service.verifyProfile(owner,
                new AccountVerifyCodeRequest(challenge.getId(), "123456")));

        assertEquals("EMAIL_VERIFICATION_REQUIRED", error.getErrorCode());
        verify(users, never()).save(any());
    }

    @Test
    void profileVerificationIsReusableOnlyForTheSameCurrentTargetAndRealDelivery() {
        user.setEmailVerifiedAt(Instant.now());
        assertThrows(BusinessConflictException.class, () -> service.requireVerifiedContact(hold, owner,
                "Nguyen Van An", "0912345678", user.getEmail()));
        when(challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                owner, "PROFILE", "EMAIL", user.getEmail(), user.getEmailVerifiedAt())).thenReturn(true);
        assertEquals(user.getEmail(), service.requireVerifiedContact(hold, owner,
                "Nguyen Van An", "0912345678", user.getEmail()).email());
        assertThrows(BusinessConflictException.class, () -> service.requireVerifiedContact(hold, owner,
                "Nguyen Van An", "0912345678", "changed@example.test"));
    }

    @Test
    void rejectsOtherOwnersAndExpiredHoldsBeforeSendingOtp() {
        hold.setUserId(UUID.randomUUID());
        assertThrows(ForbiddenAccessException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "an@example.test", null)));
        hold.setUserId(owner);
        hold.setHoldExpiresAt(Instant.now().minusSeconds(1));
        assertThrows(BusinessConflictException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "an@example.test", null)));
        verifyNoInteractions(delivery);
    }

    private AccountVerificationChallenge issuedChallenge(String channel, String target) {
        var challenge = AccountVerificationChallenge.builder().userId(owner).purpose("CHECKOUT").reservationId(reservationId)
                .channel(channel).targetValue(target).externallyDelivered(true).otpSha256(encoder.encode("123456"))
                .expiresAt(Instant.now().plusSeconds(300)).build();
        challenge.setId(UUID.randomUUID());
        lenient().when(challenges.lockByIdAndUserId(challenge.getId(), owner)).thenReturn(Optional.of(challenge));
        return challenge;
    }
}
