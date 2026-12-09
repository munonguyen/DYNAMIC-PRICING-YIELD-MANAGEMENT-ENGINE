package com.yieldengine.security.turnstile;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.AppException;

final class TurnstileErrors {
    private TurnstileErrors() {}
    static AppException required() {
        return new AppException(ErrorCode.AUTH_TURNSTILE_REQUIRED);
    }
    static AppException invalid() {
        return new AppException(ErrorCode.AUTH_TURNSTILE_INVALID);
    }
    static AppException unavailable() {
        return new AppException(ErrorCode.AUTH_TURNSTILE_UNAVAILABLE);
    }
}
