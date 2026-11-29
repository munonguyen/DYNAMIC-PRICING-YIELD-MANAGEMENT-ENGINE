package com.yieldengine.service;

import com.yieldengine.entity.AccountVerificationChallenge;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.record.account.*;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.utils.CryptoHashUtils;
import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.UUID;

/**
 * Manages authenticated user profile, email/phone OTP verification, notification settings, and password updates.
 */
@Slf4j
@Service
public class AccountCenterService {

    private static final int OTP_TTL_SECONDS = 300;
    private static final int OTP_MAX_ATTEMPTS = 5;
    private static final int OTP_RATE_LIMIT_MAX = 5;
    private static final Duration SESSION_TTL = Duration.ofHours(12);
    private static final Pattern PHONE_PATTERN = Pattern.compile("^(0|\\+84)[0-9]{8,10}$");
    private static final Pattern EMAIL_PATTERN = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final UserRoleRepository userRoleRepository;
    private final AccountVerificationChallengeRepository challengeRepository;
    private final UserNotificationService notificationService;
    private final AuditLogService auditLogService;
    private final PasswordEncoder passwordEncoder;
    private final SessionStorePort sessionStore;
    private final JavaMailSender mailSender;
    private final String senderEmail;
    private final boolean smtpMailConfigured;
    private final boolean sandboxHintEnabled;

    @Autowired
    public AccountCenterService(
            UserRepository userRepository,
            UserRoleRepository userRoleRepository,
            AccountVerificationChallengeRepository challengeRepository,
            UserNotificationService notificationService,
            AuditLogService auditLogService,
            PasswordEncoder passwordEncoder,
            SessionStorePort sessionStore,
            @Autowired(required = false) JavaMailSender mailSender,
            @Value("${spring.mail.sender:${spring.mail.username:}}") String senderEmail,
            @Value("${spring.mail.password:}") String mailPassword,
            @Value("${spring.mail.smtp.allow-anonymous:false}") boolean allowAnonymousSmtp,
            @Value("${account.verification.sandbox-hint:false}") boolean sandboxHintEnabled
    ) {
        this.userRepository = userRepository;
        this.userRoleRepository = userRoleRepository;
        this.challengeRepository = challengeRepository;
        this.notificationService = notificationService;
        this.auditLogService = auditLogService;
        this.passwordEncoder = passwordEncoder;
        this.sessionStore = sessionStore;
        this.mailSender = mailSender;
        this.senderEmail = StringUtils.hasText(senderEmail) ? senderEmail.trim() : "";
        this.smtpMailConfigured = mailSender != null
                && (allowAnonymousSmtp || (StringUtils.hasText(this.senderEmail) && StringUtils.hasText(mailPassword)));
        this.sandboxHintEnabled = sandboxHintEnabled;
    }

    @Transactional(readOnly = true)
    public AccountProfileResponse getProfile(UUID userId) {
        User user = requireUser(userId);
        return toProfileResponse(user);
    }

    @Transactional
    public AccountProfileResponse updateProfile(UUID userId, UpdateAccountProfileRequest request, SessionPrincipal actor) {
        User user = requireUser(userId);
        String nextEmail = request.email().trim().toLowerCase(Locale.ROOT);
        String nextPhone = StringUtils.hasText(request.phone()) ? normalizePhone(request.phone()) : null;

        if (nextPhone != null && !PHONE_PATTERN.matcher(nextPhone).matches()) {
            throw new IllegalArgumentException("Số điện thoại không hợp lệ (ví dụ: 0988776655 hoặc +84988776655).");
        }

        boolean emailChanged = !nextEmail.equalsIgnoreCase(user.getEmail());
        boolean phoneChanged = !java.util.Objects.equals(nextPhone, user.getPhone());

        if (emailChanged) {
            if (!StringUtils.hasText(request.currentPassword())
                    || !passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new UnauthorizedException("Vui lòng nhập đúng mật khẩu hiện tại để thay đổi email.");
            }
            userRepository.findByEmail(nextEmail)
                    .filter(existing -> !existing.getId().equals(userId))
                    .ifPresent(existing -> {
                        throw new BusinessConflictException("Email này đã được sử dụng cho tài khoản khác.");
                    });
            user.setEmail(nextEmail);
            user.setEmailVerifiedAt(null);
        }

        if (phoneChanged) {
            user.setPhone(nextPhone);
            user.setPhoneVerifiedAt(null);
        }

        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user = userRepository.save(user);

        if (emailChanged || phoneChanged) {
            notificationService.recordNotification(
                    userId,
                    "SECURITY",
                    "Thông tin liên hệ tài khoản đã được cập nhật",
                    emailChanged
                            ? "Email đăng nhập đã đổi sang " + nextEmail + ". Vui lòng xác thực OTP cho email mới."
                            : "Số điện thoại đã cập nhật. Vui lòng hoàn tất xác thực OTP cho SĐT mới.",
                    null,
                    "PROFILE",
                    true
            );
            auditLogService.record(
                    userId,
                    actor.primaryRoleCode(),
                    null,
                    "ACCOUNT_CONTACT_UPDATED",
                    "USER",
                    userId.toString(),
                    java.util.Map.of("emailChanged", emailChanged, "phoneChanged", phoneChanged)
            );
        }

        return toProfileResponse(user);
    }

