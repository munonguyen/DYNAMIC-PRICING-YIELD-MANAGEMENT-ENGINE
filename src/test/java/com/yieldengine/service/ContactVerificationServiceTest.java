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
    void checkoutPhoneIsDeliveredHashedAndBoundWithoutVerifyingProfileEmail() {
        when(delivery.available("PHONE")).thenReturn(true);
        var result = service.requestCheckout(owner, reservationId, new CheckoutContactChallengeRequest("PHONE", "0912345678", "VN"));
        var code = ArgumentCaptor.forClass(String.class);
        verify(delivery).send(eq("PHONE"), eq("+84912345678"), code.capture());
        var stored = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(stored.capture());
        var challenge = stored.getValue();
        assertTrue(encoder.matches(code.getValue(), challenge.getOtpSha256()));
        assertTrue(challenge.isExternallyDelivered());
        assertEquals(reservationId, challenge.getReservationId());
        assertEquals("CHECKOUT", challenge.getPurpose());
        assertNull(user.getEmailVerifiedAt());
        assertNull(result.sandboxHintOtp());
    }

    @Test
    void rejectsEmailOtpAtCheckout() {
        assertThrows(BusinessConflictException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("EMAIL", "an@example.test", "VN")));
        verify(delivery, never()).send(any(), any(), any());
    }

    @Test
    void unavailableSmsFailsClosedWithoutReturningAnOtp() {
        assertThrows(AppException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("PHONE", "0912345678", "VN")));
        verify(challenges, never()).save(any());
    }

    @Test
    void failedSmsIsRecordedButCannotProduceTrustedProof() {
        when(delivery.available("PHONE")).thenReturn(true);
        doThrow(new OtpDeliveryException()).when(delivery).send(any(), any(), any());
        assertThrows(OtpDeliveryException.class, () -> service.requestCheckout(owner, reservationId,
                new CheckoutContactChallengeRequest("PHONE", "0912345678", "VN")));
        var stored = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(stored.capture());
        assertFalse(stored.getValue().isExternallyDelivered());
        assertTrue(stored.getValue().getExpiresAt().isBefore(Instant.now().plusSeconds(1)));
    }

    @Test
    void verifiedProfileEmailDoesNotReplaceTheReservationPhoneProof() {
        user.setEmailVerifiedAt(Instant.now());
        assertThrows(BusinessConflictException.class, () -> service.requireVerifiedContact(hold, owner,
                "Nguyen Van An", "+84912345678", "an@example.test"));
    }

    @Test
    void validPhoneProofPermitsCheckoutWithoutProfileEmailAndIgnoresClientRecipient() {
        var proof = AccountVerificationChallenge.builder().userId(owner).purpose("CHECKOUT").reservationId(reservationId)
                .channel("PHONE").targetValue("+84912345678").verifiedAt(Instant.now()).externallyDelivered(true).build();
        proof.setId(UUID.randomUUID());
        when(challenges.findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                eq(owner), eq("CHECKOUT"), eq(reservationId), eq("PHONE"), eq("+84912345678"), any()))
                .thenReturn(Optional.of(proof));
        var contact = service.requireVerifiedContact(hold, owner, "Nguyen Van An", "+84912345678", "unverified@attacker.test");
        assertEquals("+84912345678", contact.phone());
        assertNull(contact.email());
        assertEquals("PHONE", ((java.util.Map<?, ?>) hold.getPolicySnapshot().get("contactVerification")).get("channel"));
    }

    @Test
    void profilePhoneVerificationDoesNotDependOnEmail() {
        user.setPhone("+84912345678");
        when(delivery.available("PHONE")).thenReturn(true);
        service.requestProfile(owner, new AccountVerificationRequest("PHONE", "+84912345678"));
        verify(delivery).send(eq("PHONE"), eq("+84912345678"), anyString());
    }

    @Test
    void googleIdentityIsTrustedOnlyWhenServerProvenanceIsPresent() {
        user.setEmailVerifiedAt(Instant.now());
        assertFalse(service.trustedProfile(user, "EMAIL"));
        user.setEmailVerificationSource("GOOGLE_OIDC");
        assertTrue(service.trustedProfile(user, "EMAIL"));
    }
    @Test
    void bothVerifiedProfileContactsAllowCheckoutWithoutAnotherPhoneOtp() {
        user.setPhone("+84912345678");
        user.setEmailVerifiedAt(Instant.now());
        user.setPhoneVerifiedAt(Instant.now());
        when(challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                eq(owner), eq("PROFILE"), anyString(), anyString(), any())).thenReturn(true);
        var contact = service.requireVerifiedContact(hold, owner, "Nguyen Van An", "+84912345678", "an@example.test");
        assertEquals("an@example.test", contact.email());
        assertEquals("PROFILE", ((java.util.Map<?, ?>) hold.getPolicySnapshot().get("contactVerification")).get("source"));
        verify(delivery, never()).send(any(), any(), any());
        assertThrows(BusinessConflictException.class, () -> service.requireVerifiedContact(hold, owner,
                "Nguyen Van An", "+14155552671", "an@example.test"));
    }

    @Test
    void registrationEmailPreservesStoredPurposeAndPassesItToTheBrandedSender() {
        user.setStatus("PENDING_VERIFICATION");
        when(delivery.available("EMAIL")).thenReturn(true);
        service.requestRegistration(owner);
        verify(delivery).send(eq("EMAIL"), eq("an@example.test"), anyString(), eq("REGISTRATION"));
        verify(delivery, never()).send(anyString(), anyString(), anyString());
        var saved = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(saved.capture());
        assertEquals("REGISTRATION", saved.getValue().getPurpose());
        assertTrue(saved.getValue().isExternallyDelivered());
    }

    @Test
    void rejectedRegistrationEmailNeverCreatesTrustedDeliveryProof() {
        user.setStatus("PENDING_VERIFICATION");
        when(delivery.available("EMAIL")).thenReturn(true);
        doThrow(new OtpDeliveryException()).when(delivery)
                .send(eq("EMAIL"), eq("an@example.test"), anyString(), eq("REGISTRATION"));
        assertThrows(OtpDeliveryException.class, () -> service.requestRegistration(owner));
        var saved = ArgumentCaptor.forClass(AccountVerificationChallenge.class);
        verify(challenges, times(2)).save(saved.capture());
        assertFalse(saved.getValue().isExternallyDelivered());
        assertTrue(saved.getValue().getExpiresAt().isBefore(Instant.now().plusSeconds(1)));
    }

}
