package com.yieldengine.record.ops;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;
public record CreateQrPaymentRequest(
        @NotNull UUID reservationId,
        @NotNull @Min(1) Long amount,
        @NotBlank @Size(max = 150) String customerName,
        @NotBlank @Size(max = 25) String customerPhone,
        @NotBlank @Email @Size(max = 160) String customerEmail,
        Boolean needVatInvoice,
        String vatCompanyName,
        String vatTaxCode,
        String bookingNote
) {
}
