-- Additive, opt-in payment orchestration. Existing attempts keep their original handler.
CREATE TABLE payment_sagas (
    id uuid PRIMARY KEY DEFAULT arenapulse_uuid_v7(),
    order_code bigint NOT NULL UNIQUE REFERENCES payos_payment_links(order_code),
    state varchar(40) NOT NULL DEFAULT 'LINK_CREATING',
    version bigint NOT NULL DEFAULT 0,
    reason varchar(80),
    paid_at timestamptz,
    confirmed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE payment_saga_commands (
    id uuid PRIMARY KEY DEFAULT arenapulse_uuid_v7(),
    order_code bigint NOT NULL REFERENCES payment_sagas(order_code),
    inbox_id uuid REFERENCES payos_webhook_events(id),
    kind varchar(16) NOT NULL CHECK(kind IN ('CREATE_LINK','VERIFY','FINALIZE','RECONCILE','CANCEL_LINK')),
    effect_key varchar(160) NOT NULL UNIQUE,
    state varchar(16) NOT NULL DEFAULT 'READY' CHECK(state IN ('READY','RUNNING','DONE','FAILED')),
    attempts int NOT NULL DEFAULT 0,
    lease_token uuid,
    lease_until timestamptz,
    next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_error varchar(80),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX payment_saga_commands_ready ON payment_saga_commands(next_attempt_at,id) WHERE state IN ('READY','RUNNING');
ALTER TABLE payos_webhook_events ADD COLUMN verified_payload jsonb, ADD COLUMN bank_time timestamptz;
CREATE TABLE payment_collection_receipts (
    id uuid PRIMARY KEY DEFAULT arenapulse_uuid_v7(),
    inbox_id uuid NOT NULL UNIQUE REFERENCES payos_webhook_events(id),
    order_code bigint NOT NULL REFERENCES payment_sagas(order_code),
    payment_id uuid UNIQUE REFERENCES payments(id),
    tenant_id uuid NOT NULL REFERENCES tenants(id),
    reservation_id uuid,
    amount bigint NOT NULL CHECK(amount>0),
    eligible boolean NOT NULL,
    review_reason varchar(80),
    disposition varchar(16) NOT NULL DEFAULT 'UNALLOCATED' CHECK(disposition IN ('UNALLOCATED','ALLOCATED','REFUND_REQUIRED')),
    refund_obligation_id uuid UNIQUE REFERENCES payments(id),
    bank_time timestamptz NOT NULL,
    verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX payment_receipts_reservation ON payment_collection_receipts(reservation_id);
CREATE FUNCTION fn_payment_receipt_identity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF ROW(NEW.id,NEW.inbox_id,NEW.order_code,NEW.payment_id,NEW.tenant_id,NEW.reservation_id,NEW.amount,NEW.bank_time,NEW.verified_at,NEW.eligible,NEW.review_reason)
       IS DISTINCT FROM ROW(OLD.id,OLD.inbox_id,OLD.order_code,OLD.payment_id,OLD.tenant_id,OLD.reservation_id,OLD.amount,OLD.bank_time,OLD.verified_at,OLD.eligible,OLD.review_reason) THEN
        RAISE EXCEPTION 'Collection receipt identity and amount are immutable';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER payment_receipt_identity_immutable BEFORE UPDATE ON payment_collection_receipts
FOR EACH ROW EXECUTE FUNCTION fn_payment_receipt_identity_immutable();
CREATE TRIGGER payment_receipt_no_delete BEFORE DELETE ON payment_collection_receipts
FOR EACH ROW EXECUTE FUNCTION fn_prevent_append_only_mutation();
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_account_code_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_account_code_check CHECK(account_code IN (
    'GATEWAY_CLEARING','PLATFORM_ESCROW_LIABILITY','VENUE_PAYABLE','PLATFORM_COMMISSION_REVENUE',
    'CUSTOMER_REFUND_PAYABLE','FORFEITED_DEPOSIT_REVENUE','CUSTOMER_UNALLOCATED_FUNDS'));
ALTER TABLE outbox_events ADD COLUMN lease_token uuid;
