-- =====================================================================================
-- Migration V33: Internal Role Community Access + Lessor Bank KYC & Personal Identity KYC
-- =====================================================================================

-- 1. Ensure ALL internal roles can participate in Community Hub and grant KYC verification to MODERATOR
UPDATE roles
SET name = 'Community Moderator & Identity/Bank KYC'
WHERE code = 'MODERATOR';

INSERT INTO permissions (code, description) VALUES
    ('KYC_VERIFY_BANK_AND_IDENTITY', 'Verify personal CCCD identity and Lessor payout/transfer bank accounts via KYC')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE (r.code IN ('STAFF', 'ACCOUNTANT') AND p.code IN ('COMMUNITY_POST', 'COMMUNITY_COMMENT'))
   OR (r.code IN ('MODERATOR', 'ADMIN') AND p.code = 'KYC_VERIFY_BANK_AND_IDENTITY')
ON CONFLICT DO NOTHING;

-- 2. Bank Verification & Direct-to-Lessor Transfer Configuration on tenants
ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS bank_name VARCHAR(120),
    ADD COLUMN IF NOT EXISTS bank_verified BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS bank_verified_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS bank_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS direct_transfer_enabled BOOLEAN NOT NULL DEFAULT true;

UPDATE tenants
SET
    bank_name = COALESCE(
        bank_name,
        CASE UPPER(COALESCE(bank_code, ''))
            WHEN 'VCB' THEN 'Vietcombank'
            WHEN 'TCB' THEN 'Techcombank'
            WHEN 'MB' THEN 'MB Bank'
            WHEN 'BIDV' THEN 'BIDV'
            WHEN 'ACB' THEN 'ACB'
            WHEN 'VPB' THEN 'VPBank'
            WHEN 'TPB' THEN 'TPBank'
            WHEN 'VIB' THEN 'VIB'
            ELSE COALESCE(NULLIF(bank_code, ''), 'Ngân hàng đối tác')
        END
    ),
    bank_verified = CASE
        WHEN status = 'ACTIVE' AND bank_account_number IS NOT NULL AND length(btrim(bank_account_number)) >= 6 THEN true
        ELSE bank_verified
    END,
    bank_verified_at = COALESCE(bank_verified_at, CASE WHEN status = 'ACTIVE' AND bank_account_number IS NOT NULL THEN now() ELSE NULL END),
    direct_transfer_enabled = COALESCE(direct_transfer_enabled, true)
WHERE bank_name IS NULL OR bank_verified = false;

