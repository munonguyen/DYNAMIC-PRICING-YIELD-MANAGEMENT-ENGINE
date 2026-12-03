-- Profile ownership and checkout phone proof are separate business facts.
ALTER TABLE users ADD COLUMN email_verification_source varchar(20);
ALTER TABLE users ADD CONSTRAINT ck_users_email_verification_source
    CHECK (email_verification_source IS NULL OR email_verification_source IN ('EMAIL_OTP', 'GOOGLE_OIDC'));
ALTER TABLE account_verification_challenges DROP CONSTRAINT ck_contact_verification_purpose;
ALTER TABLE account_verification_challenges ADD CONSTRAINT ck_contact_verification_purpose
    CHECK ((purpose IN ('PROFILE', 'REGISTRATION') AND reservation_id IS NULL)
        OR (purpose = 'CHECKOUT' AND reservation_id IS NOT NULL));
-- Existing timestamps are intentionally not backfilled as trusted delivery proof.
