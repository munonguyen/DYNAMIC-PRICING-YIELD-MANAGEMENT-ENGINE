-- Pending Firebase challenges have no external-delivery proof until a signed phone sign-in is verified.
CREATE TABLE firebase_phone_verification_proofs (
    challenge_id uuid PRIMARY KEY REFERENCES account_verification_challenges(id) ON DELETE CASCADE,
    verification_id_sha256 varchar(64) UNIQUE,
    firebase_uid varchar(128),
    auth_time timestamptz,
    token_sha256 varchar(64) UNIQUE,
    UNIQUE (firebase_uid, auth_time),
    CHECK ((firebase_uid IS NULL AND auth_time IS NULL AND token_sha256 IS NULL)
        OR (firebase_uid IS NOT NULL AND auth_time IS NOT NULL AND token_sha256 IS NOT NULL))
);