-- 3. Lessor Bank Account Setting & Change Verification Queue (Approved by MODERATOR / ADMIN)
CREATE TABLE IF NOT EXISTS tenant_bank_kyc_requests (
    id                  UUID PRIMARY KEY,
    request_code        VARCHAR(36) NOT NULL UNIQUE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    submitted_by        UUID NOT NULL REFERENCES users(id),
    bank_code           VARCHAR(40) NOT NULL,
    bank_name           VARCHAR(120) NOT NULL,
    bank_account_number VARCHAR(40) NOT NULL,
    bank_account_holder VARCHAR(160) NOT NULL,
    branch_name         VARCHAR(160),
    representative_cccd VARCHAR(20) NOT NULL,
    representative_name VARCHAR(160) NOT NULL,
    tax_code            VARCHAR(20),
    proof_note          VARCHAR(400),
    holder_match_score  SMALLINT NOT NULL DEFAULT 0,
    auto_check_flags    JSONB NOT NULL DEFAULT '[]'::jsonb,
    status              TEXT NOT NULL DEFAULT 'PENDING_KYC_VERIFY'
                        CHECK (status IN ('PENDING_KYC_VERIFY', 'APPROVED', 'REJECTED')),
    reviewed_by         UUID REFERENCES users(id),
    review_note         VARCHAR(300),
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tenant_bank_kyc_tenant
    ON tenant_bank_kyc_requests (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_bank_kyc_pending
    ON tenant_bank_kyc_requests (status, created_at ASC)
    WHERE status = 'PENDING_KYC_VERIFY';

-- 4. Personal CCCD Identity Verification Queue (Verified by MODERATOR / ADMIN)
CREATE TABLE IF NOT EXISTS user_identity_kyc_submissions (
    id                UUID PRIMARY KEY,
    submission_code   VARCHAR(36) NOT NULL UNIQUE,
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    full_name         VARCHAR(160) NOT NULL,
    cccd_number       VARCHAR(20) NOT NULL,
    date_of_birth     DATE,
    gender            VARCHAR(12),
    permanent_address VARCHAR(255),
    verification_note VARCHAR(300),
    risk_flags        JSONB NOT NULL DEFAULT '[]'::jsonb,
    status            TEXT NOT NULL DEFAULT 'PENDING_KYC_VERIFY'
                      CHECK (status IN ('PENDING_KYC_VERIFY', 'VERIFIED', 'REJECTED')),
    verified_by       UUID REFERENCES users(id),
    review_note       VARCHAR(300),
    verified_at       TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_identity_kyc_user
    ON user_identity_kyc_submissions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_identity_kyc_pending
    ON user_identity_kyc_submissions (status, created_at ASC)
    WHERE status = 'PENDING_KYC_VERIFY';

-- Seed one initial PENDING Bank KYC request & one PENDING Personal Identity submission for immediate showcase
DO $$
DECLARE
    v_tenant UUID := '00000000-0000-0000-0000-000000000001';
    v_mgr UUID;
    v_usr UUID;
BEGIN
    SELECT ur.user_id INTO v_mgr FROM user_roles ur
        JOIN roles r ON r.id = ur.role_id
        WHERE r.code = 'MANAGER' AND ur.tenant_id = v_tenant AND ur.revoked_at IS NULL LIMIT 1;
    SELECT id INTO v_usr FROM users ORDER BY created_at ASC LIMIT 1;

    IF v_mgr IS NOT NULL THEN
        INSERT INTO tenant_bank_kyc_requests (
            id, request_code, tenant_id, submitted_by, bank_code, bank_name,
            bank_account_number, bank_account_holder, branch_name,
            representative_cccd, representative_name, tax_code, proof_note,
            holder_match_score, auto_check_flags, status
        ) VALUES (
            'e1000000-0000-0000-0000-000000000001',
            'BANK-20261129-001',
            v_tenant,
            v_mgr,
            'VCB',
            'Vietcombank',
            '0011004289686',
            'CTCP TO HOP THE THAO BACH KHOA HN',
            'Sở Giao Dịch Hà Nội',
            '001092004567',
            'TRẦN MINH ĐỨC',
            '0109887765',
            'Xác nhận đồng bộ tài khoản chuyên thu QR đặt sân trực tiếp từ người thuê.',
            98,
            '["CCCD_12_DIGITS_OK", "TAX_CODE_MOD11_OK", "HOLDER_MATCH_LEGAL_ENTITY"]'::jsonb,
            'PENDING_KYC_VERIFY'
        ) ON CONFLICT (id) DO NOTHING;
    END IF;

    IF v_usr IS NOT NULL THEN
        INSERT INTO user_identity_kyc_submissions (
            id, submission_code, user_id, full_name, cccd_number, date_of_birth, gender,
            permanent_address, verification_note, risk_flags, status
        ) VALUES (
            'e2000000-0000-0000-0000-000000000001',
            'KYC-USER-20261129-01',
            v_usr,
            'Nguyễn Minh Quân',
            '001096012345',
            DATE '1996-05-14',
            'MALE',
            'Phường Bách Khoa, Quận Hai Bà Trưng, Hà Nội',
            'Xác thực CCCD gắn chip để nhận huy hiệu uy tín khi tìm đối giao lưu.',
            '["CCCD_12_DIGITS_OK", "CCCD_DOB_GENDER_CONSISTENT"]'::jsonb,
            'PENDING_KYC_VERIFY'
        ) ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;

