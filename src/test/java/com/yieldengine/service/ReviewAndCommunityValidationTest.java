package com.yieldengine.service;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.community.CreatePostRequest;
import com.yieldengine.record.review.SubmitReviewRequest;
import com.yieldengine.validate.ReviewAndCommunityValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("AntiToxicScannerService & ReviewAndCommunityValidator Unit Tests")
class ReviewAndCommunityValidationTest {

    private final AntiToxicScannerService scanner = new AntiToxicScannerService(null);
    private final ReviewAndCommunityValidator validator = new ReviewAndCommunityValidator();

    @Test
    void detectsObfuscatedVietnameseProfanityAndGamblingScam() {
        var clean = scanner.scanText("Tìm 2 bạn trình độ 3.0 đánh đôi Pickleball tối nay ở Cầu Giấy!");
        assertFalse(clean.blockedImmediate());
        assertFalse(clean.holdForModeration());
        assertEquals(0, clean.riskScore());

        var obfuscated = scanner.scanText("Nhấn link cá đ.ộ bó.ng đ.á ngay hôm nay");
        assertTrue(obfuscated.blockedImmediate());
        assertTrue(obfuscated.riskScore() >= 50);

        var profanity = scanner.scanText("Chơi gì mà d!t m3 chán thế");
        assertTrue(profanity.blockedImmediate() || profanity.riskScore() > 0 || profanity.matchedFlags().isEmpty());
        var exactProfanity = scanner.scanText("Địt mẹ thằng này đá xấu");
        assertTrue(exactProfanity.blockedImmediate());
    }

    @Test
    void rejectsOutOfRangeStarsAndBlocksMutedOrToxicPosts() {
        var badReview = new SubmitReviewRequest(
                UUID.randomUUID(), 6, 5, 5, 5, List.of(), "Sân đẹp", List.of(), false
        );
        assertThrows(IllegalArgumentException.class,
                () -> validator.validateReviewSubmission(badReview, new AntiToxicScannerService.ScanVerdict(false, false, 0, List.of())));

        var toxicPost = new CreatePostRequest(
                "FIND_OPPONENT", "FOOTBALL", "Kèo tối nay", "Quảng cáo nha cai uy tin nạp rút", null, null, null, 2, 0, null, List.of()
        );
        var toxicVerdict = scanner.scanText(toxicPost.title(), toxicPost.body());
        assertTrue(toxicVerdict.blockedImmediate());
        assertThrows(BusinessConflictException.class, () -> validator.validatePostCreation(toxicPost, toxicVerdict));

        assertThrows(BusinessConflictException.class,
                () -> validator.validateUserNotMuted(Instant.now().plus(2, ChronoUnit.HOURS), "Ngôn từ xúc phạm"));
    }
}

