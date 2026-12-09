package com.yieldengine.exception;

public class IdempotencyConflictException extends AppException {
    public IdempotencyConflictException(String message) {
        super(ErrorCode.IDEMPOTENCY_CONFLICT, message);
    }
}
