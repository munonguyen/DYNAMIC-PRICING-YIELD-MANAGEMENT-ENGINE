ALTER TABLE account_verification_challenges
    ADD COLUMN purpose varchar(16) NOT NULL DEFAULT 'PROFILE',
    ADD COLUMN reservation_id uuid,
    ADD COLUMN externally_delivered boolean NOT NULL DEFAULT false;

ALTER TABLE account_verification_challenges ADD CONSTRAINT ck_contact_verification_purpose
    CHECK (purpose IN ('PROFILE', 'CHECKOUT') AND (purpose <> 'CHECKOUT' OR reservation_id IS NOT NULL));

CREATE INDEX idx_contact_verification_grants
    ON account_verification_challenges(user_id, purpose, reservation_id, channel, target_value, verified_at DESC)
    WHERE externally_delivered = true AND verified_at IS NOT NULL;
CREATE INDEX idx_contact_verification_target_rate
    ON account_verification_challenges(channel, target_value, created_at DESC);
-- Legacy verification flags/challenges have no delivery evidence. Reverify one contact once;
-- sandbox or unknown delivery must never authorize a financial action.
