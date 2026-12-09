-- Records bank refunds reconciled by finance staff; never initiates a bank transfer.
CREATE TABLE customer_refund_receipts (
    id UUID PRIMARY KEY,
    obligation_id UUID NOT NULL REFERENCES payments(id),
    payment_id UUID NOT NULL UNIQUE REFERENCES payments(id),
    reservation_id UUID NOT NULL,
    slot_start TIMESTAMPTZ NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    amount BIGINT NOT NULL CHECK (amount > 0),
    bank_code VARCHAR(20) NOT NULL,
    transfer_reference VARCHAR(100) NOT NULL,
    recipient_account VARCHAR(64) NOT NULL,
    recipient_name VARCHAR(160) NOT NULL,
    evidence_reference VARCHAR(240) NOT NULL,
    evidence_sha256 CHAR(64) NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
    transferred_at TIMESTAMPTZ NOT NULL,
    reconciled_by UUID NOT NULL REFERENCES users(id),
    reconciled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reconciliation_note VARCHAR(500) NOT NULL,
    FOREIGN KEY (reservation_id, slot_start) REFERENCES reservations(id, slot_start),
    UNIQUE (bank_code, transfer_reference)
);
CREATE INDEX customer_refund_receipts_obligation ON customer_refund_receipts(obligation_id);
CREATE TRIGGER customer_refund_receipts_append_only
    BEFORE UPDATE OR DELETE ON customer_refund_receipts
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_append_only_mutation();

-- Preserve gateway evidence. A finance receipt confirms only its own refund payment.
CREATE VIEW payment_confirmation_facts AS
SELECT p.*,
       COALESCE(p.gateway_verified_at,
           CASE WHEN p.payment_type='REFUND' AND p.status='SUCCESS'
                AND p.provider='MANUAL_BANK_REFUND' THEN receipt.reconciled_at END
       ) AS financially_confirmed_at,
       CASE WHEN p.gateway_verified_at IS NOT NULL THEN 'GATEWAY'
            WHEN receipt.id IS NOT NULL AND p.payment_type='REFUND'
                 AND p.status='SUCCESS' AND p.provider='MANUAL_BANK_REFUND'
            THEN 'ACCOUNTANT_BANK_RECONCILIATION' END AS confirmation_source
FROM payments p
LEFT JOIN customer_refund_receipts receipt ON receipt.payment_id=p.id
    AND receipt.tenant_id=p.tenant_id AND receipt.amount=p.amount;
