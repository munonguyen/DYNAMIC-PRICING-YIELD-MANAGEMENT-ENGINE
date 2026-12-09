package com.yieldengine.repository.pagination;

import java.util.List;

/** SQL fragments and ordering are server-authored; all filter values stay bound parameters. */
public record PageSql(String body, String orderBy, List<Object> arguments) {
    public PageSql {
        arguments = List.copyOf(arguments);
    }

    public String ordered() {
        return body + " ORDER BY " + orderBy;
    }
}
