-- Provider owns the OTP. Retain existing account challenge ownership/purpose/expiry guards.
CREATE TABLE eotp_phone_challenges (
    challenge_id uuid PRIMARY KEY REFERENCES account_verification_challenges(id) ON DELETE CASCADE,
    request_id varchar(32) UNIQUE,
    credential_fingerprint varchar(64) NOT NULL,
    delivery_status varchar(16) NOT NULL DEFAULT 'starting'
        CHECK (delivery_status IN ('starting','queued','sending','sent','failed','expired')),
    last_checked_at timestamptz,
    failure_code varchar(48),
    provider_verified_at timestamptz,
    verify_state varchar(16) NOT NULL DEFAULT 'WAITING'
        CHECK (verify_state IN ('WAITING','VERIFYING','VERIFIED','REJECTED','UNKNOWN')),
    operation_id uuid,
    CHECK (request_id IS NULL OR request_id ~ '^[a-f0-9]{32}$')
);
