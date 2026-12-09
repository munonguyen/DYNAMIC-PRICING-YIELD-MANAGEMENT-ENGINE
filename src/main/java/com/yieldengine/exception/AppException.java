package com.yieldengine.exception;

import org.springframework.http.HttpStatus;

import java.util.Objects;

/** An application failure whose public contract is defined by the shared error catalog. */
public class AppException extends RuntimeException {
    private final ErrorCode error;

    public AppException(ErrorCode error) {
        this(error, Objects.requireNonNull(error, "error").getMessage());
    }

    public AppException(ErrorCode error, String message) {
        super(message);
        this.error = Objects.requireNonNull(error, "error");
    }

    /** Retains the status semantics of specialized exception classes. */
    protected AppException(ErrorCode error, ErrorCode category, String message) {
        this(error, message);
        if (error.getStatusCode() != category.getStatusCode()) {
            throw new IllegalArgumentException("Error " + error + " does not belong to " + category);
        }
    }

    public ErrorCode getError() {
        return error;
    }

    /** Compatibility getter for existing handlers and clients of this Java API. */
    public String getErrorCode() {
        return error.getCode();
    }

    /** Compatibility getter; the catalog remains the only owner of the status. */
    public HttpStatus getStatus() {
        return error.getStatusCode();
    }

    /** @deprecated Use a typed ErrorCode. Retained for independently reserved source callers. */
    @Deprecated
    public AppException(String errorCode, String message, HttpStatus status) {
        this(ErrorCode.fromLegacy(errorCode, status), message);
    }
}
