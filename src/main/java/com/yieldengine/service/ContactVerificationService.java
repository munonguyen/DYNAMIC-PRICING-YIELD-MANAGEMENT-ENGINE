package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.AccountVerificationChallenge;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.User;
import com.yieldengine.exception.*;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.*;
import com.yieldengine.record.auth.PasswordResetChallengeResponse;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.utils.ContactDetailsValidator;
import com.yieldengine.service.eotp.EotpPhoneService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** Real-delivery contact ownership, shared by profile and reservation-bound checkout OTPs. */
@Service
public class ContactVerificationService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long OTP_SECONDS = 300;
    private static final long GRANT_SECONDS = 1800;
    private final UserRepository users;
    private final AccountVerificationChallengeRepository challenges;
    private final ReservationRepository reservations;
    private final ContactOtpDeliveryService delivery;
    private final PasswordEncoder encoder;
    private final EotpPhoneService eotp;
    private ObjectProvider<ContactVerificationService> self;
    @Autowired void self(ObjectProvider<ContactVerificationService> self) { this.self=self; }
    private ContactVerificationService proxy() { return self==null ? this : self.getObject(); }

    @Autowired
    public ContactVerificationService(UserRepository users, AccountVerificationChallengeRepository challenges,
            ReservationRepository reservations, ContactOtpDeliveryService delivery, PasswordEncoder encoder,
            EotpPhoneService eotp) {
        this.users=users;this.challenges=challenges;this.reservations=reservations;
        this.delivery=delivery;this.encoder=encoder;this.eotp=eotp;
    }
    /** Compatibility for standalone legacy/email tests. Spring uses the managed-provider constructor. */
    public ContactVerificationService(UserRepository users, AccountVerificationChallengeRepository challenges,
            ReservationRepository reservations, ContactOtpDeliveryService delivery, PasswordEncoder encoder) {
        this(users,challenges,reservations,delivery,encoder,null);
    }
    private boolean channelAvailable(String channel) {
        return "PHONE".equals(channel) && eotp!=null && eotp.selected() ? eotp.available() : delivery.available(channel);
    }

    public record NormalizedContact(String fullName, String phone, String email) { }

    @Transactional(readOnly = true)
    public CheckoutContactProfile checkoutProfile(UUID userId) {
        User user = requireUser(userId);
        String phone = user.getPhone();
        try { if (phone != null && !phone.isBlank()) phone = ContactDetailsValidator.phone(phone, "VN"); }
        catch (IllegalArgumentException ignored) { /* Let the customer correct a legacy invalid phone. */ }
        return new CheckoutContactProfile((user.getFirstName() + " " + user.getLastName()).strip(), phone,
                user.getEmail(), trustedProfile(user, "PHONE"), trustedProfile(user, "EMAIL"),
                channelAvailable("PHONE"), delivery.available("EMAIL"));
    }

    public boolean trustedProfile(User user, String channel) {
        Instant verified = "EMAIL".equals(channel) ? user.getEmailVerifiedAt() : user.getPhoneVerifiedAt();
        if (verified == null) return false;
        try {
            String target = target(channel, "EMAIL".equals(channel) ? user.getEmail() : user.getPhone(), "VN");
            if ("EMAIL".equals(channel) && "GOOGLE_OIDC".equals(user.getEmailVerificationSource())) return true;
            boolean profileProof = challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                    user.getId(), "PROFILE", channel, target, verified);
            return profileProof || ("EMAIL".equals(channel)
                    && challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                            user.getId(), "REGISTRATION", channel, target, verified));
        } catch (IllegalArgumentException exception) { return false; }
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AccountVerificationResponse requestProfile(UUID userId, AccountVerificationRequest request) {
        if ("PHONE".equals(request.channel()) && eotp!=null && eotp.selected())
            return eotp.request(userId,null,request.targetValue(),"VN",request.deliveryChannel());
        if (request.deliveryChannel()!=null && (!"PHONE".equals(request.channel()) || !"sms".equals(request.deliveryChannel())))
            throw new IllegalArgumentException("Requested OTP delivery channel is unavailable");
        return proxy().requestProfileLegacy(userId,request);
    }
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public User verifyProfile(UUID userId, AccountVerifyCodeRequest request) {
        if(eotp!=null && eotp.owns(request.challengeId())) {
            eotp.verify(userId,null,request);
            return requireUser(userId);
        }
        return proxy().verifyProfileLegacy(userId,request);
    }
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AccountVerificationResponse requestCheckout(UUID userId, UUID reservationId, CheckoutContactChallengeRequest request) {
        if("PHONE".equals(request.channel()) && eotp!=null && eotp.selected())
            return eotp.request(userId,reservationId,request.targetValue(),request.phoneCountry(),request.deliveryChannel());
        if (request.deliveryChannel()!=null && !"sms".equals(request.deliveryChannel()))
            throw new IllegalArgumentException("Requested OTP delivery channel is unavailable");
        return proxy().requestCheckoutLegacy(userId,reservationId,request);
    }
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public VerifiedCheckoutContact verifyCheckout(UUID userId, UUID reservationId, AccountVerifyCodeRequest request) {
        if(eotp!=null && eotp.owns(request.challengeId()))return eotp.verify(userId,reservationId,request);
        return proxy().verifyCheckoutLegacy(userId,reservationId,request);
    }

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse requestProfileLegacy(UUID userId, AccountVerificationRequest request) {
        User user = lockedUser(userId);
        String channel = channel(request.channel());
        String saved = "EMAIL".equals(channel) ? user.getEmail() : user.getPhone();
        String normalized = target(channel, request.targetValue() == null || request.targetValue().isBlank()
                ? saved : request.targetValue(), "VN");
        if (!normalized.equals(target(channel, saved, "VN"))) {
            throw new IllegalArgumentException(Messages.get("contact_verify.save_profile_before_otp"));
        }
        return issue(userId, "PROFILE", null, channel, normalized);
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public User verifyProfileLegacy(UUID userId, AccountVerifyCodeRequest request) {
        User user = lockedUser(userId);
        AccountVerificationChallenge challenge = checkCode(userId, "PROFILE", null, request);
        String saved = "EMAIL".equals(challenge.getChannel()) ? user.getEmail() : user.getPhone();
        if (!challenge.getTargetValue().equals(target(challenge.getChannel(), saved, "VN"))) {
            throw new BusinessConflictException(Messages.get("contact_verify.profile_changed"));
        }
        if ("EMAIL".equals(challenge.getChannel())) {
            user.setEmailVerifiedAt(challenge.getVerifiedAt());
            user.setEmailVerificationSource("EMAIL_OTP");
        }
        else {
            user.setPhone(challenge.getTargetValue());
            user.setPhoneVerifiedAt(challenge.getVerifiedAt());
        }
        user.markInfoUpdated(user.getId(), challenge.getVerifiedAt());
        return users.save(user);
    }

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse requestCheckoutLegacy(UUID userId, UUID reservationId, CheckoutContactChallengeRequest request) {
        requireActiveHold(reservationId, userId);
        User user = lockedUser(userId); // Serialize per-user rate limits across both channels/purposes.
        String channel = channel(request.channel());
        if (!"PHONE".equals(channel)) {
            throw new BusinessConflictException(ErrorCode.CHECKOUT_PHONE_REQUIRED, Messages.get("contact_verify.checkout_phone_only"));
        }
        return issue(userId, "CHECKOUT", reservationId, channel, target(channel, request.targetValue(), request.phoneCountry()));
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public VerifiedCheckoutContact verifyCheckoutLegacy(UUID userId, UUID reservationId, AccountVerifyCodeRequest request) {
        requireActiveHold(reservationId, userId);
        User user = lockedUser(userId);
        AccountVerificationChallenge challenge = checkCode(userId, "CHECKOUT", reservationId, request);
        if (!"PHONE".equals(challenge.getChannel())) {
            throw new BusinessConflictException(ErrorCode.CHECKOUT_PHONE_REQUIRED, Messages.get("contact_verify.checkout_phone_only"));
        }
        requireActiveHold(reservationId, userId); // Recheck after a remote provider consumes the OTP.
        return grant(challenge);
    }

    @Transactional
    public VerifiedCheckoutContact checkoutGrant(UUID userId, UUID reservationId) {
        Reservation reservation = reservations.lockByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("booking.not_found")));
        BookingOrchestratorService.requireOwner(reservation, userId);
        return challenges.findFirstByUserIdAndPurposeAndReservationIdAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                userId, "CHECKOUT", reservationId, Instant.now().minusSeconds(GRANT_SECONDS))
                .filter(challenge -> "PHONE".equals(challenge.getChannel())).map(this::grant).orElse(null);
    }

    /** Reuse both verified profile contacts, otherwise require a fresh reservation-bound PHONE OTP. */
    @Transactional
    public NormalizedContact requireVerifiedContact(Reservation reservation, UUID owner,
                                                     String name, String rawPhone, String ignoredClientEmail) {
        BookingOrchestratorService.requireOwner(reservation, owner);
        String fullName = ContactDetailsValidator.fullName(name);
        String phone = ContactDetailsValidator.phone(rawPhone, "VN");
        User user = lockedUser(owner);
        boolean profileProof = trustedProfile(user, "EMAIL") && trustedProfile(user, "PHONE")
                && phone.equals(target("PHONE", user.getPhone(), "VN"));
        var proof = challenges.findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                owner, "CHECKOUT", reservation.getReservationId(), "PHONE", phone, Instant.now().minusSeconds(GRANT_SECONDS));
        Map<String, Object> previousPolicy = reservation.getPolicySnapshot() == null ? Map.of() : reservation.getPolicySnapshot();
        Object previous = previousPolicy.get("contactVerification");
        // A confirmed order can retain its own established proof for later balance payments.
        boolean confirmedProof = List.of("CONFIRMED", "COMPLETED").contains(reservation.getStatus())
                && previous instanceof Map<?, ?> evidence && "PHONE".equals(evidence.get("channel"))
                && List.of("PROFILE", "CHECKOUT").contains(evidence.get("source"))
                && phone.equals(evidence.get("targetValue")) && evidence.get("verifiedAt") != null;
        if (!profileProof && proof.isEmpty() && !confirmedProof) {
            throw new BusinessConflictException(ErrorCode.PHONE_VERIFICATION_REQUIRED, Messages.get("contact_verify.phone_required_for_booking"));
        }
        Map<String, Object> policy = new HashMap<>(previousPolicy);
        if (profileProof) {
            Map<String, Object> evidence = new HashMap<>();
            evidence.put("channel", "PHONE");
            evidence.put("targetValue", phone);
            evidence.put("source", "PROFILE");
            evidence.put("verifiedAt", user.getPhoneVerifiedAt().toString());
            evidence.put("emailTarget", target("EMAIL", user.getEmail(), "VN"));
            evidence.put("emailVerifiedAt", user.getEmailVerifiedAt().toString());
            policy.put("contactVerification", evidence);
        } else if (proof.isPresent()) {
            var verified = proof.get();
            Map<String, Object> evidence = new HashMap<>();
            evidence.put("channel", "PHONE");
            evidence.put("targetValue", phone);
            evidence.put("source", "CHECKOUT");
            evidence.put("verifiedAt", verified.getVerifiedAt().toString());
            evidence.put("challengeId", verified.getId().toString());
            policy.put("contactVerification", evidence);
        }
        // Never send a ticket to an arbitrary/unverified email posted by a checkout client.
        String receiptEmail = trustedProfile(user, "EMAIL") ? target("EMAIL", user.getEmail(), "VN") : null;
        if (receiptEmail != null) {
            policy.put("receiptEmail", receiptEmail);
        } else {
            policy.remove("receiptEmail");
        }
        reservation.setPolicySnapshot(policy);
        reservations.save(reservation);
        return new NormalizedContact(fullName, phone, receiptEmail);
    }

    @Transactional
    public void invalidateProfileChallenges(UUID userId, String channel) {
        challenges.expireOutstanding(userId, channel(channel), Instant.now());
    }

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse requestRegistration(UUID userId) {
        User user = lockedUser(userId);
        if (!"PENDING_VERIFICATION".equals(user.getStatus())) {
            throw new BusinessConflictException(ErrorCode.AUTH_EMAIL_ALREADY_VERIFIED, Messages.get("auth.email_already_verified"));
        }
        return issue(userId, "REGISTRATION", null, "EMAIL", target("EMAIL", user.getEmail(), "VN"));
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public User verifyRegistration(AccountVerifyCodeRequest request) {
        var existing = challenges.findById(request.challengeId())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("contact_verify.challenge_not_found")));
        User user = lockedUser(existing.getUserId());
        if (!"PENDING_VERIFICATION".equals(user.getStatus()) || !"EMAIL".equals(existing.getChannel())) {
            throw new BusinessConflictException(ErrorCode.AUTH_EMAIL_ALREADY_VERIFIED, Messages.get("auth.email_already_verified"));
        }
        var challenge = checkCode(user.getId(), "REGISTRATION", null, request);
        if (!challenge.getTargetValue().equals(target("EMAIL", user.getEmail(), "VN"))) {
            throw new BusinessConflictException(Messages.get("contact_verify.profile_changed"));
        }
        user.setEmailVerifiedAt(challenge.getVerifiedAt());
        user.setEmailVerificationSource("EMAIL_OTP");
        user.setStatus("ACTIVE");
        user.markInfoUpdated(user.getId(), challenge.getVerifiedAt());
        return users.save(user);
    }

    /** Always returns the same response shape and status for known and unknown email addresses. */
    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public PasswordResetChallengeResponse requestPasswordReset(String rawEmail) {
        UUID requestId = UuidV7.next();
        if (!delivery.available("EMAIL")) {
            return new PasswordResetChallengeResponse(requestId, (int) OTP_SECONDS);
        }

        String email = target("EMAIL", rawEmail, "VN");
        User candidate = users.findByEmail(email).orElse(null);
        if (candidate == null || !"ACTIVE".equals(candidate.getStatus())) {
            return new PasswordResetChallengeResponse(requestId, (int) OTP_SECONDS);
        }

        User user = lockedUser(candidate.getId());
        if (!"ACTIVE".equals(user.getStatus())
                || !email.equals(target("EMAIL", user.getEmail(), "VN"))) {
            return new PasswordResetChallengeResponse(requestId, (int) OTP_SECONDS);
        }
        try {
            AccountVerificationResponse issued = issue(user.getId(), "PASSWORD_RESET", null, "EMAIL", email);
            requestId = issued.challengeId();
        } catch (BusinessConflictException | OtpDeliveryException ignored) {
            // Keep the public response indistinguishable when delivery is throttled or unavailable.
        }
        return new PasswordResetChallengeResponse(requestId, (int) OTP_SECONDS);
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public User consumePasswordResetChallenge(UUID challengeId, String otpCode) {
        // Do not load the challenge entity before the user lock: a concurrent reset could leave
        // its pre-lock verifiedAt/attempts cached in this transaction's persistence context.
        UUID owner = challenges.findOwnerIdByChallengeId(challengeId)
                .orElseThrow(this::invalidPasswordReset);
        try {
            User user = lockedUser(owner);
            AccountVerificationChallenge candidate = challenges.lockByIdAndUserId(challengeId, owner)
                    .orElseThrow(this::invalidPasswordReset);
            if (!"ACTIVE".equals(user.getStatus()) || !"PASSWORD_RESET".equals(candidate.getPurpose())
                    || !"EMAIL".equals(candidate.getChannel()) || candidate.getReservationId() != null
                    || !candidate.getTargetValue().equals(target("EMAIL", user.getEmail(), "VN"))) {
                throw invalidPasswordReset();
            }
            checkCode(owner, "PASSWORD_RESET", null, new AccountVerifyCodeRequest(challengeId, otpCode));
            return user;
        } catch (OtpRejectedException | BusinessConflictException | ForbiddenAccessException | ResourceNotFoundException rejected) {
            // The public completion response must not reveal whether a request UUID was real.
            // Preserve OtpRejectedException so failed-attempt counters still commit.
            throw invalidPasswordReset();
        }
    }

    private OtpRejectedException invalidPasswordReset() {
        return new OtpRejectedException(Messages.get("contact_verify.wrong_otp"));
    }

    private AccountVerificationResponse issue(UUID owner, String purpose, UUID reservationId, String channel, String target) {
        if (!channelAvailable(channel)) {
            throw new AppException(ErrorCode.OTP_CHANNEL_UNAVAILABLE,
                    Messages.get("EMAIL".equals(channel) ? "contact_verify.channel_unavailable.email" : "contact_verify.channel_unavailable.sms"));
        }
        Instant now = Instant.now();
        challenges.lockDeliveryTarget(channel + ":" + target);
        if (challenges.countByUserIdAndCreatedAtAfter(owner, now.minusSeconds(900)) >= 5
                || challenges.countByChannelAndTargetValueAndCreatedAtAfter(channel, target, now.minusSeconds(900)) >= 5) {
            throw new BusinessConflictException(Messages.get("contact_verify.rate_limited_15m"));
        }
        challenges.findFirstByUserIdAndChannelOrderByCreatedAtDesc(owner, channel).ifPresent(last -> {
            if (last.getCreatedAt() != null && last.getCreatedAt().plusSeconds(60).isAfter(now)) {
                throw new BusinessConflictException(Messages.get("contact_verify.cooldown_60s"));
            }
        });
        challenges.expireOutstanding(owner, channel, now);
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
        AccountVerificationChallenge challenge = challenges.save(AccountVerificationChallenge.builder()
                .userId(owner).purpose(purpose).reservationId(reservationId).channel(channel).targetValue(target)
                .otpSha256(encoder.encode(code)).expiresAt(now.plusSeconds(OTP_SECONDS)).attempts(0).build());
        try {
            if ("PASSWORD_RESET".equals(purpose) || "REGISTRATION".equals(purpose)
                    || "REGISTRATION_EMAIL".equals(purpose)) {
                delivery.send(channel, target, code, purpose);
            } else {
                delivery.send(channel, target, code);
            }
            challenge.setExternallyDelivered(true);
        } catch (OtpDeliveryException exception) {
            challenge.setExpiresAt(now);
            challenges.save(challenge);
            throw exception;
        }
        challenges.save(challenge);
        int remainingSeconds = (int) Math.max(0, Duration.between(Instant.now(), challenge.getExpiresAt()).getSeconds());
        String maskedTarget = mask(channel, target);
        return new AccountVerificationResponse(challenge.getId(), channel, maskedTarget, remainingSeconds,
                true, Messages.get("contact_verify.otp_sent", maskedTarget), null);
    }

    private AccountVerificationChallenge checkCode(UUID owner, String purpose, UUID reservationId, AccountVerifyCodeRequest request) {
        AccountVerificationChallenge challenge = challenges.lockByIdAndUserId(request.challengeId(), owner)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("contact_verify.challenge_not_found")));
        if (!purpose.equals(challenge.getPurpose()) || !Objects.equals(reservationId, challenge.getReservationId())) {
            throw new ForbiddenAccessException(Messages.get("contact_verify.challenge_mismatch"));
        }
        if (!challenge.isExternallyDelivered()) throw new BusinessConflictException(Messages.get("contact_verify.not_delivered"));
        if (challenge.getVerifiedAt() != null) throw new BusinessConflictException(Messages.get("contact_verify.already_used"));
        if (!challenge.getExpiresAt().isAfter(Instant.now())) throw new OtpRejectedException(Messages.get("contact_verify.expired"));
        if (challenge.getAttempts() >= 5) throw new OtpRejectedException(Messages.get("contact_verify.too_many_attempts"));
        challenge.setAttempts(challenge.getAttempts() + 1);
        if (request.otpCode() == null || !request.otpCode().matches("[0-9]{6}")
                || !encoder.matches(request.otpCode(), challenge.getOtpSha256())) {
            challenges.save(challenge);
            throw new OtpRejectedException(Messages.get("contact_verify.wrong_otp"));
        }
        challenge.setVerifiedAt(Instant.now());
        challenges.save(challenge);
        return challenge;
    }

    private Reservation requireActiveHold(UUID id, UUID owner) {
        Reservation reservation = reservations.lockByReservationId(id)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("booking.not_found")));
        BookingOrchestratorService.requireOwner(reservation, owner);
        if (!"HELD".equals(reservation.getStatus()) || reservation.getHoldExpiresAt() == null
                || !reservation.getHoldExpiresAt().isAfter(Instant.now()) || !reservation.getSlotStart().isAfter(Instant.now())) {
            throw new BusinessConflictException(Messages.get("contact_verify.hold_expired_or_confirmed"));
        }
        return reservation;
    }

    private User requireUser(UUID id) { return users.findById(id).orElseThrow(() -> new ResourceNotFoundException(Messages.get("contact_verify.account_not_found"))); }
    private User lockedUser(UUID id) { return users.lockForContactVerification(id).orElseThrow(() -> new ResourceNotFoundException(Messages.get("contact_verify.account_not_found"))); }
    private String channel(String value) {
        if (!List.of("EMAIL", "PHONE").contains(value)) throw new IllegalArgumentException(Messages.get("contact_verify.channel_invalid"));
        return value;
    }
    private String target(String channel, String value, String country) {
        return "EMAIL".equals(channel) ? ContactDetailsValidator.email(value) : ContactDetailsValidator.phone(value, country);
    }
    private VerifiedCheckoutContact grant(AccountVerificationChallenge challenge) {
        return new VerifiedCheckoutContact(challenge.getReservationId(), challenge.getChannel(), challenge.getTargetValue(),
                challenge.getVerifiedAt(), challenge.getVerifiedAt().plusSeconds(GRANT_SECONDS));
    }
    private String mask(String channel, String target) {
        if ("EMAIL".equals(channel)) {
            int at = target.indexOf('@');
            return target.substring(0, Math.min(2, at)) + "***" + target.substring(at);
        }
        return target.substring(0, Math.min(3, target.length())) + "***" + target.substring(Math.max(0, target.length() - 3));
    }
}
