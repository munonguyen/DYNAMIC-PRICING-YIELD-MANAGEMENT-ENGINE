package com.yieldengine.record.pagination;

/** Validated zero-based pagination. Reject invalid requests instead of silently changing them. */
public record PageWindow(int page, int size) {
    public static final int DEFAULT_SIZE = 20;
    public static final int MAX_SIZE = 100;
    public static final long MAX_OFFSET = 1_000_000;

    public PageWindow {
        if (page < 0 || size < 1 || size > MAX_SIZE || (long) page * size > MAX_OFFSET) {
            throw new IllegalArgumentException(
                    "page must be nonnegative, size must be 1..100, and offset must not exceed"
                            + " 1000000");
        }
    }

    public long offset() {
        return (long) page * size;
    }
}