    @Transactional
    public AccountVerificationResponse requestVerificationChallenge(UUID userId, AccountVerificationRequest request) {
        User user = requireUser(userId);
        String channel = request.channel().trim().toUpperCase(Locale.ROOT);
        String target = resolveAndSyncVerificationTarget(user, channel, request.targetValue());

        Instant fifteenMinutesAgo = Instant.now().minus(15, ChronoUnit.MINUTES);
        if (challengeRepository.countByUserIdAndChannelAndCreatedAtAfter(userId, channel, fifteenMinutesAgo) >= OTP_RATE_LIMIT_MAX) {
            throw new BusinessConflictException("Bạn đã yêu cầu OTP quá 5 lần trong 15 phút. Vui lòng thử lại sau.");
        }

        String rawOtp = String.format("%06d", SECURE_RANDOM.nextInt(1_000_000));
        AccountVerificationChallenge saved = challengeRepository.save(AccountVerificationChallenge.builder()
                .userId(userId)
                .channel(channel)
                .targetValue(target)
                .otpSha256(CryptoHashUtils.sha256Hex(rawOtp))
                .expiresAt(Instant.now().plusSeconds(OTP_TTL_SECONDS))
                .attempts(0)
                .build());

        boolean dispatchedExternally = false;
        String deliveryMessage;
        String hintOtp = null;

        if ("EMAIL".equals(channel) && smtpMailConfigured) {
            dispatchVerificationEmail(target, user.getFirstName(), rawOtp);
            dispatchedExternally = true;
            deliveryMessage = "Đã gửi mã OTP 6 chữ số tới email " + maskTarget(channel, target) + ".";
        } else if (sandboxHintEnabled) {
            hintOtp = rawOtp;
            deliveryMessage = "EMAIL".equals(channel)
                    ? "Chế độ Sandbox Dev (chưa cấu hình SMTP): dùng mã OTP hiển thị để xác thực Email."
                    : "Chế độ Sandbox Dev (chưa gắn cổng SMS): dùng mã OTP hiển thị để xác thực Số điện thoại.";
        } else {
            throw new AppException(
                    "EMAIL".equals(channel)
                            ? "Hệ thống chưa cấu hình máy chủ SMTP để gửi OTP qua Email."
                            : "Hệ thống chưa kết nối cổng SMS để gửi OTP qua Số điện thoại.",
                    HttpStatus.SERVICE_UNAVAILABLE
            );
        }

        return new AccountVerificationResponse(
                saved.getId(),
                channel,
                maskTarget(channel, target),
                OTP_TTL_SECONDS,
                dispatchedExternally,
                deliveryMessage,
                hintOtp
        );
    }

