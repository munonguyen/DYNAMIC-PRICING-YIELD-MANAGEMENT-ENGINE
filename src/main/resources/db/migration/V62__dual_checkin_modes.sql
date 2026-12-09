-- Additive mode support; preserve existing per-court configuration and legacy MANUAL rows.
ALTER TABLE resource_groups DROP CONSTRAINT IF EXISTS resource_groups_checkin_mode_check;
ALTER TABLE resource_groups ADD CONSTRAINT resource_groups_checkin_mode_check
    CHECK (checkin_mode IN ('QR_STAFF', 'PIN_COUNTER', 'QR_AND_PIN', 'MANUAL'));

ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_checkin_mode_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_checkin_mode_check
    CHECK (checkin_mode IN ('QR_STAFF', 'PIN_COUNTER', 'QR_AND_PIN', 'MANUAL'));
