package com.yieldengine.exception;

public class UnauthorizedException extends AppException {
    public UnauthorizedException(String message) {
        super(ErrorCode.UNAUTHENTICATED, message);
    }

    public UnauthorizedException(ErrorCode error) {
        this(error, error.getMessage());
    }

    public UnauthorizedException(ErrorCode error, String message) {
        super(error, ErrorCode.UNAUTHENTICATED, message);
    }

    /** @deprecated Use a typed ErrorCode. Retained for independently reserved source callers. */
    @Deprecated
    public UnauthorizedException(String errorCode, String message) {
        this(ErrorCode.fromLegacy(errorCode, ErrorCode.UNAUTHENTICATED.getStatusCode()), message);
    }
}
