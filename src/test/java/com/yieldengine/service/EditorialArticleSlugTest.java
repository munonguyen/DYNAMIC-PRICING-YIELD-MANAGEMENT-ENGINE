package com.yieldengine.service;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;

class EditorialArticleSlugTest {
    @Test
    void preservesVietnameseWordsInDistinctPublicLinks() {
        UUID first = UUID.fromString("12345678-1234-4567-8000-123456789abc");
        UUID second = UUID.fromString("12345678-1234-4567-8000-123456789abd");

        String slug = EditorialArticleService.slug("Đánh giá sân cầu lông! ", first);
        assertEquals("danh-gia-san-cau-long-" + first, slug);
        assertNotEquals(slug, EditorialArticleService.slug("Đánh giá sân cầu lông!", second));
        assertEquals("bai-viet-" + first, EditorialArticleService.slug("★", first));
    }
}
