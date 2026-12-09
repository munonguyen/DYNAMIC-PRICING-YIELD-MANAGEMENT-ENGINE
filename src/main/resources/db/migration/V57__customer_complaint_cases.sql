CREATE TABLE customer_complaints (
    id UUID PRIMARY KEY,
    reservation_id UUID NOT NULL UNIQUE,
    slot_start TIMESTAMPTZ NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    opened_by UUID NOT NULL REFERENCES users(id),
    category VARCHAR(32) NOT NULL CHECK (category IN ('VENUE_UNAVAILABLE','SERVICE_QUALITY','PAYMENT','REFUND_DELAY','OTHER')),
    subject VARCHAR(160) NOT NULL,
    description VARCHAR(4000) NOT NULL,
    requested_amount BIGINT NOT NULL CHECK (requested_amount >= 0),
    approved_amount BIGINT NOT NULL DEFAULT 0 CHECK (approved_amount >= 0),
    status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','UNDER_REVIEW','NEEDS_INFORMATION','REFUND_APPROVED','REJECTED','RESOLVED')),
    bank_code VARCHAR(20) NOT NULL DEFAULT '',
    recipient_account VARCHAR(64) NOT NULL DEFAULT '',
    recipient_name VARCHAR(160) NOT NULL DEFAULT '',
    refund_obligation_id UUID REFERENCES payments(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    version INT NOT NULL DEFAULT 0,
    FOREIGN KEY (reservation_id,slot_start) REFERENCES reservations(id,slot_start)
);
CREATE INDEX customer_complaints_queue ON customer_complaints(status,created_at,id);
CREATE INDEX customer_complaints_owner ON customer_complaints(opened_by,created_at DESC);

CREATE TABLE customer_complaint_events (
    id UUID PRIMARY KEY,
    complaint_id UUID NOT NULL REFERENCES customer_complaints(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    actor_role VARCHAR(24) NOT NULL,
    action VARCHAR(32) NOT NULL,
    message VARCHAR(4000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX customer_complaint_events_case ON customer_complaint_events(complaint_id,created_at,id);
CREATE TRIGGER customer_complaint_events_append_only BEFORE UPDATE OR DELETE ON customer_complaint_events
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_append_only_mutation();

-- Private evidence: no public URL; every download repeats case ownership/finance authorization.
CREATE TABLE customer_complaint_evidence (
    id UUID PRIMARY KEY,
    complaint_id UUID NOT NULL REFERENCES customer_complaints(id),
    uploaded_by UUID NOT NULL REFERENCES users(id),
    filename VARCHAR(160) NOT NULL,
    content_type VARCHAR(64) NOT NULL CHECK (content_type IN ('image/png','image/jpeg','application/pdf')),
    content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880),
    sha256 CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX customer_complaint_evidence_case ON customer_complaint_evidence(complaint_id,created_at,id);
CREATE TRIGGER customer_complaint_evidence_append_only BEFORE UPDATE OR DELETE ON customer_complaint_evidence
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_append_only_mutation();
