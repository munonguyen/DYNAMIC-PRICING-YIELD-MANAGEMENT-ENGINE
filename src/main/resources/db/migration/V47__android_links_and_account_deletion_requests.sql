ALTER TABLE google_login_flows DROP CONSTRAINT google_login_flows_platform_check;
ALTER TABLE google_login_flows ADD CONSTRAINT google_login_flows_platform_check
    CHECK (platform IN ('WEB','MOBILE','ANDROID'));

CREATE TABLE account_deletion_requests (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_account_deletion_requests_requested_at ON account_deletion_requests(requested_at,id);
