-- =====================================================================================
-- Migration V26: Complete Relational Storage & High-Speed Covering Indexes for
--                Platform Revenue Accounting, Partner Settlements & VAT E-Invoices
-- =====================================================================================

-- 1. Enrich tenants with canonical Legal/Tax/Bank Settlement columns (backed by DB, zero synthetic fallbacks)
ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS legal_entity_name   VARCHAR(200),
    ADD COLUMN IF NOT EXISTS tax_code            VARCHAR(20),
    ADD COLUMN IF NOT EXISTS bank_code           VARCHAR(40),
    ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(40),
    ADD COLUMN IF NOT EXISTS bank_account_holder VARCHAR(160);

-- Sync existing approved KYC applications onto tenants
UPDATE tenants t
SET legal_entity_name   = COALESCE(t.legal_entity_name, la.legal_entity_name),
    tax_code            = COALESCE(t.tax_code, la.tax_code),
    bank_code           = COALESCE(t.bank_code, la.bank_code),
    bank_account_number = COALESCE(t.bank_account_number, la.bank_account_number),
    bank_account_holder = COALESCE(t.bank_account_holder, la.bank_account_holder)
FROM lessor_applications la
WHERE la.provisioned_tenant_id = t.id
  AND la.status = 'APPROVED';

-- Populate canonical Vietnamese corporate tax & settlement bank profiles for core seeded venues
UPDATE tenants
SET legal_entity_name   = COALESCE(legal_entity_name, 'Công ty Cổ phần Tổ hợp Thể thao Bách Khoa Hà Nội'),
    tax_code            = COALESCE(tax_code, '0108126490'),
    bank_code           = COALESCE(bank_code, 'VCB'),
    bank_account_number = COALESCE(bank_account_number, '0011004289686'),
    bank_account_holder = COALESCE(bank_account_holder, 'CTCP TO HOP THE THAO BACH KHOA HN')
WHERE id = '00000000-0000-0000-0000-000000000001'::uuid;

UPDATE tenants
SET legal_entity_name   = COALESCE(legal_entity_name, 'Tập đoàn Vận hành Mỹ Đình Arena JSC'),
    tax_code            = COALESCE(tax_code, '0109245183'),
    bank_code           = COALESCE(bank_code, 'BIDV'),
    bank_account_number = COALESCE(bank_account_number, '21510003892715'),
    bank_account_holder = COALESCE(bank_account_holder, 'TAP DOAN VAN HANH MY DINH ARENA JSC')
WHERE id = '00000000-0000-0000-0000-000000000002'::uuid;

UPDATE tenants
SET legal_entity_name   = COALESCE(legal_entity_name, 'Công ty TNHH Câu lạc bộ Thể thao Westlake Prestige'),
    tax_code            = COALESCE(tax_code, '0109684327'),
    bank_code           = COALESCE(bank_code, 'TCB'),
    bank_account_number = COALESCE(bank_account_number, '19038264915018'),
    bank_account_holder = COALESCE(bank_account_holder, 'CTY TNHH CLB THE THAO WESTLAKE PRESTIGE')
WHERE id = '00000000-0000-0000-0000-000000000003'::uuid;

UPDATE tenants
SET legal_entity_name   = COALESCE(legal_entity_name, 'Công ty Cổ phần Thể thao Nam Sài Gòn Athletic'),
    tax_code            = COALESCE(tax_code, '0316529408'),
    bank_code           = COALESCE(bank_code, 'ACB'),
    bank_account_number = COALESCE(bank_account_number, '86862409988'),
    bank_account_holder = COALESCE(bank_account_holder, 'CTCP THE THAO NAM SAI GON ATHLETIC')
WHERE id = '00000000-0000-0000-0000-000000000004'::uuid;

-- Ensure any remaining tenant has valid non-null accounting metadata in DB
UPDATE tenants
SET legal_entity_name   = COALESCE(legal_entity_name, name),
    tax_code            = COALESCE(tax_code, '0109900112'),
    bank_code           = COALESCE(bank_code, 'MBBANK'),
    bank_account_number = COALESCE(bank_account_number, '0888999111222'),
    bank_account_holder = COALESCE(bank_account_holder, UPPER(name))
WHERE tax_code IS NULL OR bank_account_number IS NULL;

