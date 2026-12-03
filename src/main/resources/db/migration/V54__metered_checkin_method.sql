-- Extend check-in methods without rewriting historical rows or migration checksums.
ALTER TABLE check_ins DROP CONSTRAINT check_ins_method_check;
ALTER TABLE check_ins
    ADD CONSTRAINT check_ins_method_check
        CHECK (method IN ('QR_SCAN', 'PIN_COUNTER', 'MANUAL', 'METERED_START'));

-- Digital QR scans must retain a nonce. PIN_COUNTER was introduced in V11;
-- preserve that fallback and legacy MANUAL entries while allowing metered START.
ALTER TABLE check_ins DROP CONSTRAINT chk_checkin_qr_method;
ALTER TABLE check_ins
    ADD CONSTRAINT chk_checkin_qr_method
        CHECK ((method IN ('QR_SCAN', 'METERED_START') AND qr_jti IS NOT NULL)
            OR method IN ('PIN_COUNTER', 'MANUAL'));
