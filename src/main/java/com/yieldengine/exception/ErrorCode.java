package com.yieldengine.exception;

import com.yieldengine.i18n.Messages;
import org.springframework.http.HttpStatus;

import java.util.Arrays;
import java.util.Objects;

/**
 * Shared error contract for the monolith: wire code, locale-aware default message and HTTP status.
 * Contextual messages may be supplied by a caller; the status always comes from this catalog.
 * Null wire codes intentionally preserve message-only legacy exception responses.
 */
public enum ErrorCode {
    ACCESS_FORBIDDEN(null, "auth.forbidden_resource", HttpStatus.FORBIDDEN),
    ADVISOR_UNAVAILABLE("ADVISOR_UNAVAILABLE", "Court advice is temporarily unavailable. You can still message the venue.",
            "Tư vấn sân tạm thời chưa sẵn sàng. Bạn vẫn có thể nhắn nhân viên sân.", HttpStatus.SERVICE_UNAVAILABLE),
    ADVISOR_RATE_LIMITED("ADVISOR_RATE_LIMITED", "Please wait before sending another advice request.",
            "Vui lòng chờ trước khi gửi thêm yêu cầu tư vấn.", HttpStatus.TOO_MANY_REQUESTS),
    AUTH_ACCOUNT_INACTIVE("AUTH_ACCOUNT_INACTIVE", "auth.account_inactive", HttpStatus.UNAUTHORIZED),
    AUTH_ACCOUNT_LOCKED("AUTH_ACCOUNT_LOCKED", "auth.account_locked_now", HttpStatus.UNAUTHORIZED),
    AUTH_EMAIL_ALREADY_VERIFIED("AUTH_EMAIL_ALREADY_VERIFIED", "auth.email_already_verified", HttpStatus.CONFLICT),
    AUTH_EMAIL_TAKEN("AUTH_EMAIL_TAKEN", "auth.email_taken", HttpStatus.CONFLICT),
    AUTH_EMAIL_VERIFICATION_REQUIRED("AUTH_EMAIL_VERIFICATION_REQUIRED", "auth.email_verification_required", HttpStatus.FORBIDDEN),
    AUTH_EMAIL_VERIFICATION_REQUIRED_FOR_ACTIVATION(
            "AUTH_EMAIL_VERIFICATION_REQUIRED",
            "auth.email_verification_required",
            HttpStatus.UNAUTHORIZED),
    AUTH_FORBIDDEN_NO_TENANT("AUTH_FORBIDDEN_NO_TENANT", "auth.forbidden_no_tenant", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_PLATFORM("AUTH_FORBIDDEN_PLATFORM", "auth.forbidden_platform", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_POST("AUTH_FORBIDDEN_POST", "community.post_manage_forbidden", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_REVIEW("AUTH_FORBIDDEN_REVIEW", "review.edit_forbidden", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_ROLE("AUTH_FORBIDDEN_ROLE", "auth.forbidden_role", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_TENANT("AUTH_FORBIDDEN_TENANT", "auth.forbidden_tenant", HttpStatus.FORBIDDEN),
    AUTH_FORBIDDEN_TENANT_ACCESS("AUTH_FORBIDDEN_TENANT_ACCESS", "auth.forbidden_tenant_access", HttpStatus.FORBIDDEN),
    AUTH_GOOGLE_DISABLED("AUTH_GOOGLE_DISABLED", "auth.google_disabled", HttpStatus.CONFLICT),
    AUTH_GOOGLE_EXCHANGE_FAILED("AUTH_GOOGLE_EXCHANGE_FAILED", "auth.google_exchange_failed", HttpStatus.UNAUTHORIZED),
    AUTH_GOOGLE_UNVERIFIED_LOCAL_EMAIL("AUTH_GOOGLE_UNVERIFIED_LOCAL_EMAIL", "auth.google_unverified_local_email", HttpStatus.CONFLICT),
    AUTH_INVALID_CREDENTIALS("AUTH_INVALID_CREDENTIALS", "auth.invalid_credentials", HttpStatus.UNAUTHORIZED),
    AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT(
            "AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT",
            "auth.invalid_credentials_attempts_left",
            HttpStatus.UNAUTHORIZED),
    AUTH_LAST_ADMIN("AUTH_LAST_ADMIN", "auth.last_admin_lock", HttpStatus.CONFLICT),
    AUTH_ROLE_ASSIGNED("AUTH_ROLE_ASSIGNED", "auth.role_already_assigned", HttpStatus.CONFLICT),
    AUTH_SESSION_REQUIRED("AUTH_SESSION_REQUIRED", "auth.session_required", HttpStatus.UNAUTHORIZED),
    AUTH_TURNSTILE_INVALID(
            "AUTH_TURNSTILE_INVALID",
            "Security verification expired or was not accepted. Please verify again.",
            "Xác minh bảo mật đã hết hạn hoặc không hợp lệ. Vui lòng xác minh lại.",
            HttpStatus.FORBIDDEN),
    AUTH_TURNSTILE_REQUIRED(
            "AUTH_TURNSTILE_REQUIRED",
            "Complete the security verification before signing in.",
            "Vui lòng hoàn tất xác minh bảo mật trước khi đăng nhập.",
            HttpStatus.FORBIDDEN),
    AUTH_TURNSTILE_UNAVAILABLE(
            "AUTH_TURNSTILE_UNAVAILABLE",
            "Security verification is temporarily unavailable. Please try again.",
            "Xác minh bảo mật tạm thời chưa sẵn sàng. Vui lòng thử lại.",
            HttpStatus.SERVICE_UNAVAILABLE),
    AUTH_USERNAME_TAKEN("AUTH_USERNAME_TAKEN", "auth.username_taken", HttpStatus.CONFLICT),
    AUTH_VENUE_NOT_FOUND("AUTH_VENUE_NOT_FOUND", "auth.venue_not_found", HttpStatus.NOT_FOUND),
    BAD_REQUEST("BAD_REQUEST", "error.bad_request", HttpStatus.BAD_REQUEST),
    BALANCE_ONLINE_REQUIRED("BALANCE_ONLINE_REQUIRED", "checkin.balance_online_required", HttpStatus.CONFLICT),
    BANK_KYC_ALREADY_PENDING("BANK_KYC_ALREADY_PENDING", "kyc.bank_already_pending", HttpStatus.CONFLICT),
    BOOKING_ALREADY_CHECKED_IN("BOOKING_ALREADY_CHECKED_IN", "booking.manual_checkin_duplicate", HttpStatus.CONFLICT),
    BOOKING_CANCEL_FORBIDDEN("BOOKING_CANCEL_FORBIDDEN", "booking.cancel_forbidden", HttpStatus.FORBIDDEN),
    BOOKING_HORIZON_EXCEEDED("BOOKING_HORIZON_EXCEEDED", "Booking horizon exceeded.", HttpStatus.CONFLICT),
    BOOKING_MANUAL_CHECKIN_FORBIDDEN("BOOKING_MANUAL_CHECKIN_FORBIDDEN", "booking.manual_checkin_forbidden", HttpStatus.FORBIDDEN),
    BOOKING_NOSHOW_TOO_EARLY("BOOKING_NOSHOW_TOO_EARLY", "booking.noshow_grace_not_elapsed", HttpStatus.CONFLICT),
    BOOKING_QR_ALREADY_USED("BOOKING_QR_ALREADY_USED", "booking.qr_already_used", HttpStatus.CONFLICT),
    BOOKING_QR_FORBIDDEN("BOOKING_QR_FORBIDDEN", "booking.qr_issue_forbidden", HttpStatus.FORBIDDEN),
    BOOKING_QR_NOT_CONFIRMED("BOOKING_QR_NOT_CONFIRMED", "booking.qr_issue_requires_confirmed", HttpStatus.CONFLICT),
    BOOKING_QR_REVOKED_OR_MISMATCHED("BOOKING_QR_REVOKED_OR_MISMATCHED", "checkin.qr_revoked_or_mismatched", HttpStatus.CONFLICT),
    BOOKING_QR_TENANT_MISMATCH("BOOKING_QR_TENANT_MISMATCH", "booking.qr_scan_forbidden", HttpStatus.FORBIDDEN),
    BOOKING_VENUE_FORBIDDEN("BOOKING_VENUE_FORBIDDEN", "booking.venue_ops_forbidden", HttpStatus.FORBIDDEN),
    BUSINESS_CONFLICT(null, "error.data_conflict", HttpStatus.CONFLICT),
    CHAT_FORBIDDEN("CHAT_FORBIDDEN", "booking.chat_forbidden_user", HttpStatus.FORBIDDEN),
    CHAT_LIST_FORBIDDEN("CHAT_LIST_FORBIDDEN", "booking.chat_list_forbidden", HttpStatus.FORBIDDEN),
    CHAT_STAFF_DISABLED("CHAT_STAFF_DISABLED", "booking.chat_staff_disabled", HttpStatus.FORBIDDEN),
    CHECKOUT_PHONE_REQUIRED("CHECKOUT_PHONE_REQUIRED", "contact_verify.checkout_phone_only", HttpStatus.CONFLICT),
    COMMUNITY_COMMENT_NOT_FOUND("COMMUNITY_COMMENT_NOT_FOUND", "community.comment_not_found", HttpStatus.NOT_FOUND),
    COMMUNITY_POST_NOT_FOUND("COMMUNITY_POST_NOT_FOUND", "community.post_not_found", HttpStatus.NOT_FOUND),
    COMMUNITY_POST_NOT_PUBLISHED("COMMUNITY_POST_NOT_PUBLISHED", "community.post_not_approved", HttpStatus.CONFLICT),
    COMMUNITY_RATE_LIMITED("COMMUNITY_RATE_LIMITED", "community.rate_limited", HttpStatus.CONFLICT),
    COMMUNITY_USER_MUTED("COMMUNITY_USER_MUTED", "community.user_muted", HttpStatus.CONFLICT),
    CONTENT_TOXIC_BLOCKED("CONTENT_TOXIC_BLOCKED", "community.toxic_blocked", HttpStatus.CONFLICT),
    COURT_PROFILE_VERSION_CONFLICT(
            "COURT_PROFILE_VERSION_CONFLICT",
            "Court details changed. Reload them before saving.",
            HttpStatus.CONFLICT),
    DATA_CONFLICT("DATA_CONFLICT", "error.data_conflict", HttpStatus.CONFLICT),
    DB_UNAVAILABLE("DB_UNAVAILABLE", "error.db_unavailable", HttpStatus.SERVICE_UNAVAILABLE),
    DIRECT_TRANSFER_DISABLED_ESCROW_ONLY("DIRECT_TRANSFER_DISABLED_ESCROW_ONLY", "kyc.direct_transfer_disabled", HttpStatus.CONFLICT),
    DURATION_OUT_OF_RANGE("DURATION_OUT_OF_RANGE", "timeslot.duration_out_of_range", HttpStatus.CONFLICT),
    // Retain the historical wire contract; this does not change the current phone-proof checkout policy.
    EMAIL_VERIFICATION_REQUIRED("EMAIL_VERIFICATION_REQUIRED", "auth.email_verification_required", HttpStatus.CONFLICT),
    FLOORPLAN_VERSION_CONFLICT("FLOORPLAN_VERSION_CONFLICT", "booking.floorplan_stale", HttpStatus.CONFLICT),
    IDEMPOTENCY_CONFLICT(null, "error.data_conflict", HttpStatus.UNPROCESSABLE_ENTITY),
    ILLEGAL_STATE("ILLEGAL_STATE", "error.data_conflict", HttpStatus.CONFLICT),
    INTERNAL_ERROR("INTERNAL_ERROR", "error.internal", HttpStatus.INTERNAL_SERVER_ERROR),
    INVALID_ARGUMENT("INVALID_ARGUMENT", "error.bad_request", HttpStatus.BAD_REQUEST),
    INVALID_TOKEN_SIGNATURE(null, "error.bad_request", HttpStatus.BAD_REQUEST),
    KEYWORD_RULE_NOT_FOUND("KEYWORD_RULE_NOT_FOUND", "moderation.keyword_rule_not_found", HttpStatus.NOT_FOUND),
    LEGACY_PAYMENT_REVIEW_REQUIRED(
            "LEGACY_PAYMENT_REVIEW_REQUIRED",
            "Reconcile the historical pending payment first.",
            HttpStatus.CONFLICT),
    LOCK_CONTENTION("LOCK_CONTENTION", "error.lock_contention", HttpStatus.CONFLICT),
    METERED_IDEMPOTENCY_KEY_MISMATCH("METERED_IDEMPOTENCY_KEY_MISMATCH", "checkin.metered_idempotency_mismatch", HttpStatus.CONFLICT),
    METERED_IDEMPOTENCY_KEY_REQUIRED("METERED_IDEMPOTENCY_KEY_REQUIRED", "checkin.metered_idempotency_key_required", HttpStatus.CONFLICT),
    METERED_MINIMUM_EXCEEDS_REMAINING_WINDOW(
            "METERED_MINIMUM_EXCEEDS_REMAINING_WINDOW",
            "checkin.metered_minimum_exceeds_window",
            HttpStatus.CONFLICT),
    METERED_MODE_REQUIRED("METERED_MODE_REQUIRED", "checkin.metered_mode_required", HttpStatus.CONFLICT),
    METERED_POLICY_INVALID("METERED_POLICY_INVALID", "inventory.metered_config_invalid", HttpStatus.CONFLICT),
    METERED_POLICY_SNAPSHOT_INVALID("METERED_POLICY_SNAPSHOT_INVALID", "inventory.metered_config_invalid", HttpStatus.CONFLICT),
    METERED_PREPAYMENT_REQUIRED("METERED_PREPAYMENT_REQUIRED", "booking.metered_prepayment_online_required", HttpStatus.CONFLICT),
    METERED_REQUIRES_START_STOP("METERED_REQUIRES_START_STOP", "checkin.metered_requires_start_stop", HttpStatus.CONFLICT),
    METERED_RESERVATION_NOT_CONFIRMED("METERED_RESERVATION_NOT_CONFIRMED", "booking.qr_issue_requires_confirmed", HttpStatus.CONFLICT),
    METERED_SESSION_FORBIDDEN("METERED_SESSION_FORBIDDEN", "auth.forbidden_resource", HttpStatus.FORBIDDEN),
    METERED_SESSION_NOT_ACTIVE("METERED_SESSION_NOT_ACTIVE", "checkin.metered_session_not_active", HttpStatus.CONFLICT),
    METERED_SESSION_NOT_STARTABLE("METERED_SESSION_NOT_STARTABLE", "checkin.metered_session_not_startable", HttpStatus.CONFLICT),
    METERED_SESSION_NOT_STARTED("METERED_SESSION_NOT_STARTED", "checkin.metered_session_not_started", HttpStatus.CONFLICT),
    METERED_START_OUTSIDE_WINDOW("METERED_START_OUTSIDE_WINDOW", "checkin.metered_start_outside_window", HttpStatus.CONFLICT),
    METHOD_NOT_ALLOWED("METHOD_NOT_ALLOWED", "error.method_not_allowed", HttpStatus.METHOD_NOT_ALLOWED),
    NOT_FOUND("NOT_FOUND", "error.not_found", HttpStatus.NOT_FOUND),
    OPTIMISTIC_LOCK("OPTIMISTIC_LOCK", "error.optimistic_lock", HttpStatus.CONFLICT),
    OTP_CHANNEL_UNAVAILABLE("OTP_CHANNEL_UNAVAILABLE", "Contact verification delivery is unavailable.", HttpStatus.SERVICE_UNAVAILABLE),
    OTP_DELIVERY_FAILED("OTP_DELIVERY_FAILED", "otp.delivery_failed", HttpStatus.BAD_GATEWAY),
    PAYMENT_PROVIDER_NOT_ENABLED("PAYMENT_PROVIDER_NOT_ENABLED", "booking.payment_provider_not_enabled", HttpStatus.CONFLICT),
    PAYOS_BALANCE_NOT_PAYABLE("PAYOS_BALANCE_NOT_PAYABLE", "No payable balance remains in this payment window.", HttpStatus.CONFLICT),
    PAYOS_BALANCE_PENDING(
            "PAYOS_BALANCE_PENDING",
            "Resolve the pending online balance before collecting at the venue.",
            HttpStatus.CONFLICT),
    PAYOS_INVALID_SIGNATURE("PAYOS_INVALID_SIGNATURE", "Invalid payOS signed data.", HttpStatus.BAD_REQUEST),
    PAYOS_NOT_CONFIGURED("PAYOS_NOT_CONFIGURED", "payOS collection is not configured or enabled.", HttpStatus.SERVICE_UNAVAILABLE),
    PAYOS_PAYMENT_CONFLICT("PAYOS_PAYMENT_CONFLICT", "Reconcile the existing payOS balance first.", HttpStatus.CONFLICT),
    PAYOS_REQUEST_REJECTED("PAYOS_REQUEST_REJECTED", "payOS did not accept the payment request.", HttpStatus.BAD_GATEWAY),
    PAYOS_RESULT_PENDING(
            "PAYOS_RESULT_PENDING",
            "payOS response is not yet verified. Retry this payment attempt; do not create another order.",
            HttpStatus.SERVICE_UNAVAILABLE),
    PHONE_VERIFICATION_REQUIRED("PHONE_VERIFICATION_REQUIRED", "contact_verify.phone_required_for_booking", HttpStatus.CONFLICT),
    PROFILE_EMAIL_VERIFICATION_REQUIRED(
            "PROFILE_EMAIL_VERIFICATION_REQUIRED",
            "email.ticket.verified_profile_required",
            HttpStatus.CONFLICT),
    PROFILE_REAUTHENTICATION_REQUIRED(
            "PROFILE_REAUTHENTICATION_REQUIRED",
            "account.contact_reauthentication_required",
            HttpStatus.UNAUTHORIZED),
    PUBLISH_NEEDS_ACTIVE_UNITS("PUBLISH_NEEDS_ACTIVE_UNITS", "inventory.publish_needs_active_units", HttpStatus.CONFLICT),
    PUBLISH_NEEDS_YIELD_RULE("PUBLISH_NEEDS_YIELD_RULE", "inventory.publish_needs_yield_rule", HttpStatus.CONFLICT),
    REDIS_UNAVAILABLE("REDIS_UNAVAILABLE", "error.redis_unavailable", HttpStatus.INTERNAL_SERVER_ERROR),
    REPORT_NOT_FOUND("REPORT_NOT_FOUND", "moderation.report_not_found", HttpStatus.NOT_FOUND),
    REPORT_TARGET_NOT_FOUND("REPORT_TARGET_NOT_FOUND", "community.report_target_not_found", HttpStatus.NOT_FOUND),
    RESOURCE_NOT_FOUND(null, "error.not_found", HttpStatus.NOT_FOUND),
    REVIEW_ALREADY_EXISTS("REVIEW_ALREADY_EXISTS", "review.already_submitted", HttpStatus.CONFLICT),
    REVIEW_BOOKING_NOT_ELIGIBLE("REVIEW_BOOKING_NOT_ELIGIBLE", "review.reservation_not_eligible", HttpStatus.CONFLICT),
    REVIEW_BOOKING_NOT_FOUND("REVIEW_BOOKING_NOT_FOUND", "review.booking_not_found", HttpStatus.NOT_FOUND),
    REVIEW_EDIT_LIMIT("REVIEW_EDIT_LIMIT", "review.edit_limit_2", HttpStatus.CONFLICT),
    REVIEW_NOT_FOUND("REVIEW_NOT_FOUND", "review.not_found", HttpStatus.NOT_FOUND),
    SLOT_ALREADY_EXISTS("SLOT_ALREADY_EXISTS", "Khung giờ này đã được tạo cho cụm sân.", HttpStatus.CONFLICT),
    SLOT_UNAVAILABLE(null, "error.data_conflict", HttpStatus.CONFLICT),
    SPORT_CODE_EXISTS("SPORT_CODE_EXISTS", "inventory.sport_code_exists", HttpStatus.CONFLICT),
    TAX_TREATMENT_NOT_CONFIGURED(
            "TAX_TREATMENT_NOT_CONFIGURED",
            "Chưa có hồ sơ phân loại thuế và mức thuế được phê duyệt; không thể phát hành hóa đơn với thuế suất mặc định.",
            HttpStatus.CONFLICT),
    TOKEN_ALREADY_CONSUMED(null, "error.data_conflict", HttpStatus.CONFLICT),
    TOKEN_EXPIRED(null, "error.bad_request", HttpStatus.GONE),
    UNAUTHENTICATED(null, "auth.session_required", HttpStatus.UNAUTHORIZED),
    UNIT_CODE_EXISTS("UNIT_CODE_EXISTS", "inventory.unit_code_exists", HttpStatus.CONFLICT),
    UNIT_HAS_ACTIVE_ORDERS("UNIT_HAS_ACTIVE_ORDERS", "inventory.unit_busy_active_orders", HttpStatus.CONFLICT),
    UNIT_HAS_UNTRANSFERABLE_ORDERS("UNIT_HAS_UNTRANSFERABLE_ORDERS", "inventory.unit_cannot_reassign_full", HttpStatus.CONFLICT),
    UNIT_LAST_ACTIVE("UNIT_LAST_ACTIVE", "inventory.unit_last_active_guard", HttpStatus.CONFLICT),
    UNSUPPORTED_MEDIA("UNSUPPORTED_MEDIA", "error.unsupported_media", HttpStatus.UNSUPPORTED_MEDIA_TYPE),
    VALIDATION_FAILED("VALIDATION_FAILED", "error.validation.generic", HttpStatus.BAD_REQUEST),
    VENUE_CLOSED("VENUE_CLOSED", "booking.venue_closed_in_window", HttpStatus.CONFLICT),
    VENUE_FLOOR_VERSION_CONFLICT("VENUE_FLOOR_VERSION_CONFLICT", "masterfloor.version_conflict", HttpStatus.CONFLICT);

    private final String code;
    private final String message;
    private final String vietnameseMessage;
    private final HttpStatus statusCode;

    ErrorCode(String code, String message, HttpStatus statusCode) {
        this(code, message, null, statusCode);
    }

    ErrorCode(String code, String message, String vietnameseMessage, HttpStatus statusCode) {
        this.code = code;
        this.message = message;
        this.vietnameseMessage = vietnameseMessage;
        this.statusCode = statusCode;
    }

    public String getCode() {
        return code;
    }

    public String getMessage() {
        if (vietnameseMessage != null) {
            return Messages.isEnglish() ? message : vietnameseMessage;
        }
        return Messages.get(message);
    }

    public HttpStatus getStatusCode() {
        return statusCode;
    }

    /** Migration bridge for independently owned callers; never invents a status or error code. */
    static ErrorCode fromLegacy(String code, HttpStatus status) {
        return Arrays.stream(values())
                .filter(error -> Objects.equals(error.code, code) && error.statusCode == status)
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Unregistered error contract: " + code + " / " + status));
    }
}
