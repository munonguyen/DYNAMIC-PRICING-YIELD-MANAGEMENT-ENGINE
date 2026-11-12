-- Enforce Shopee-style Platform Escrow by default (KYC bank is used strictly for Accountant Payouts),
-- add lessor-selectable online payment providers per tenant, widen group balance_payment_mode options,
-- and persist VNPAY checkout URL for automatic inline QR + return/retry rendering.

ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS accepted_payment_providers JSONB NOT NULL DEFAULT '["VIETQR_NAPAS","MOMO_WALLET","VNPAY_ESCROW"]'::jsonb;

UPDATE tenants
SET accepted_payment_providers = '["VIETQR_NAPAS","MOMO_WALLET","VNPAY_ESCROW"]'::jsonb
WHERE accepted_payment_providers IS NULL OR jsonb_array_length(accepted_payment_providers) = 0;

UPDATE tenants
SET direct_transfer_enabled = false
WHERE direct_transfer_enabled = true;

ALTER TABLE tenants
    ALTER COLUMN direct_transfer_enabled SET DEFAULT false;

ALTER TABLE resource_groups
    DROP CONSTRAINT IF EXISTS resource_groups_balance_payment_mode_check;

ALTER TABLE resource_groups
    ADD CONSTRAINT resource_groups_balance_payment_mode_check
    CHECK (balance_payment_mode IN ('AT_VENUE', 'ONLINE_OPTIONAL', 'ONLINE_REQUIRED', 'FULL_PREPAY'));

ALTER TABLE vnpay_transactions
    ADD COLUMN IF NOT EXISTS payment_url TEXT;

