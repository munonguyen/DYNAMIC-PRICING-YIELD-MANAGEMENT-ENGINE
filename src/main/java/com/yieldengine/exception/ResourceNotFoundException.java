package com.yieldengine.exception;

public class ResourceNotFoundException extends AppException {
    public ResourceNotFoundException(String message) {
        super(ErrorCode.RESOURCE_NOT_FOUND, message);
    }

    public ResourceNotFoundException(ErrorCode error) {
        this(error, error.getMessage());
    }

    public ResourceNotFoundException(ErrorCode error, String message) {
        super(error, ErrorCode.RESOURCE_NOT_FOUND, message);
    }

    /** @deprecated Use a typed ErrorCode. Retained for independently reserved source callers. */
    @Deprecated
    public ResourceNotFoundException(String errorCode, String message) {
        this(ErrorCode.fromLegacy(errorCode, ErrorCode.RESOURCE_NOT_FOUND.getStatusCode()), message);
    }
}
