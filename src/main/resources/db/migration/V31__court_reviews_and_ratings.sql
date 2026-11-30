-- =====================================================================================
-- Migration V31: Shopee-Style Verified Court Product Reviews & O(1) Rating Summaries
-- =====================================================================================

CREATE TABLE IF NOT EXISTS court_reviews (
    id                  UUID PRIMARY KEY,
    reservation_id      UUID UNIQUE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id),
    group_id            UUID NOT NULL REFERENCES resource_groups(id) ON DELETE CASCADE,
    unit_id             UUID REFERENCES units(id),
    user_id             UUID NOT NULL REFERENCES users(id),
    author_display_name VARCHAR(120) NOT NULL,
    is_anonymous        BOOLEAN NOT NULL DEFAULT false,
    overall_rating      SMALLINT NOT NULL CHECK (overall_rating BETWEEN 1 AND 5),
    surface_rating      SMALLINT NOT NULL DEFAULT 5 CHECK (surface_rating BETWEEN 1 AND 5),
    lighting_rating     SMALLINT NOT NULL DEFAULT 5 CHECK (lighting_rating BETWEEN 1 AND 5),
    service_rating      SMALLINT NOT NULL DEFAULT 5 CHECK (service_rating BETWEEN 1 AND 5),
    quick_tags          JSONB NOT NULL DEFAULT '[]'::jsonb,
    comment_text        TEXT NOT NULL DEFAULT '',
    media_urls          JSONB NOT NULL DEFAULT '[]'::jsonb,
    helpful_count       INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
    lessor_reply        TEXT,
    lessor_replied_at   TIMESTAMPTZ,
    lessor_replied_by   UUID REFERENCES users(id),
    status              TEXT NOT NULL DEFAULT 'VISIBLE'
                        CHECK (status IN ('VISIBLE', 'REPORTED', 'HIDDEN_BY_MOD')),
    report_reason       VARCHAR(300),
    edit_count          SMALLINT NOT NULL DEFAULT 0 CHECK (edit_count >= 0),
    played_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_court_reviews_group_visible_cursor
    ON court_reviews (group_id, created_at DESC, id DESC)
    WHERE status <> 'HIDDEN_BY_MOD';

CREATE INDEX IF NOT EXISTS idx_court_reviews_group_star
    ON court_reviews (group_id, overall_rating, created_at DESC)
    WHERE status <> 'HIDDEN_BY_MOD';