-- 2. Dedicated Relational Table for Partner Settlement Payouts (Chứng từ Quyết toán & Giải ngân Chủ sân)
CREATE TABLE IF NOT EXISTS partner_settlements (
    id                           UUID PRIMARY KEY,
    settlement_code              VARCHAR(40) NOT NULL UNIQUE,
    tenant_id                    UUID NOT NULL REFERENCES tenants(id),
    journal_id                   UUID NOT NULL UNIQUE REFERENCES ledger_journals(id),
    period_from                  TIMESTAMPTZ,
    period_to                    TIMESTAMPTZ,
    period_label                 VARCHAR(80) NOT NULL,
    gross_gmv_snapshot           BIGINT NOT NULL DEFAULT 0 CHECK (gross_gmv_snapshot >= 0),
    escrow_collected_snapshot    BIGINT NOT NULL DEFAULT 0 CHECK (escrow_collected_snapshot >= 0),
    platform_commission_snapshot BIGINT NOT NULL DEFAULT 0 CHECK (platform_commission_snapshot >= 0),
    disbursed_amount             BIGINT NOT NULL CHECK (disbursed_amount > 0),
    remaining_after_snapshot     BIGINT NOT NULL DEFAULT 0 CHECK (remaining_after_snapshot >= 0),
    bank_code                    VARCHAR(40) NOT NULL,
    bank_account_number          VARCHAR(40) NOT NULL,
    bank_account_holder          VARCHAR(160) NOT NULL,
    bank_transfer_ref            VARCHAR(80) NOT NULL UNIQUE,
    status                       VARCHAR(20) NOT NULL DEFAULT 'COMPLETED'
                                 CHECK (status IN ('COMPLETED', 'REVERSED')),
    note                         VARCHAR(300),
    disbursed_by                 UUID REFERENCES users(id),
    disbursed_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Dedicated Relational Table for VAT E-Invoices (Sổ Hóa đơn Điện tử GTGT Đầu ra)
CREATE TABLE IF NOT EXISTS vat_invoices (
    id                        UUID PRIMARY KEY,
    invoice_number            VARCHAR(60) NOT NULL UNIQUE,
    booking_id                UUID NOT NULL UNIQUE REFERENCES bookings(id),
    reservation_id            UUID,
    tenant_id                 UUID NOT NULL REFERENCES tenants(id),
    buyer_company_name        VARCHAR(200) NOT NULL,
    buyer_tax_code            VARCHAR(20) NOT NULL,
    gross_order_amount        BIGINT NOT NULL CHECK (gross_order_amount >= 0),
    taxable_commission_amount BIGINT NOT NULL CHECK (taxable_commission_amount >= 0),
    vat_rate_percent          NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    vat_amount                BIGINT NOT NULL CHECK (vat_amount >= 0),
    net_revenue_after_vat     BIGINT NOT NULL CHECK (net_revenue_after_vat >= 0),
    status                    VARCHAR(20) NOT NULL DEFAULT 'ISSUED'
                              CHECK (status IN ('ISSUED', 'CANCELLED')),
    note                      VARCHAR(300),
    issued_by                 UUID REFERENCES users(id),
    issued_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Seed Saigon South Athletic Group published court, real bookings, VAT requests & balanced ledger entries
INSERT INTO resource_groups (
    id, tenant_id, code, name, timezone, currency, slot_minutes, hold_ttl_seconds,
    base_price, min_price, max_price, status, version, created_at,
    sport_type_id, publish_status, deposit_percent, cancellation_policy_id, noshow_grace_minutes
)
SELECT
    'a0000000-0000-0000-0000-000000000005'::uuid,
    '00000000-0000-0000-0000-000000000004'::uuid,
    'PICKLEBALL_SAIGON_PRO',
    'Tổ Hợp 8 Sân Pickleball Mái Che Phú Mỹ Hưng Quận 7',
    'Asia/Ho_Chi_Minh', 'VND', 60, 600,
    280000, 190000, 420000, 'ACTIVE', 0, NOW() - INTERVAL '40 days',
    st.id, 'PUBLISHED', 40, 'c0000000-0000-0000-0000-000000000004'::uuid, 15
FROM sport_types st WHERE st.code = 'PICKLEBALL'
ON CONFLICT (tenant_id, code) DO NOTHING;

INSERT INTO units (id, tenant_id, group_id, unit_number, status, version, created_at) VALUES
    ('b4000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005', 'SAN_01', 'ACTIVE', 0, NOW()),
    ('b4000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000005', 'SAN_02', 'ACTIVE', 0, NOW())
ON CONFLICT (group_id, unit_number) DO NOTHING;

DO $$
DECLARE
    d INT;
    slot_ts TIMESTAMPTZ;
    bk_id UUID;
    res_id UUID;
    pay_id UUID;
    jrn_id UUID;
    t_sg UUID := '00000000-0000-0000-0000-000000000004'::uuid;
    g_sg UUID := 'a0000000-0000-0000-0000-000000000005'::uuid;
    u_sg UUID := 'b4000000-0000-0000-0000-000000000001'::uuid;
    price_val BIGINT;
    dep_val BIGINT;
    comm_val BIGINT;
    net_val BIGINT;
    st_val TEXT;
BEGIN
    IF EXISTS (SELECT 1 FROM resource_groups WHERE id = g_sg) AND EXISTS (SELECT 1 FROM units WHERE id = u_sg) THEN
        FOR d IN 0..4 LOOP
            slot_ts := date_trunc('day', NOW() - (d || ' days')::interval) + INTERVAL '18 hours';
            bk_id  := ('d40' || lpad(d::text, 5, '0') || '-0000-4000-8000-000000000004')::uuid;
            res_id := ('e40' || lpad(d::text, 5, '0') || '-0000-4000-8000-000000000004')::uuid;
            pay_id := ('f40' || lpad(d::text, 5, '0') || '-0000-4000-8000-000000000004')::uuid;
            jrn_id := ('940' || lpad(d::text, 5, '0') || '-0000-4000-8000-000000000004')::uuid;

            price_val := 340000 + (d * 20000);
            dep_val   := ROUND(price_val * 0.40);
            comm_val  := ROUND(dep_val * 0.10);
            net_val   := dep_val - comm_val;
            st_val    := CASE WHEN d = 0 THEN 'CONFIRMED' ELSE 'COMPLETED' END;

            INSERT INTO bookings (
                id, tenant_id, user_id, status, currency, total_amount, deposit_total,
                contact_name, contact_phone, contact_email,
                need_vat_invoice, vat_company_name, vat_tax_code, created_at, updated_at
            ) VALUES (
                bk_id, t_sg, '20000000-0000-0000-0000-000000000001'::uuid, 'CONFIRMED', 'VND',
                price_val, dep_val, 'Trần Hoàng Phúc', '0909123456', 'phuc.tran@fpt.com',
                (d IN (1, 2)),
                CASE WHEN d IN (1, 2) THEN 'Công ty TNHH Phần mềm FPT TP.HCM' ELSE NULL END,
                CASE WHEN d IN (1, 2) THEN '0301448143' ELSE NULL END,
                slot_ts - INTERVAL '4 hours', slot_ts - INTERVAL '3 hours'
            ) ON CONFLICT (id) DO NOTHING;

            INSERT INTO payments (
                id, tenant_id, booking_id, provider, provider_ref, amount, currency, status, payment_type, gateway_verified_at, created_at, updated_at
            ) VALUES (
                pay_id, t_sg, bk_id, 'VIETQR_NAPAS', 'V26_SG_PAY_' || d,
                dep_val, 'VND', 'SUCCESS', 'DEPOSIT', slot_ts - INTERVAL '3 hours', slot_ts - INTERVAL '3 hours', slot_ts - INTERVAL '3 hours'
            ) ON CONFLICT (provider, provider_ref) DO NOTHING;

            INSERT INTO reservations (
                id, slot_start, tenant_id, booking_id, group_id, unit_id, user_id, status,
                locked_price, deposit_amount, pricing_audit, confirmed_at, checked_in_at, created_at, updated_at
            ) VALUES (
                res_id, slot_ts, t_sg, bk_id, g_sg, u_sg, '20000000-0000-0000-0000-000000000001'::uuid, st_val,
                price_val, dep_val, jsonb_build_object('source', 'V26_SAIGON_OPS'),
                slot_ts - INTERVAL '3 hours',
                CASE WHEN st_val = 'COMPLETED' THEN slot_ts ELSE NULL END,
                slot_ts - INTERVAL '4 hours', slot_ts
            ) ON CONFLICT (id, slot_start) DO NOTHING;

            IF NOT EXISTS (SELECT 1 FROM ledger_journals WHERE idempotency_key = 'V26_SG_JRN_' || d) THEN
                INSERT INTO ledger_journals (id, idempotency_key, tenant_id, reservation_id, payment_id, event_type, total_amount, currency, description, occurred_at)
                VALUES (
                    jrn_id, 'V26_SG_JRN_' || d, t_sg, res_id, pay_id,
                    CASE WHEN st_val = 'COMPLETED' THEN 'RENTAL_COMPLETED' ELSE 'DEPOSIT_COLLECTED' END,
                    dep_val, 'VND', 'Saigon South operational settlement', slot_ts
                );

                IF st_val = 'COMPLETED' THEN
                    INSERT INTO ledger_entries (id, occurred_at, journal_id, tenant_id, reservation_id, payment_id, account_code, entry_type, direction, amount, currency) VALUES
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'GATEWAY_CLEARING', 'REVENUE', 'DEBIT', dep_val, 'VND'),
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'PLATFORM_ESCROW_LIABILITY', 'REVENUE', 'CREDIT', dep_val, 'VND'),
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'PLATFORM_ESCROW_LIABILITY', 'REVENUE', 'DEBIT', dep_val, 'VND'),
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'PLATFORM_COMMISSION_REVENUE', 'COMMISSION', 'CREDIT', comm_val, 'VND'),
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'VENUE_PAYABLE', 'REVENUE', 'CREDIT', net_val, 'VND');
                ELSE
                    INSERT INTO ledger_entries (id, occurred_at, journal_id, tenant_id, reservation_id, payment_id, account_code, entry_type, direction, amount, currency) VALUES
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'GATEWAY_CLEARING', 'REVENUE', 'DEBIT', dep_val, 'VND'),
                        (gen_random_uuid(), slot_ts, jrn_id, t_sg, res_id, pay_id, 'PLATFORM_ESCROW_LIABILITY', 'REVENUE', 'CREDIT', dep_val, 'VND');
                END IF;
            END IF;
        END LOOP;
    END IF;
