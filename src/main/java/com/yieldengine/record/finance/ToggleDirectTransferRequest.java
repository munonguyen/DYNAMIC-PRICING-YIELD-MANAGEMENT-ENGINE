package com.yieldengine.record.finance;

/**
 * Lessor request payload to enable or disable direct VietQR customer transfers after bank KYC approval.
 */
public record ToggleDirectTransferRequest(boolean enabled) {}

