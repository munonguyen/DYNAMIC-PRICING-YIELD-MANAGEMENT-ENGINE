package com.yieldengine.repository.custom;

import com.yieldengine.record.ops.CheckInHistoryItem;

import java.util.List;
import java.util.UUID;

/**
 * Custom PostgreSQL read queries for venue check-in audit history.
 */
public interface CheckInRepositoryCustom {

    List<CheckInHistoryItem> findCheckInHistory(UUID tenantId, String method, int limit);
}

