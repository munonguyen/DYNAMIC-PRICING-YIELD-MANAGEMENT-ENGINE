package com.yieldengine.exception;

public class BusinessConflictException extends AppException {
    public BusinessConflictException(String message) {
        super(ErrorCode.BUSINESS_CONFLICT, message);
    }

    public BusinessConflictException(ErrorCode error) {
        this(error, error.getMessage());
    }

    public BusinessConflictException(ErrorCode error, String message) {
        super(error, ErrorCode.BUSINESS_CONFLICT, message);
    }

    /** @deprecated Use a typed ErrorCode. Retained for independently reserved source callers. */
    @Deprecated
    public BusinessConflictException(String errorCode, String message) {
        this(ErrorCode.fromLegacy(errorCode, ErrorCode.BUSINESS_CONFLICT.getStatusCode()), message);
    }
}
