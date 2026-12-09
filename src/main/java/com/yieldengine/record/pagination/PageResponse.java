package com.yieldengine.record.pagination;

import java.util.List;
import java.util.function.Function;

/** Explicit transport contract, independent of Spring's Page serialization. */
public record PageResponse<T>(
        List<T> items,
        int page,
        int size,
        long totalElements,
        long totalPages,
        boolean hasNext,
        boolean hasPrevious) {
    public PageResponse {
        items = List.copyOf(items);
    }

    public static <T> PageResponse<T> of(List<T> items, PageWindow window, long total) {
        if (total < 0 || items.size() > window.size())
            throw new IllegalArgumentException("Invalid page result");
        long pages = total / window.size() + (total % window.size() == 0 ? 0 : 1);
        return new PageResponse<>(
                items,
                window.page(),
                window.size(),
                total,
                pages,
                (long) window.page() + 1 < pages,
                window.page() > 0);
    }

    public <R> PageResponse<R> map(Function<? super T, ? extends R> mapper) {
        List<R> mapped = items.stream().<R>map(mapper).toList();
        return new PageResponse<>(
                mapped, page, size, totalElements, totalPages, hasNext, hasPrevious);
    }
}
