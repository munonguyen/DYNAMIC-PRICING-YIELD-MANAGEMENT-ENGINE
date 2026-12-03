package com.yieldengine.security.turnstile;

import com.yieldengine.exception.AppException;
import com.yieldengine.i18n.Messages;
import org.springframework.http.HttpStatus;

final class TurnstileErrors {
    private TurnstileErrors() {}
    static AppException required() {
        return new AppException("AUTH_TURNSTILE_REQUIRED", Messages.isEnglish()
                ? "Complete the security verification before signing in."
                : "Vui lòng hoàn tất xác minh bảo mật trước khi đăng nhập.", HttpStatus.FORBIDDEN);
    }
    static AppException invalid() {
        return new AppException("AUTH_TURNSTILE_INVALID", Messages.isEnglish()
                ? "Security verification expired or was not accepted. Please verify again."
                : "Xác minh bảo mật đã hết hạn hoặc không hợp lệ. Vui lòng xác minh lại.", HttpStatus.FORBIDDEN);
    }
    static AppException unavailable() {
        return new AppException("AUTH_TURNSTILE_UNAVAILABLE", Messages.isEnglish()
                ? "Security verification is temporarily unavailable. Please try again."
                : "Xác minh bảo mật tạm thời chưa sẵn sàng. Vui lòng thử lại.", HttpStatus.SERVICE_UNAVAILABLE);
    }
}