CREATE INDEX IF NOT EXISTS idx_court_reviews_tenant_created
    ON court_reviews (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_court_reviews_user
    ON court_reviews (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS court_review_helpful_votes (
    review_id   UUID NOT NULL REFERENCES court_reviews(id) ON DELETE CASCADE,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (review_id, user_id)
);

CREATE TABLE IF NOT EXISTS court_rating_summaries (
    group_id            UUID PRIMARY KEY REFERENCES resource_groups(id) ON DELETE CASCADE,
    tenant_id           UUID NOT NULL REFERENCES tenants(id),
    avg_rating          NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    avg_surface         NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    avg_lighting        NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    avg_service         NUMERIC(3,2) NOT NULL DEFAULT 0.00,
    total_count         INTEGER NOT NULL DEFAULT 0,
    star_5_count        INTEGER NOT NULL DEFAULT 0,
    star_4_count        INTEGER NOT NULL DEFAULT 0,
    star_3_count        INTEGER NOT NULL DEFAULT 0,
    star_2_count        INTEGER NOT NULL DEFAULT 0,
    star_1_count        INTEGER NOT NULL DEFAULT 0,
    with_comment_count  INTEGER NOT NULL DEFAULT 0,
    with_media_count    INTEGER NOT NULL DEFAULT 0,
    with_reply_count    INTEGER NOT NULL DEFAULT 0,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed initial realistic verified reviews for published court groups when users exist
DO $$
DECLARE
    v_user1 UUID;
    v_user2 UUID;
    v_manager UUID;
    v_group1 UUID := 'a0000000-0000-0000-0000-000000000001';
    v_tenant1 UUID;
    v_unit1 UUID;
    v_unit2 UUID;
BEGIN
    SELECT tenant_id INTO v_tenant1 FROM resource_groups WHERE id = v_group1;
    SELECT id INTO v_user1 FROM users ORDER BY created_at ASC LIMIT 1;
    SELECT id INTO v_user2 FROM users ORDER BY created_at DESC LIMIT 1;
    SELECT u.id INTO v_manager FROM users u
        JOIN user_roles ur ON ur.user_id = u.id
        JOIN roles r ON r.id = ur.role_id
        WHERE r.code = 'MANAGER' AND ur.revoked_at IS NULL LIMIT 1;
    SELECT id INTO v_unit1 FROM units WHERE group_id = v_group1 AND status <> 'RETIRED' ORDER BY unit_number ASC LIMIT 1;
    SELECT id INTO v_unit2 FROM units WHERE group_id = v_group1 AND status <> 'RETIRED' ORDER BY unit_number DESC LIMIT 1;

    IF v_tenant1 IS NOT NULL AND v_user1 IS NOT NULL THEN
        INSERT INTO court_reviews (
            id, tenant_id, group_id, unit_id, user_id, author_display_name, is_anonymous,
            overall_rating, surface_rating, lighting_rating, service_rating,
            quick_tags, comment_text, media_urls, helpful_count,
            lessor_reply, lessor_replied_at, lessor_replied_by,
            status, played_at, created_at
        ) VALUES
        (
            'c1000000-0000-0000-0000-000000000001',
            v_tenant1, v_group1, v_unit1, v_user1, 'Nguyễn Minh Quân', false,
            5, 5, 5, 5,
            '["Mặt sân bám tốt", "Đèn LED không chói", "Đúng sơ đồ đặt chỗ", "Quét QR nhận sân nhanh"]'::jsonb,
            'Mặt thảm Acrylic 7 lớp độ nảy cực chuẩn, biên chạy rộng rãi đúng như mô hình 2D trên web. Đến quầy đưa mã QR 3 giây là vào sân ngay, khu ghế chờ sạch mát.',
            '["/images/real-pickleball-outdoor.jpg", "/images/real-pickleball-net.jpg"]'::jsonb,
            18,
            'Cảm ơn anh Quân đã tin tưởng đặt lịch tại cụm sân! Hẹn gặp lại đội mình vào các buổi giao lưu cuối tuần ạ.',
            now() - interval '2 days', v_manager,
            'VISIBLE', now() - interval '3 days', now() - interval '2 days 4 hours'
        ),
        (
            'c1000000-0000-0000-0000-000000000002',
            v_tenant1, v_group1, v_unit2, COALESCE(v_user2, v_user1), 'Trần Hải Yến', false,
            5, 5, 4, 5,
            '["Mặt sân bám tốt", "Nhà vệ sinh sạch", "Chủ sân nhiệt tình"]'::jsonb,
            'Sân có mái che thoáng, không bị hắt nắng chiều. Nhóm mình chọn trước vị trí góc yên tĩnh trên sơ đồ nên đánh tập rất thoải mái.',
            '["/images/real-pickleball-indoor.jpg"]'::jsonb,
            9,
            NULL, NULL, NULL,
            'VISIBLE', now() - interval '5 days', now() - interval '4 days'
        ),
        (
            'c1000000-0000-0000-0000-000000000003',
            v_tenant1, v_group1, v_unit1, v_user1, 'Lê Hoàng Nam', true,
            4, 5, 4, 4,
            '["Đúng sơ đồ đặt chỗ", "Bãi đỗ ô tô rộng"]'::jsonb,
            'Chất lượng thảm và lưới chuẩn thi đấu USAPA. Giờ cao điểm 19h bãi gửi xe hơi đông một chút nhưng nhân viên điều phối rất nhiệt tình.',
            '[]'::jsonb,
            4,
            'Cảm ơn góp ý của bạn! Cơ sở vừa mở thêm làn gửi xe phía cổng phụ từ tuần này để phục vụ khung giờ tối nhanh hơn.',
            now() - interval '6 days', v_manager,
            'VISIBLE', now() - interval '7 days', now() - interval '6 days 12 hours'
        )
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO court_rating_summaries (
            group_id, tenant_id, avg_rating, avg_surface, avg_lighting, avg_service,
            total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
            with_comment_count, with_media_count, with_reply_count, updated_at
        )
        SELECT
            group_id,
            tenant_id,
            ROUND(AVG(overall_rating)::numeric, 2),
            ROUND(AVG(surface_rating)::numeric, 2),
            ROUND(AVG(lighting_rating)::numeric, 2),
            ROUND(AVG(service_rating)::numeric, 2),
            COUNT(*),
            COUNT(*) FILTER (WHERE overall_rating = 5),
            COUNT(*) FILTER (WHERE overall_rating = 4),
            COUNT(*) FILTER (WHERE overall_rating = 3),
            COUNT(*) FILTER (WHERE overall_rating = 2),
            COUNT(*) FILTER (WHERE overall_rating = 1),
            COUNT(*) FILTER (WHERE length(btrim(comment_text)) > 0),
            COUNT(*) FILTER (WHERE jsonb_array_length(media_urls) > 0),
            COUNT(*) FILTER (WHERE lessor_reply IS NOT NULL AND length(btrim(lessor_reply)) > 0),
            now()
        FROM court_reviews
        WHERE group_id = v_group1 AND status <> 'HIDDEN_BY_MOD'
        GROUP BY group_id, tenant_id
        ON CONFLICT (group_id) DO UPDATE SET
            avg_rating = EXCLUDED.avg_rating,
            avg_surface = EXCLUDED.avg_surface,
            avg_lighting = EXCLUDED.avg_lighting,
            avg_service = EXCLUDED.avg_service,
            total_count = EXCLUDED.total_count,
            star_5_count = EXCLUDED.star_5_count,
            star_4_count = EXCLUDED.star_4_count,
            star_3_count = EXCLUDED.star_3_count,
            star_2_count = EXCLUDED.star_2_count,
            star_1_count = EXCLUDED.star_1_count,
            with_comment_count = EXCLUDED.with_comment_count,
            with_media_count = EXCLUDED.with_media_count,
            with_reply_count = EXCLUDED.with_reply_count,
            updated_at = now();
    END IF;
END $$;

