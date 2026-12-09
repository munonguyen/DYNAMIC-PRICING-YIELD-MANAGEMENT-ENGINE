package com.yieldengine.controller.accountant;

import com.yieldengine.record.refund.RefundRecords.*;
import com.yieldengine.service.CustomerRefundService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/finance/refunds")
@RequiredArgsConstructor
public class CustomerRefundController {
    private final CustomerRefundService refunds;

    @GetMapping
    public ResponseEntity<List<RefundObligation>> list(@RequestParam(required=false) UUID tenantId,
            @RequestParam(defaultValue="true") boolean pendingOnly,
            @RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="50") int size) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(refunds.list(tenantId,pendingOnly,page,size));
    }

    @GetMapping("/{id}/receipts")
    public ResponseEntity<List<BankRefundReceipt>> receipts(@PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(refunds.receipts(id));
    }

    @PostMapping("/{id}/receipts")
    public ResponseEntity<BankRefundReceipt> record(@PathVariable UUID id,@Valid @RequestBody RecordBankRefund request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(refunds.record(id,request));
    }
}
