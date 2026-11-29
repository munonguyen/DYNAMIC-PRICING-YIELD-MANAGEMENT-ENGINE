package com.yieldengine.record.finance;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record IssueVatInvoiceRequest(
        @NotBlank @Size(max = 60) String invoiceNumber,
        @Size(max = 200) String companyName,
        @Size(max = 20) String taxCode,
        @Size(max = 240) String note
) {}