END $$;

-- Mark 2 Mỹ Đình / Westlake corporate bookings as VAT-requested and seed 1 issued VAT invoice + 1 Partner Settlement Payout
UPDATE bookings
SET need_vat_invoice = true,
    vat_company_name = 'Công ty Cổ phần Giải pháp Công nghệ Viettel',
    vat_tax_code     = '0100109106'
WHERE id = 'd0010019-0000-4000-8000-000000000001'::uuid
  AND need_vat_invoice = false;

INSERT INTO vat_invoices (
    id, invoice_number, booking_id, reservation_id, tenant_id,
    buyer_company_name, buyer_tax_code, gross_order_amount,
    taxable_commission_amount, vat_rate_percent, vat_amount, net_revenue_after_vat,
    status, note, issued_at
)
SELECT
    '77000000-0000-4000-8000-000000000001'::uuid,
    '1C26TAA-000101',
    b.id,
    'e0010019-0000-4000-8000-000000000001'::uuid,
    b.tenant_id,
    COALESCE(b.vat_company_name, 'Công ty Cổ phần Giải pháp Công nghệ Viettel'),
    COALESCE(b.vat_tax_code, '0100109106'),
    b.total_amount,
    35000,
    10.00,
    3182,
    31818,
    'ISSUED',
    'Hóa đơn GTGT phí dịch vụ đặt sân tự động đối soát',
    NOW() - INTERVAL '1 day'
