package com.yieldengine.service;

import com.yieldengine.service.payos.PayOsCollectionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CommissionDebtService {
    private final PayOsCollectionService payOs;
    public record DebtQr(String reference,String payload,long amount,Instant expiresAt,boolean sandbox) {}
    public DebtQr issue(UUID tenant) {
        var link=payOs.createDebt(tenant);
        return new DebtQr(link.reference(),link.qrCode(),link.amount(),link.expiresAt(),false);
    }
}
