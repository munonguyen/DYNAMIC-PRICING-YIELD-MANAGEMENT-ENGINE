package com.yieldengine.pagination;

import static org.junit.jupiter.api.Assertions.*;

import com.yieldengine.record.pagination.*;

import org.junit.jupiter.api.Test;

import java.util.List;

class PageResponseTest {
    @Test
    void validatesBoundsAndOverflowBeforeQuerying() {
        for (int[] invalid : new int[][] {{-1, 20}, {0, 0}, {0, 101}, {Integer.MAX_VALUE, 100}})
            assertThrows(
                    IllegalArgumentException.class, () -> new PageWindow(invalid[0], invalid[1]));
        assertEquals(1_000_000L, new PageWindow(10_000, 100).offset());
    }

    @Test
    void emptyAndBeyondLastPagesKeepTheRealTotal() {
        var empty = PageResponse.of(List.of(), new PageWindow(0, 20), 0);
        assertEquals(0, empty.totalPages());
        assertFalse(empty.hasNext());
        assertFalse(empty.hasPrevious());
        var beyond = PageResponse.of(List.of(), new PageWindow(4, 20), 21);
        assertEquals(21, beyond.totalElements());
        assertEquals(2, beyond.totalPages());
        assertFalse(beyond.hasNext());
        assertTrue(beyond.hasPrevious());
    }

    @Test
    void metadataAndMappingPreservePageIdentity() {
        var page = PageResponse.of(List.of(1, 2), new PageWindow(0, 2), 5).map(Object::toString);
        assertEquals(List.of("1", "2"), page.items());
        assertEquals(3, page.totalPages());
        assertTrue(page.hasNext());
        assertThrows(UnsupportedOperationException.class, () -> page.items().add("3"));
    }
}
