package com.yieldengine.service.pagination;

import com.yieldengine.record.ops.MyTicketResponse;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.pagination.TicketPageRepository;
import com.yieldengine.service.CustomerTicketReadService;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CustomerPageService {
    private final TicketPageRepository tickets;
    private final CustomerTicketReadService reader;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<MyTicketResponse> tickets(
            UUID user, boolean history, String status, String q, PageWindow window) {
        return tickets.tickets(user, history, status, q, window).map(reader::toTicket);
    }
}
