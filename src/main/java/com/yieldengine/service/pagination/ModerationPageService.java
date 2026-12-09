package com.yieldengine.service.pagination;

import com.yieldengine.record.community.*;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.pagination.ModerationPageRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class ModerationPageService {
    private final ModerationPageRepository repository;

    public PageResponse<CommunityPostDto> posts(PageWindow window) {
        return repository.posts(window);
    }

    public PageResponse<CommunityCommentDto> comments(PageWindow window) {
        return repository.comments(window);
    }

    public PageResponse<ModerationReportDto> reports(PageWindow window) {
        return repository.reports(window);
    }
}
