package com.yieldengine.service;

import com.yieldengine.entity.AccountVerificationChallenge;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.User;
import com.yieldengine.exception.*;
import com.yieldengine.record.account.*;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.utils.ContactDetailsValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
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
@RequiredArgsConstructor
public class ContactVerificationService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final long OTP_SECONDS = 300;
    private static final long GRANT_SECONDS = 1800;
    private final UserRepository users;
    private final AccountVerificationChallengeRepository challenges;
    private final ReservationRepository reservations;
    private final ContactOtpDeliveryService delivery;
    private final PasswordEncoder encoder;

    public record NormalizedContact(String fullName, String phone, String email) { }

    @Transactional(readOnly = true)
    public CheckoutContactProfile checkoutProfile(UUID userId) {
        User user = requireUser(userId);
        String phone = user.getPhone();
        try { if (phone != null && !phone.isBlank()) phone = ContactDetailsValidator.phone(phone, "VN"); }
        catch (IllegalArgumentException ignored) { /* Let the customer correct a legacy invalid phone. */ }
        return new CheckoutContactProfile((user.getFirstName() + " " + user.getLastName()).strip(), phone,
                user.getEmail(), trustedProfile(user, "PHONE"), trustedProfile(user, "EMAIL"),
                delivery.available("PHONE"), delivery.available("EMAIL"));
    }

    public boolean trustedProfile(User user, String channel) {
        Instant verified = "EMAIL".equals(channel) ? user.getEmailVerifiedAt() : user.getPhoneVerifiedAt();
        if (verified == null) return false;
        try {
            String target = target(channel, "EMAIL".equals(channel) ? user.getEmail() : user.getPhone(), "VN");
            return challenges.existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
                    user.getId(), "PROFILE", channel, target, verified);
        } catch (IllegalArgumentException exception) { return false; }
    }

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse requestProfile(UUID userId, AccountVerificationRequest request) {
        User user = lockedUser(userId);
        String channel = channel(request.channel());
        requireEmailVerifiedBeforePhone(user, channel);
        String saved = "EMAIL".equals(channel) ? user.getEmail() : user.getPhone();
        String normalized = target(channel, request.targetValue() == null || request.targetValue().isBlank()
                ? saved : request.targetValue(), "VN");
        if (!normalized.equals(target(channel, saved, "VN"))) {
            throw new IllegalArgumentException("Vui lòng lưu thông tin mới trong Hồ sơ trước khi yêu cầu OTP. Bạn cũng có thể xác thực riêng ngay tại checkout.");
        }
        return issue(userId, "PROFILE", null, channel, normalized);
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public User verifyProfile(UUID userId, AccountVerifyCodeRequest request) {
        User user = lockedUser(userId);
        AccountVerificationChallenge challenge = checkCode(userId, "PROFILE", null, request);
        requireEmailVerifiedBeforePhone(user, challenge.getChannel());
        String saved = "EMAIL".equals(challenge.getChannel()) ? user.getEmail() : user.getPhone();
        if (!challenge.getTargetValue().equals(target(challenge.getChannel(), saved, "VN"))) {
            throw new BusinessConflictException("Thông tin hồ sơ đã thay đổi. Vui lòng gửi lại OTP cho thông tin mới.");
        }
        if ("EMAIL".equals(challenge.getChannel())) user.setEmailVerifiedAt(challenge.getVerifiedAt());
        else {
            user.setPhone(challenge.getTargetValue());
            user.setPhoneVerifiedAt(challenge.getVerifiedAt());
        }
        return users.save(user);
    }

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse requestCheckout(UUID userId, UUID reservationId, CheckoutContactChallengeRequest request) {
        requireActiveHold(reservationId, userId);
        User user = lockedUser(userId); // Serialize per-user rate limits across both channels/purposes.
        String channel = channel(request.channel());
        requireEmailVerifiedBeforePhone(user, channel);
        return issue(userId, "CHECKOUT", reservationId, channel, target(channel, request.targetValue(), request.phoneCountry()));
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public VerifiedCheckoutContact verifyCheckout(UUID userId, UUID reservationId, AccountVerifyCodeRequest request) {
        requireActiveHold(reservationId, userId);
        User user = lockedUser(userId);
        AccountVerificationChallenge challenge = checkCode(userId, "CHECKOUT", reservationId, request);
        requireEmailVerifiedBeforePhone(user, challenge.getChannel());
        return grant(challenge);
    }

    @Transactional
    public VerifiedCheckoutContact checkoutGrant(UUID userId, UUID reservationId) {
        Reservation reservation = reservations.lockByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt sân."));
        BookingOrchestratorService.requireOwner(reservation, userId);
        return challenges.findFirstByUserIdAndPurposeAndReservationIdAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                userId, "CHECKOUT", reservationId, Instant.now().minusSeconds(GRANT_SECONDS)).map(this::grant).orElse(null);
    }

    /** Called inside the same transaction/row lock as payment initiation or direct confirmation. */
    @Transactional
    public NormalizedContact requireVerifiedContact(Reservation reservation, UUID owner,
                                                     String name, String rawPhone, String rawEmail) {
        BookingOrchestratorService.requireOwner(reservation, owner);
        NormalizedContact contact = new NormalizedContact(ContactDetailsValidator.fullName(name),
                ContactDetailsValidator.phone(rawPhone, "VN"), ContactDetailsValidator.email(rawEmail));
        User user = requireUser(owner);
        String selectedChannel = "EMAIL";
        String selectedTarget = contact.email();
        String source = "PROFILE";
        Instant verifiedAt = null;
        UUID challengeId = null;
        if (trustedProfile(user, "EMAIL")
                && contact.email().equals(target("EMAIL", user.getEmail(), "VN"))) {
            verifiedAt = user.getEmailVerifiedAt();
        } else {
            var proof = challenges.findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
                    owner, "CHECKOUT", reservation.getReservationId(), "EMAIL", contact.email(), Instant.now().minusSeconds(GRANT_SECONDS));
            if (proof.isPresent()) {
                verifiedAt = proof.get().getVerifiedAt();
                challengeId = proof.get().getId();
                source = "CHECKOUT";
            }
        }
        if (verifiedAt == null) {
            throw new BusinessConflictException("EMAIL_VERIFICATION_REQUIRED", "Vui lòng xác thực email trước khi tiếp tục đặt sân.");
        }
        Map<String, Object> evidence = new HashMap<>();
        evidence.put("channel", selectedChannel);
        evidence.put("targetValue", selectedTarget);
        evidence.put("source", source);
        evidence.put("verifiedAt", verifiedAt.toString());
        if (challengeId != null) evidence.put("challengeId", challengeId.toString());
        Map<String, Object> policy = new HashMap<>(reservation.getPolicySnapshot() == null ? Map.of() : reservation.getPolicySnapshot());
        policy.put("contactVerification", evidence);
        reservation.setPolicySnapshot(policy);
        reservations.save(reservation);
        return contact;
    }

    private void requireEmailVerifiedBeforePhone(User user, String channel) {
        if ("PHONE".equals(channel) && !trustedProfile(user, "EMAIL")) {
            throw new BusinessConflictException("EMAIL_VERIFICATION_REQUIRED",
                    "Vui lòng xác thực email trước khi xác thực số điện thoại.");
        }
    }

    private AccountVerificationResponse issue(UUID owner, String purpose, UUID reservationId, String channel, String target) {
        if (!delivery.available(channel)) {
            throw new AppException("OTP_CHANNEL_UNAVAILABLE", "Kênh " + ("EMAIL".equals(channel) ? "email" : "SMS")
                    + " chưa sẵn sàng. Vui lòng thử lại sau khi kênh được cấu hình.", HttpStatus.SERVICE_UNAVAILABLE);
        }
        Instant now = Instant.now();
        challenges.lockDeliveryTarget(channel + ":" + target);
        if (challenges.countByUserIdAndCreatedAtAfter(owner, now.minusSeconds(900)) >= 5
                || challenges.countByChannelAndTargetValueAndCreatedAtAfter(channel, target, now.minusSeconds(900)) >= 5) {
            throw new BusinessConflictException("Bạn đã yêu cầu OTP quá 5 lần trong 15 phút. Vui lòng thử lại sau.");
        }
        challenges.findFirstByUserIdAndChannelOrderByCreatedAtDesc(owner, channel).ifPresent(last -> {
            if (last.getCreatedAt() != null && last.getCreatedAt().plusSeconds(60).isAfter(now)) {
                throw new BusinessConflictException("Vui lòng chờ 60 giây trước khi gửi lại OTP.");
            }
        });
        challenges.expireOutstanding(owner, channel, now);
        String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
        AccountVerificationChallenge challenge = challenges.save(AccountVerificationChallenge.builder()
                .userId(owner).purpose(purpose).reservationId(reservationId).channel(channel).targetValue(target)
                .otpSha256(encoder.encode(code)).expiresAt(now.plusSeconds(OTP_SECONDS)).attempts(0).build());
        try {
            delivery.send(channel, target, code);
            challenge.setExternallyDelivered(true);
        } catch (OtpDeliveryException exception) {
            challenge.setExpiresAt(now);
            challenges.save(challenge);
            throw exception;
        }
        challenges.save(challenge);
        int remainingSeconds = (int) Math.max(0, Duration.between(Instant.now(), challenge.getExpiresAt()).getSeconds());
        return new AccountVerificationResponse(challenge.getId(), channel, mask(channel, target), remainingSeconds,
                true, "Đã gửi mã OTP tới " + mask(channel, target) + ". Mã có hiệu lực 5 phút.", null);
    }

    private AccountVerificationChallenge checkCode(UUID owner, String purpose, UUID reservationId, AccountVerifyCodeRequest request) {
        AccountVerificationChallenge challenge = challenges.lockByIdAndUserId(request.challengeId(), owner)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiên xác thực OTP."));
        if (!purpose.equals(challenge.getPurpose()) || !Objects.equals(reservationId, challenge.getReservationId())) {
            throw new ForbiddenAccessException("Mã OTP không thuộc đơn hoặc mục đích xác thực này.");
        }
        if (!challenge.isExternallyDelivered()) throw new BusinessConflictException("OTP chưa được gửi qua kênh thật. Vui lòng yêu cầu mã mới.");
        if (challenge.getVerifiedAt() != null) throw new BusinessConflictException("Mã OTP đã được sử dụng.");
        if (!challenge.getExpiresAt().isAfter(Instant.now())) throw new OtpRejectedException("Mã OTP đã hết hạn. Vui lòng gửi lại mã.");
        if (challenge.getAttempts() >= 5) throw new OtpRejectedException("Đã nhập sai OTP 5 lần. Vui lòng yêu cầu mã mới.");
        challenge.setAttempts(challenge.getAttempts() + 1);
        if (request.otpCode() == null || !request.otpCode().matches("[0-9]{6}")
                || !encoder.matches(request.otpCode(), challenge.getOtpSha256())) {
            challenges.save(challenge);
            throw new OtpRejectedException("Mã OTP không chính xác. Vui lòng kiểm tra và nhập lại.");
        }
        challenge.setVerifiedAt(Instant.now());
        challenges.save(challenge);
        return challenge;
    }

    private Reservation requireActiveHold(UUID id, UUID owner) {
        Reservation reservation = reservations.lockByReservationId(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt sân."));
        BookingOrchestratorService.requireOwner(reservation, owner);
        if (!"HELD".equals(reservation.getStatus()) || reservation.getHoldExpiresAt() == null
                || !reservation.getHoldExpiresAt().isAfter(Instant.now()) || !reservation.getSlotStart().isAfter(Instant.now())) {
            throw new BusinessConflictException("Lượt giữ sân đã hết hạn hoặc đã xác nhận. Vui lòng kiểm tra lại đơn.");
        }
        return reservation;
    }

    private User requireUser(UUID id) { return users.findById(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản.")); }
    private User lockedUser(UUID id) { return users.lockForContactVerification(id).orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản.")); }
    private String channel(String value) {
        if (!List.of("EMAIL", "PHONE").contains(value)) throw new IllegalArgumentException("Kênh xác thực không hợp lệ.");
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
