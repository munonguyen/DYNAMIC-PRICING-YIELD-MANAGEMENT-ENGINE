package com.yieldengine.repository.pagination;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Small predicate builder shared by count and row queries, with literal substring search. */
public final class PageFilters {
    private final StringBuilder sql = new StringBuilder();
    private final List<Object> values = new ArrayList<>();

    public PageFilters equal(String column, Object value) {
        if (value != null) {
            sql.append(" AND ").append(column).append(" = ?");
            values.add(value);
        }
        return this;
    }

    public PageFilters status(String column, String value) {
        return equal(column, normalizeStatus(value));
    }

    public PageFilters search(String value, String... columns) {
        if (value == null || value.isBlank()) return this;
        String trimmed = value.strip();
        if (trimmed.length() > 200)
            throw new IllegalArgumentException("Search text must not exceed 200 characters");
        String pattern =
                "%" + trimmed.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        sql.append(" AND (");
        for (int i = 0; i < columns.length; i++) {
            if (i > 0) sql.append(" OR ");
            sql.append(columns[i]).append(" ILIKE ?");
            values.add(pattern);
        }
        sql.append(")");
        return this;
    }

    public PageFilters predicate(String condition, Object value) {
        sql.append(" AND ").append(condition);
        values.add(value);
        return this;
    }

    public PageSql apply(String body, String orderBy) {
        return new PageSql(body + sql, orderBy, values);
    }

    public String sql() {
        return sql.toString();
    }

    public List<Object> values() {
        return List.copyOf(values);
    }

    public static String normalizeStatus(String value) {
        if (value == null || value.isBlank() || "ALL".equalsIgnoreCase(value.strip())) return null;
        return value.strip().toUpperCase(Locale.ROOT);
    }
}
