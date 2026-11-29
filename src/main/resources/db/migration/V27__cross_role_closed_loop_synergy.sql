-- =====================================================================================
-- Migration V27: Cross-Role Closed-Loop Synergy (USER ⇄ STAFF ⇄ MANAGER ⇄ ACCOUNTANT ⇄ ADMIN)
-- =====================================================================================

-- 1. Relational Table for Lessor Payout Requests (MANAGER -> ACCOUNTANT settlement workflow)
CREATE TABLE IF NOT EXISTS partner_payout_requests (
    id               UUID PRIMARY KEY,
    request_code     VARCHAR(40) NOT NULL UNIQUE,
    tenant_id        UUID NOT NULL REFERENCES tenants(id),
    requested_by     UUID NOT NULL REFERENCES users(id),
    requested_amount BIGINT NOT NULL CHECK (requested_amount >= 1000),
    note             VARCHAR(300),
    status           VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                     CHECK (status IN ('PENDING', 'SETTLED', 'REJECTED')),
    settlement_id    UUID REFERENCES partner_settlements(id),
    requested_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_partner_payout_req_tenant_status
    ON partner_payout_requests (tenant_id, status, requested_at DESC);

-- 2. Link seeded customer bookings & reservations to actual `khach.thuesan` user account
--    and ensure CONFIRMED tickets have valid qr_jti & verified payment timestamps for QR/PIN check-in
DO $$
DECLARE
    real_customer_id UUID;
BEGIN
    SELECT id INTO real_customer_id FROM users WHERE username = 'khach.thuesan' LIMIT 1;

    IF real_customer_id IS NOT NULL THEN
        UPDATE bookings
        SET user_id = real_customer_id
        WHERE contact_email = 'khach.thuesan@arenapulse.vn'
           OR user_id = '20000000-0000-0000-0000-000000000001'::uuid;

        UPDATE reservations r
        SET user_id = b.user_id
        FROM bookings b
        WHERE r.booking_id = b.id
          AND (r.user_id IS NULL OR r.user_id = '20000000-0000-0000-0000-000000000001'::uuid);
    END IF;

    UPDATE payments
    SET gateway_verified_at = COALESCE(gateway_verified_at, created_at)
    WHERE status = 'SUCCESS' AND gateway_verified_at IS NULL;

    UPDATE reservations
    SET qr_jti = gen_random_uuid()
    WHERE status = 'CONFIRMED' AND qr_jti IS NULL;
END $$;

-- 3. Seed canonical APPROVED Lessor KYC records for the 4 active venues + 1 PENDING_REVIEW record
--    so ADMIN (KYC Governance) & ACCOUNTANT (Tax/Bank Audit) share 100% consistent legal records
INSERT INTO lessor_applications (
    id, reference_code, applicant_user_id, business_type, legal_entity_name,
    representative_full_name, representative_dob, representative_gender,
    cccd_number, cccd_issue_date, cccd_issue_place, contact_phone, contact_email,
    tax_code, business_license_number, business_license_issued_date,
    venue_name, venue_address, city, district, sport_codes, total_courts,
    property_right_type, property_document_number, pccc_certificate_number,
    fire_safety_confirmed, sport_safety_confirmed,
    bank_code, bank_account_number, bank_account_holder,
    proposed_deposit_percent, accepted_commission_rate, legal_commitments_accepted,
    validation_summary, status, reviewed_by, review_note, provisioned_tenant_id, reviewed_at, risk_score, internal_risk_flags
)
VALUES
(
    '66000000-0000-4000-8000-000000000001'::uuid,
    'KYC-2026-BK0001',
    (SELECT id FROM users WHERE username = 'chusan.bachkhoa' LIMIT 1),
    'ENTERPRISE',
    'Công ty Cổ phần Tổ hợp Thể thao Bách Khoa Hà Nội',
    'Trần Minh Đức', '1986-04-15', 'MALE',
    '001086012345', '2021-06-10', 'Cục Cảnh sát QLHC về TTXH', '0903112233', 'chusan.bachkhoa@arenapulse.vn',
    '0108126490', '0108126490', '2018-03-20',
    'Hệ Thống Quản Lý Sân Thể Thao Tiêu Chuẩn', 'Số 40 Tạ Quang Bửu, Bách Khoa', 'Hà Nội', 'Hai Bà Trưng',
    'PICKLEBALL,BADMINTON', 18,
    'LEASE_WITH_SUBLEASE', 'HD-BK-2024-01', 'PCCC-HBT-2024-88',
    true, true,
    'VCB', '0011004289686', 'CTCP TO HOP THE THAO BACH KHOA HN',
    35, 10.00, true,
    'OTP Verified • RiskScore=5 • Modulo-11 Tax Validated', 'APPROVED',
    (SELECT id FROM users WHERE username = 'admin.arenapulse' LIMIT 1),
    'Hồ sơ pháp nhân, PCCC và tài khoản ngân hàng Vietcombank hợp lệ.',
    '00000000-0000-0000-0000-000000000001'::uuid, NOW() - INTERVAL '60 days', 5, 'CLEAN'
),
(
    '66000000-0000-4000-8000-000000000002'::uuid,
    'KYC-2026-MD0002',
    (SELECT id FROM users WHERE username = 'chusan.mydinh' LIMIT 1),
    'ENTERPRISE',
    'Tập đoàn Vận hành Mỹ Đình Arena JSC',
    'Nguyễn Hoàng Hải', '1984-09-22', 'MALE',
    '001084023456', '2021-08-12', 'Cục Cảnh sát QLHC về TTXH', '0904223344', 'chusan.mydinh@arenapulse.vn',
    '0109245183', '0109245183', '2019-05-14',
    'Tập đoàn Vận hành Mỹ Đình Arena JSC', 'Khu liên hợp Thể thao Mỹ Đình', 'Hà Nội', 'Nam Từ Liêm',
    'FOOTBALL', 6,
    'PPP_CONCESSION', 'PPP-MD-2023-09', 'PCCC-NTL-2024-19',
    true, true,
    'BIDV', '21510003892715', 'TAP DOAN VAN HANH MY DINH ARENA JSC',
    35, 10.00, true,
    'OTP Verified • RiskScore=4 • Modulo-11 Tax Validated', 'APPROVED',
    (SELECT id FROM users WHERE username = 'admin.arenapulse' LIMIT 1),
    'Đủ điều kiện khai thác sân bóng 7v7 chuẩn FIFA và đối soát BIDV.',
    '00000000-0000-0000-0000-000000000002'::uuid, NOW() - INTERVAL '50 days', 4, 'CLEAN'
),
(
    '66000000-0000-4000-8000-000000000003'::uuid,
    'KYC-2026-WL0003',
    (SELECT id FROM users WHERE username = 'chusan.westlake' LIMIT 1),
    'ENTERPRISE',
    'Công ty TNHH Câu lạc bộ Thể thao Westlake Prestige',
    'Lê Bảo Ngọc', '1990-11-08', 'FEMALE',
    '001190034567', '2022-01-18', 'Cục Cảnh sát QLHC về TTXH', '0905334455', 'chusan.westlake@arenapulse.vn',
    '0109684327', '0109684327', '2020-07-02',
    'Westlake Prestige Sports Club', 'Đặng Thai Mai, Quảng An', 'Hà Nội', 'Tây Hồ',
    'TENNIS,PICKLEBALL', 4,
    'OWNERSHIP_CERT', 'GCN-TH-2022-77', 'PCCC-TH-2024-31',
    true, true,
    'TCB', '19038264915018', 'CTY TNHH CLB THE THAO WESTLAKE PRESTIGE',
    40, 10.00, true,
    'OTP Verified • RiskScore=6 • Modulo-11 Tax Validated', 'APPROVED',
    (SELECT id FROM users WHERE username = 'admin.arenapulse' LIMIT 1),
    'Đã xác minh quyền sử dụng đất và tài khoản Techcombank doanh nghiệp.',
    '00000000-0000-0000-0000-000000000003'::uuid, NOW() - INTERVAL '45 days', 6, 'CLEAN'
),
(
    '66000000-0000-4000-8000-000000000004'::uuid,
    'KYC-2026-SG0004',
    (SELECT id FROM users WHERE username = 'chusan.saigon' LIMIT 1),
    'ENTERPRISE',
    'Công ty Cổ phần Thể thao Nam Sài Gòn Athletic',
    'Phạm Quốc Tuấn', '1988-02-19', 'MALE',
    '079088045678', '2021-11-25', 'Cục Cảnh sát QLHC về TTXH', '0908667788', 'chusan.saigon@arenapulse.vn',
    '0316529408', '0316529408', '2021-02-10',
    'Saigon South Athletic Group', 'Nguyễn Văn Linh, Tân Phong', 'TP. Hồ Chí Minh', 'Quận 7',
    'PICKLEBALL', 8,
    'LEASE_WITH_SUBLEASE', 'HD-PMH-2024-12', 'PCCC-Q7-2024-52',
    true, true,
    'ACB', '86862409988', 'CTCP THE THAO NAM SAI GON ATHLETIC',
    40, 10.00, true,
    'OTP Verified • RiskScore=5 • Modulo-11 Tax Validated', 'APPROVED',
    (SELECT id FROM users WHERE username = 'admin.arenapulse' LIMIT 1),
    'Đã duyệt hồ sơ cụm sân Quận 7 và tài khoản thụ hưởng ACB.',
    '00000000-0000-0000-0000-000000000004'::uuid, NOW() - INTERVAL '40 days', 5, 'CLEAN'
),
(
    '66000000-0000-4000-8000-000000000005'::uuid,
    'KYC-2026-DN0005',
    NULL,
    'ENTERPRISE',
    'Công ty TNHH Tổ hợp Thể thao Sông Hàn Arena',
    'Võ Đình Khôi', '1989-07-12', 'MALE',
    '048089056789', '2022-05-20', 'Cục Cảnh sát QLHC về TTXH', '0905889977', 'songhan.arena@danangsport.vn',
    '0402158934', '0402158934', '2023-09-01',
    'Sông Hàn Riverside Pickleball & Tennis', 'Đường 2 Tháng 9, Hòa Cường Bắc', 'Đà Nẵng', 'Hải Châu',
    'PICKLEBALL,TENNIS', 10,
    'LEASE_WITH_SUBLEASE', 'HD-HC-2025-06', 'PCCC-DN-2025-14',
    true, true,
    'MBBANK', '090588997766', 'CTY TNHH TO HOP THE THAO SONG HAN ARENA',
    35, 10.00, true,
    'OTP Verified • RiskScore=12 • Province=Đà Nẵng', 'PENDING_REVIEW',
    NULL, NULL, NULL, NULL, 12, 'CLEAN'
)
ON CONFLICT DO NOTHING;
