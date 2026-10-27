ALTER TABLE users
    ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS email_ticket_enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS email_receipt_enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS in_app_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS default_checkin_note VARCHAR(255);

CREATE TABLE IF NOT EXISTS account_verification_challenges (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    channel      VARCHAR(16) NOT NULL CHECK (channel IN ('EMAIL', 'PHONE')),
    target_value VARCHAR(160) NOT NULL,
    otp_sha256   VARCHAR(64) NOT NULL,
    attempts     INT NOT NULL DEFAULT 0,
    expires_at   TIMESTAMPTZ NOT NULL,
    verified_at  TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_acc_verify_user_channel_created
    ON account_verification_challenges (user_id, channel, created_at DESC);

CREATE TABLE IF NOT EXISTS user_notifications (
    id             UUID PRIMARY KEY,
    user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category       VARCHAR(32) NOT NULL,
    title          VARCHAR(180) NOT NULL,
    body           TEXT NOT NULL,
    reservation_id UUID,
    target_tab     VARCHAR(32),
    is_read        BOOLEAN NOT NULL DEFAULT false,
    read_at        TIMESTAMPTZ,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_notifications_feed
    ON user_notifications (user_id, is_read, created_at DESC);

-- Seed initial personal notifications from existing confirmed/cancelled reservations so accounts see live history
INSERT INTO user_notifications (id, user_id, category, title, body, reservation_id, target_tab, is_read, created_at, updated_at)
SELECT gen_random_uuid(),
       r.user_id,
       CASE WHEN r.status = 'CANCELLED' THEN 'BOOKING_CANCEL' ELSE 'TICKET_QR' END,
       CASE WHEN r.status = 'CANCELLED'
            THEN 'Lịch đặt ' || COALESCE(rg.name, 'cụm sân') || ' đã hủy'
            ELSE 'Vé nhận sân ' || COALESCE(rg.name, 'ArenaPulse') || ' đã sẵn sàng' END,
       CASE WHEN r.status = 'CANCELLED'
            THEN 'Đơn đặt sân đã được ghi nhận hủy trong lịch sử tài khoản.'
            ELSE 'Bạn có thể mở mã QR và mã PIN nhận sân trong mục Lịch sử thuê sân.' END,
       r.id,
       'BOOKINGS',
       false,
       COALESCE(r.confirmed_at, r.created_at, NOW()),
       NOW()
FROM reservations r
LEFT JOIN resource_groups rg ON rg.id = r.group_id
WHERE r.user_id IS NOT NULL
  AND r.status IN ('CONFIRMED', 'COMPLETED', 'CANCELLED')
  AND NOT EXISTS (
      SELECT 1 FROM user_notifications n WHERE n.user_id = r.user_id AND n.reservation_id = r.id
  );
