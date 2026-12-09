package com.yieldengine.pagination;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.mongo.document.*;
import com.yieldengine.mongo.repository.*;
import com.yieldengine.mongo.store.*;
import com.yieldengine.record.pagination.PageWindow;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

import java.util.*;

/** Query-contract tests only; real MongoDB behavior is not claimed by this suite. */
class MongoPaginationTest {
    @Test
    void auditCountIsUnpagedWhileRowsUseStableSortAndOffset() {
        var mongo = mock(MongoTemplate.class);
        when(mongo.count(any(Query.class), eq(AuditLogDocument.class)))
                .thenAnswer(
                        call -> {
                            Query count = call.getArgument(0);
                            assertEquals(0, count.getSkip());
                            assertEquals(0, count.getLimit());
                            return 75L;
                        });
        when(mongo.find(any(Query.class), eq(AuditLogDocument.class))).thenReturn(List.of());
        var store =
                new MongoAuditLogStore(
                        mock(AuditLogMongoRepository.class), mongo, new ObjectMapper());
        var result =
                store.pageAdminAuditLogs(
                        "LOGIN", UUID.randomUUID(), "literal.*", new PageWindow(2, 20));
        assertEquals(75, result.totalElements());
        assertEquals(4, result.totalPages());
        var captured = ArgumentCaptor.forClass(Query.class);
        verify(mongo).find(captured.capture(), eq(AuditLogDocument.class));
        Query query = captured.getValue();
        assertEquals(40, query.getSkip());
        assertEquals(20, query.getLimit());
        assertEquals(-1, query.getSortObject().get("createdAt"));
        assertEquals(-1, query.getSortObject().get("id"));
        String predicate = query.getQueryObject().toJson();
        assertTrue(predicate.contains("tenantId"));
        assertTrue(predicate.contains("LOGIN"));
    }

    @Test
    void notificationQueryKeepsOwnerScopeAndUnreadInBothCountAndRows() {
        var mongo = mock(MongoTemplate.class);
        UUID user = UUID.randomUUID();
        when(mongo.count(any(Query.class), eq(UserNotificationDocument.class)))
                .thenAnswer(
                        call -> {
                            Query q = call.getArgument(0);
                            assertEquals(0, q.getSkip());
                            assertEquals(0, q.getLimit());
                            assertEquals(user.toString(), q.getQueryObject().get("userId"));
                            assertEquals("STAFF", q.getQueryObject().get("roleScope"));
                            assertEquals(false, q.getQueryObject().get("read"));
                            return 21L;
                        });
        when(mongo.find(any(Query.class), eq(UserNotificationDocument.class)))
                .thenReturn(List.of());
        var store =
                new MongoUserNotificationStore(mock(UserNotificationMongoRepository.class), mongo);
        var result = store.pageForUser(user, "STAFF", true, new PageWindow(1, 20));
        assertEquals(21, result.totalElements());
        var captured = ArgumentCaptor.forClass(Query.class);
        verify(mongo).find(captured.capture(), eq(UserNotificationDocument.class));
        assertEquals(20, captured.getValue().getSkip());
        assertEquals(20, captured.getValue().getLimit());
    }
}
