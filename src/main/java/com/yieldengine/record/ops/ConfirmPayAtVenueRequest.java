package com.yieldengine.record.ops;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Contact ownership is checked server-side before direct confirmation. */
public record ConfirmPayAtVenueRequest(
        @NotBlank @Size(max = 150) String customerName,
        @NotBlank @Size(max = 25) String customerPhone,
        @NotBlank @Email @Size(max = 160) String customerEmail,
        Boolean needVatInvoice,
        @Size(max = 200) String vatCompanyName,
        @Size(max = 20) String vatTaxCode,
        @Size(max = 500) String bookingNote
) {
}
