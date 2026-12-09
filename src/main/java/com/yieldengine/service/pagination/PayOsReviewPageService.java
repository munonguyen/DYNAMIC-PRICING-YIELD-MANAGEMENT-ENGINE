package com.yieldengine.service.pagination;

import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.PayOsPaymentRepository.Review;
import com.yieldengine.repository.pagination.PayOsReviewPageRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@RequiredArgsConstructor
public class PayOsReviewPageService {
    private final PayOsReviewPageRepository repository;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<Review> page(String q, PageWindow window) {
        return repository.read(q, window);
    }
}