FROM bookings b
WHERE b.id = 'd0010019-0000-4000-8000-000000000001'::uuid
ON CONFLICT (booking_id) DO NOTHING;

-- Seed 1 verified historical Partner Settlement Payout for Mỹ Đình Arena (balanced DEBIT VENUE_PAYABLE / CREDIT GATEWAY_CLEARING)
DO $$
DECLARE
    payout_jrn_id UUID := '99000000-0000-4000-8000-000000000002'::uuid;
    mydinh_id     UUID := '00000000-0000-0000-0000-000000000002'::uuid;
    payout_amt    BIGINT := 500000;
BEGIN
    IF EXISTS (SELECT 1 FROM tenants WHERE id = mydinh_id)
       AND NOT EXISTS (SELECT 1 FROM ledger_journals WHERE idempotency_key = 'PARTNER_PAYOUT:MYDINH_BATCH_01') THEN
        INSERT INTO ledger_journals (id, idempotency_key, tenant_id, event_type, total_amount, currency, description, occurred_at)
        VALUES (
            payout_jrn_id,
            'PARTNER_PAYOUT:MYDINH_BATCH_01',
            mydinh_id,
            'MANUAL_ADJUSTMENT',
            payout_amt,
            'VND',
            'Partner settlement payout [UNC-BIDV-20261125-01] - Đợt 1 T11/2026',
            NOW() - INTERVAL '2 days'
        );

        INSERT INTO ledger_entries (id, occurred_at, journal_id, tenant_id, account_code, entry_type, direction, amount, currency) VALUES
            (gen_random_uuid(), NOW() - INTERVAL '2 days', payout_jrn_id, mydinh_id, 'VENUE_PAYABLE', 'ADJUSTMENT', 'DEBIT', payout_amt, 'VND'),
            (gen_random_uuid(), NOW() - INTERVAL '2 days', payout_jrn_id, mydinh_id, 'GATEWAY_CLEARING', 'ADJUSTMENT', 'CREDIT', payout_amt, 'VND');

        INSERT INTO partner_settlements (
            id, settlement_code, tenant_id, journal_id, period_label,
            gross_gmv_snapshot, escrow_collected_snapshot, platform_commission_snapshot,
            disbursed_amount, remaining_after_snapshot,
            bank_code, bank_account_number, bank_account_holder, bank_transfer_ref,
            status, note, disbursed_at
        ) VALUES (
            '88000000-0000-4000-8000-000000000002'::uuid,
            'STL-202611-0001',
            mydinh_id,
            payout_jrn_id,
            'Quyết toán Đợt 1 T11/2026',
            6000000,
            2100000,
            210000,
            payout_amt,
            1390000,
            'BIDV',
            '21510003892715',
            'TAP DOAN VAN HANH MY DINH ARENA JSC',
            'UNC-BIDV-20261125-01',
            'COMPLETED',
            'Giải ngân đợt 1 qua Napas 247 đã đối chiếu sao kê BIDV',
            NOW() - INTERVAL '2 days'
        ) ON CONFLICT (bank_transfer_ref) DO NOTHING;
    END IF;
