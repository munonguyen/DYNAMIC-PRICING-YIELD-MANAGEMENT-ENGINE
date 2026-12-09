package com.yieldengine.repository.pagination;

import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;

import lombok.RequiredArgsConstructor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

/**
 * Count and page share one filtered relation. Call within a read-only REPEATABLE_READ transaction.
 */
@Component
@RequiredArgsConstructor
public class JdbcPageReader {
    private final JdbcTemplate jdbc;

    public <T> PageResponse<T> read(PageSql query, PageWindow window, RowMapper<T> mapper) {
        long total =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM (" + query.body() + ") page_source",
                        Long.class,
                        query.arguments().toArray());
        if (window.offset() >= total) return PageResponse.of(List.of(), window, total);
        var arguments = new ArrayList<>(query.arguments());
        arguments.add(window.size());
        arguments.add(window.offset());
        var items = jdbc.query(query.ordered() + " LIMIT ? OFFSET ?", mapper, arguments.toArray());
        return PageResponse.of(items, window, total);
    }
}
