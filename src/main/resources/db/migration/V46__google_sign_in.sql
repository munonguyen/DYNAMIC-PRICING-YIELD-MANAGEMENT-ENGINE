CREATE TABLE google_account_links (
    google_subject VARCHAR(255) PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    linked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE google_login_flows (
    id UUID PRIMARY KEY,
    state_hash CHAR(64) UNIQUE,
    proof_hash CHAR(64) NOT NULL,
    pkce_verifier VARCHAR(64) NOT NULL,
    nonce VARCHAR(64) NOT NULL,
    platform VARCHAR(8) NOT NULL CHECK (platform IN ('WEB','MOBILE')),
    link_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    ticket_hash CHAR(64) UNIQUE,
    google_subject VARCHAR(255),
    email VARCHAR(254),
    first_name VARCHAR(80),
    last_name VARCHAR(80)
);

CREATE INDEX idx_google_login_flows_expiry ON google_login_flows(expires_at);