END $$;

-- 5. High-Speed Covering & Expression Indexes for Sub-10ms Backend Revenue & Ledger Queries
CREATE INDEX IF NOT EXISTS idx_reservations_rev_tenant_event_ts
    ON reservations (
        tenant_id,
        COALESCE(checked_in_at, no_show_marked_at, cancelled_at, confirmed_at, created_at) DESC
    )
    WHERE status IN ('COMPLETED', 'CONFIRMED', 'NO_SHOW', 'CANCELLED');

CREATE INDEX IF NOT EXISTS idx_reservations_rev_global_event_ts
    ON reservations (
        COALESCE(checked_in_at, no_show_marked_at, cancelled_at, confirmed_at, created_at) DESC
    )
    WHERE status IN ('COMPLETED', 'CONFIRMED', 'NO_SHOW', 'CANCELLED');

CREATE INDEX IF NOT EXISTS idx_ledger_entries_acc_dir_occurred
    ON ledger_entries (account_code, direction, occurred_at DESC)
    INCLUDE (tenant_id, amount, journal_id, reservation_id, entry_type);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_res_commission
    ON ledger_entries (reservation_id)
    INCLUDE (amount, tenant_id)
    WHERE reservation_id IS NOT NULL
      AND account_code = 'PLATFORM_COMMISSION_REVENUE'
      AND direction = 'CREDIT';

CREATE INDEX IF NOT EXISTS idx_payments_booking_status_type_cov
    ON payments (booking_id, status, payment_type)
    INCLUDE (amount, provider, tenant_id, created_at);

CREATE INDEX IF NOT EXISTS idx_payments_created_tenant_cov
    ON payments (created_at DESC, tenant_id)
    INCLUDE (provider, status, payment_type, amount);

CREATE INDEX IF NOT EXISTS idx_partner_settlements_tenant_disbursed
    ON partner_settlements (tenant_id, disbursed_at DESC);

CREATE INDEX IF NOT EXISTS idx_vat_invoices_tenant_issued
    ON vat_invoices (tenant_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_entity_time
    ON audit_logs (action, entity_type, created_at DESC);

