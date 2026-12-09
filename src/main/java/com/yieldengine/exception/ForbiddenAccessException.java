package com.yieldengine.exception;

public class ForbiddenAccessException extends AppException {
    public ForbiddenAccessException(String message) {
        super(ErrorCode.ACCESS_FORBIDDEN, message);
    }

    public ForbiddenAccessException(ErrorCode error) {
        this(error, error.getMessage());
    }

    public ForbiddenAccessException(ErrorCode error, String message) {
        super(error, ErrorCode.ACCESS_FORBIDDEN, message);
    }

    /** @deprecated Use a typed ErrorCode. Retained for independently reserved source callers. */
    @Deprecated
    public ForbiddenAccessException(String errorCode, String message) {
        this(ErrorCode.fromLegacy(errorCode, ErrorCode.ACCESS_FORBIDDEN.getStatusCode()), message);
    }
}
