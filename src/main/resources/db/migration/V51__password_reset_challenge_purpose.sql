ALTER TABLE account_verification_challenges
    DROP CONSTRAINT ck_contact_verification_purpose;

ALTER TABLE account_verification_challenges
    ADD CONSTRAINT ck_contact_verification_purpose
        CHECK ((purpose IN ('PROFILE', 'REGISTRATION', 'PASSWORD_RESET') AND reservation_id IS NULL)
            OR (purpose = 'CHECKOUT' AND reservation_id IS NOT NULL));