    @Transactional
    public AccountProfileResponse verifyChallenge(UUID userId, AccountVerifyCodeRequest request, SessionPrincipal actor) {
        AccountVerificationChallenge challenge = challengeRepository.findByIdAndUserId(request.challengeId(), userId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy phiên xác thực OTP."));

        if (challenge.getVerifiedAt() != null) {
            throw new BusinessConflictException("Mã OTP này đã được sử dụng.");
        }
        Instant now = Instant.now();
        if (now.isAfter(challenge.getExpiresAt())) {
            throw new IllegalArgumentException("Mã OTP đã hết hạn (5 phút). Vui lòng yêu cầu mã mới.");
        }
        if (challenge.getAttempts() >= OTP_MAX_ATTEMPTS) {
            throw new BusinessConflictException("Bạn đã nhập sai OTP quá 5 lần. Vui lòng tạo mã mới.");
        }

        String candidateHash = CryptoHashUtils.sha256Hex(request.otpCode().trim());
        if (!CryptoHashUtils.constantTimeEquals(candidateHash, challenge.getOtpSha256())) {
            challenge.setAttempts(challenge.getAttempts() + 1);
            challengeRepository.save(challenge);
            throw new IllegalArgumentException("Mã OTP không chính xác.");
        }

        User user = requireUser(userId);
        if ("EMAIL".equals(challenge.getChannel())) {
            if (!challenge.getTargetValue().equalsIgnoreCase(user.getEmail())) {
                throw new BusinessConflictException("Email tài khoản đã thay đổi sau khi tạo OTP. Vui lòng gửi lại mã mới.");
            }
            user.setEmailVerifiedAt(now);
        } else {
            if (!challenge.getTargetValue().equals(user.getPhone())) {
                throw new BusinessConflictException("Số điện thoại đã thay đổi sau khi tạo OTP. Vui lòng gửi lại mã mới.");
            }
            user.setPhoneVerifiedAt(now);
        }
        challenge.setVerifiedAt(now);
        challengeRepository.save(challenge);
        user = userRepository.save(user);

        String label = "EMAIL".equals(challenge.getChannel()) ? "Email" : "Số điện thoại";
        notificationService.recordNotification(
                userId,
                "ACCOUNT_VERIFY",
                label + " đã được xác thực thành công",
                label + " (" + maskTarget(challenge.getChannel(), challenge.getTargetValue()) + ") đã được xác nhận cho tài khoản ArenaPulse.",
                null,
                "PROFILE",
                true
        );
        auditLogService.record(
                userId,
                actor.primaryRoleCode(),
                null,
                "ACCOUNT_" + challenge.getChannel() + "_VERIFIED",
                "USER",
                userId.toString(),
                java.util.Map.of("channel", challenge.getChannel())
        );
        return toProfileResponse(user);
    }

    @Transactional
    public AccountProfileResponse updateSettings(UUID userId, UpdateAccountSettingsRequest request) {
        User user = requireUser(userId);
        user.setEmailTicketEnabled(request.emailTicketEnabled());
        user.setEmailReceiptEnabled(request.emailReceiptEnabled());
        user.setInAppNotificationsEnabled(request.inAppNotificationsEnabled());
        user.setDefaultCheckinNote(StringUtils.hasText(request.defaultCheckinNote())
                ? request.defaultCheckinNote().trim() : null);
        user = userRepository.save(user);
        return toProfileResponse(user);
    }

    @Transactional
    public ChangePasswordResponse changePassword(UUID userId, ChangePasswordRequest request, SessionPrincipal actor) {
        User user = requireUser(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new UnauthorizedException("Mật khẩu hiện tại không chính xác.");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new IllegalArgumentException("Mật khẩu mới phải khác mật khẩu hiện tại.");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        String refreshedToken = null;
        Instant expiresAt = null;
        if (request.revokeOtherSessions()) {
            sessionStore.revokeAllUserSessions(userId);
            Instant now = Instant.now();
            expiresAt = now.plus(SESSION_TTL);
            List<RoleGrant> grants = userRoleRepository.findActiveByUserId(userId).stream()
                    .map(ur -> new RoleGrant(ur.getRole().getCode(), ur.getRoleScope(), ur.getTenantId()))
                    .toList();
            refreshedToken = sessionStore.createSession(
                    new SessionPrincipal(userId, user.getUsername(), grants, now, expiresAt),
                    SESSION_TTL
            );
        }

        notificationService.recordNotification(
                userId,
                "SECURITY",
                "Mật khẩu tài khoản đã được thay đổi",
                request.revokeOtherSessions()
                        ? "Mật khẩu mới đã có hiệu lực và toàn bộ phiên đăng nhập trên thiết bị khác đã được thu hồi."
                        : "Mật khẩu đăng nhập tài khoản ArenaPulse đã được cập nhật.",
                null,
                "SETTINGS",
                true
        );
        auditLogService.record(
                userId,
                actor.primaryRoleCode(),
                null,
                "ACCOUNT_PASSWORD_CHANGED",
                "USER",
                userId.toString(),
                java.util.Map.of("revokeOtherSessions", request.revokeOtherSessions())
        );

        return new ChangePasswordResponse(
                true,
                refreshedToken,
                expiresAt,
                "Đổi mật khẩu thành công."
        );
    }

    private String resolveAndSyncVerificationTarget(User user, String channel, String requestedTarget) {
        if ("EMAIL".equals(channel)) {
            String target = StringUtils.hasText(requestedTarget)
                    ? requestedTarget.trim().toLowerCase(Locale.ROOT)
                    : (user.getEmail() != null ? user.getEmail().trim().toLowerCase(Locale.ROOT) : "");
            if (!EMAIL_PATTERN.matcher(target).matches()) {
                throw new IllegalArgumentException("Email không hợp lệ để gửi mã xác thực.");
            }
            if (!target.equalsIgnoreCase(user.getEmail())) {
                throw new IllegalArgumentException("Vui lòng lưu Email mới trong Hồ sơ trước khi yêu cầu xác thực OTP.");
            }
            return target;
        }
        String target = StringUtils.hasText(requestedTarget)
                ? normalizePhone(requestedTarget)
                : (user.getPhone() != null ? normalizePhone(user.getPhone()) : "");
        if (!StringUtils.hasText(target) || !PHONE_PATTERN.matcher(target).matches()) {
            throw new IllegalArgumentException("Vui lòng nhập số điện thoại hợp lệ trước khi yêu cầu OTP.");
        }
        if (!target.equals(user.getPhone())) {
            user.setPhone(target);
            user.setPhoneVerifiedAt(null);
            userRepository.save(user);
        }
        return target;
    }

    private String normalizePhone(String raw) {
        return raw.trim().replaceAll("[\\s.-]", "");
    }

    private void dispatchVerificationEmail(String recipientEmail, String firstName, String rawOtp) {
        try {
            MimeMessage msg = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(msg, false, StandardCharsets.UTF_8.name());
            if (StringUtils.hasText(senderEmail)) {
                helper.setFrom(senderEmail);
            }
            helper.setTo(recipientEmail);
            helper.setSubject("[ArenaPulse] Mã OTP xác thực Email tài khoản");
            helper.setText(
                    "Xin chào " + firstName + ",\n\n"
                            + "Mã OTP xác thực địa chỉ Email ArenaPulse của bạn là: " + rawOtp + "\n"
                            + "Mã có hiệu lực trong 5 phút và tối đa 5 lần nhập.\n\n"
                            + "Nếu bạn không thực hiện thao tác này, hãy bỏ qua email và đổi mật khẩu tài khoản.",
                    false
            );
            mailSender.send(msg);
        } catch (Exception ex) {
            log.error("Failed sending account OTP email to {}: {}", recipientEmail, ex.getMessage(), ex);
            throw new AppException("Chưa gửi được email OTP xác thực. Vui lòng thử lại sau.", HttpStatus.BAD_GATEWAY);
        }
    }

    private String maskTarget(String channel, String target) {
        if ("EMAIL".equals(channel)) {
            int at = target.indexOf('@');
            if (at <= 1) return "***" + (at >= 0 ? target.substring(at) : "");
            return target.substring(0, Math.min(2, at)) + "***" + target.substring(at);
        }
        if (target.length() >= 7) {
            return target.substring(0, 3) + "****" + target.substring(target.length() - 3);
        }
        return "***";
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng."));
    }

    private AccountProfileResponse toProfileResponse(User user) {
        List<RoleAssignmentDto> roles = userRoleRepository.findActiveByUserId(user.getId()).stream()
                .map(r -> new RoleAssignmentDto(r.getRole().getCode(), r.getRoleScope(), r.getTenantId()))
                .toList();
        return new AccountProfileResponse(
                user.getId(),
                user.getUsername(),
                user.getFirstName(),
                user.getLastName(),
                user.getEmail(),
                user.getPhone(),
                user.getStatus(),
                user.getEmailVerifiedAt() != null,
                user.getEmailVerifiedAt(),
                user.getPhoneVerifiedAt() != null,
                user.getPhoneVerifiedAt(),
                user.isEmailTicketEnabled(),
                user.isEmailReceiptEnabled(),
                user.isInAppNotificationsEnabled(),
                user.getDefaultCheckinNote(),
                user.getLastLoginAt(),
                roles
        );
    }
}

