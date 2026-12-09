package com.yieldengine.exception;

public class InvalidTokenSignatureException extends AppException {
    public InvalidTokenSignatureException(String message) {
        super(ErrorCode.INVALID_TOKEN_SIGNATURE, message);
    }
}
