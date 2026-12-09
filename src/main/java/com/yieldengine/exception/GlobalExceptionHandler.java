package com.yieldengine.exception;

import com.yieldengine.i18n.Messages;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler({HttpMessageNotReadableException.class, ServletRequestBindingException.class,
            MethodArgumentTypeMismatchException.class, org.springframework.web.multipart.support.MissingServletRequestPartException.class})
    public ResponseEntity<ErrorResponse> handleInvalidRequest(Exception ex, HttpServletRequest request) {
        return buildResponse(ErrorCode.BAD_REQUEST, request);
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorResponse> handleMissingRoute(NoResourceFoundException ex, HttpServletRequest request) {
        return buildResponse(ErrorCode.NOT_FOUND, request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleUnsupportedMedia(HttpMediaTypeNotSupportedException ex, HttpServletRequest request) {
        return buildResponse(ErrorCode.UNSUPPORTED_MEDIA, request);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> handleUnsupportedMethod(HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        var response = buildResponse(ErrorCode.METHOD_NOT_ALLOWED, request);
        return ResponseEntity.status(response.getStatusCode()).headers(ex.getHeaders()).body(response.getBody());
    }

    @ExceptionHandler(AppException.class)
    public ResponseEntity<ErrorResponse> handleAppException(AppException ex, HttpServletRequest request) {
        ErrorCode error = ex.getError();
        log.warn("Application exception: {} (status: {}, code: {})", ex.getMessage(), error.getStatusCode(), error.getCode());
        return buildResponse(error, ex.getMessage(), request, null);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ErrorResponse> handleIllegalArgument(IllegalArgumentException ex, HttpServletRequest request) {
        log.warn("Invalid argument on {}: {}", request.getRequestURI(), ex.getMessage());
        return buildResponse(ErrorCode.INVALID_ARGUMENT, ex.getMessage(), request, null);
    }

    @ExceptionHandler(IllegalStateException.class)
    public ResponseEntity<ErrorResponse> handleIllegalState(IllegalStateException ex, HttpServletRequest request) {
        log.warn("Illegal state on {}: {}", request.getRequestURI(), ex.getMessage());
        return buildResponse(ErrorCode.ILLEGAL_STATE, ex.getMessage(), request, null);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> handleDataIntegrityViolation(DataIntegrityViolationException ex, HttpServletRequest request) {
        log.warn("Database integrity/exclusion constraint triggered on {}: {}", request.getRequestURI(), ex.getMostSpecificCause().getMessage());
        return buildResponse(ErrorCode.DATA_CONFLICT, request);
    }

    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handleOptimisticLock(OptimisticLockingFailureException ex, HttpServletRequest request) {
        log.warn("Optimistic locking conflict on path: {}", request.getRequestURI());
        return buildResponse(ErrorCode.OPTIMISTIC_LOCK, request);
    }

    @ExceptionHandler(PessimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> handlePessimisticLock(PessimisticLockingFailureException ex, HttpServletRequest request) {
        log.warn("Lock contention conflict on path {}: {}", request.getRequestURI(), ex.getMessage());
        return buildResponse(ErrorCode.LOCK_CONTENTION, request);
    }

    @ExceptionHandler(DataAccessException.class)
    public ResponseEntity<ErrorResponse> handleDataAccessException(DataAccessException ex, HttpServletRequest request) {
        log.error("Database connectivity or query failure on {}: {}", request.getRequestURI(), ex.getMessage());
        return buildResponse(ErrorCode.DB_UNAVAILABLE, request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> handleValidationException(MethodArgumentNotValidException ex, HttpServletRequest request) {
        Map<String, String> errors = new LinkedHashMap<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            errors.put(fieldError.getField(), localizeConstraintMessage(fieldError.getDefaultMessage()));
        }
        ex.getBindingResult().getGlobalErrors()
                .forEach(globalErr -> errors.put(globalErr.getObjectName(), localizeConstraintMessage(globalErr.getDefaultMessage())));

        String summary = errors.entrySet().stream()
                .limit(2)
                .map(entry -> Messages.fieldLabel(entry.getKey()) + ": " + entry.getValue())
                .collect(Collectors.joining(" • "));
        String message = summary.isBlank()
                ? Messages.get("error.validation.generic")
                : Messages.get("error.validation.summary", summary);
        return buildResponse(ErrorCode.VALIDATION_FAILED, message, request, errors);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> handleGenericException(Exception ex, HttpServletRequest request) {
        log.error("Unhandled exception processing request: {}", request.getRequestURI(), ex);
        boolean isRedis = ex.getMessage() != null && ex.getMessage().contains("Redis");
        ErrorCode error = isRedis ? ErrorCode.REDIS_UNAVAILABLE : ErrorCode.INTERNAL_ERROR;
        return buildResponse(error, request);
    }

    private static String localizeConstraintMessage(String raw) {
        if (raw == null || raw.isBlank()) return Messages.get("validation.invalid");
        String lower = raw.toLowerCase();
        if (lower.contains("must not be blank") || lower.contains("must not be null") || lower.contains("must not be empty")) {
            return Messages.get("validation.required");
        }
        if (lower.contains("well-formed email")) {
            return Messages.get("validation.email");
        }
        if (lower.contains("size must be between")) {
            return Messages.get("validation.size", raw.replace("size must be between ", "").replace(" and ", "–"));
        }
        if (lower.contains("must be greater than or equal to")) {
            return Messages.get("validation.min", raw.replaceAll(".*to\\s+", ""));
        }
        if (lower.contains("must be less than or equal to")) {
            return Messages.get("validation.max", raw.replaceAll(".*to\\s+", ""));
        }
        return raw;
    }

    private ResponseEntity<ErrorResponse> buildResponse(
            ErrorCode error,
            HttpServletRequest request
    ) {
        return buildResponse(error, error.getMessage(), request, null);
    }

    private ResponseEntity<ErrorResponse> buildResponse(
            ErrorCode error,
            String message,
            HttpServletRequest request,
            Map<String, String> validationErrors
    ) {
        var status = error.getStatusCode();
        ErrorResponse errorResponse = ErrorResponse.builder()
                .timestamp(Instant.now())
                .status(status.value())
                .error(status.getReasonPhrase())
                .code(error.getCode())
                .message(message)
                .path(request.getRequestURI())
                .validationErrors(validationErrors)
                .build();
        return ResponseEntity.status(status).body(errorResponse);
    }
}
