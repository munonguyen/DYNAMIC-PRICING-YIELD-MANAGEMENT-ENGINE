-- =====================================================================================
-- Migration V32: Facebook-Style Sports Community Hub, Anti-Toxic Rules & MODERATOR Role
-- =====================================================================================

-- 1. Register MODERATOR Platform Role & Fine-Grained Community/Review Permissions
INSERT INTO roles (code, name, scope) VALUES
    ('MODERATOR', 'Trust & Safety Moderator', 'PLATFORM')
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, description) VALUES
    ('COMMUNITY_POST',     'Submit matchmaking, court-finding and experience posts to community'),
    ('COMMUNITY_COMMENT',  'Comment and react in realtime on approved community posts'),
    ('COMMUNITY_MODERATE', 'Approve, reject or hide community posts and comments'),
    ('REVIEW_MODERATE',    'Inspect reported venue reviews and enforce platform safety rules'),
    ('USER_MUTE_COMMUNITY','Temporarily or permanently mute toxic community accounts')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE (r.code = 'MODERATOR' AND p.code IN ('COMMUNITY_POST','COMMUNITY_COMMENT','COMMUNITY_MODERATE','REVIEW_MODERATE','USER_MUTE_COMMUNITY','AUDIT_READ'))
   OR (r.code = 'ADMIN'     AND p.code IN ('COMMUNITY_POST','COMMUNITY_COMMENT','COMMUNITY_MODERATE','REVIEW_MODERATE','USER_MUTE_COMMUNITY'))
   OR (r.code = 'MANAGER'   AND p.code IN ('COMMUNITY_POST','COMMUNITY_COMMENT'))
   OR (r.code = 'USER'      AND p.code IN ('COMMUNITY_POST','COMMUNITY_COMMENT'))
ON CONFLICT DO NOTHING;

-- 2. User Community Safety Profile (Mute / Strikes / Matchmaking Reputation)
CREATE TABLE IF NOT EXISTS user_community_profiles (
    user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    muted_until         TIMESTAMPTZ,
    mute_reason         VARCHAR(300),
    muted_by            UUID REFERENCES users(id),
    strike_count        INTEGER NOT NULL DEFAULT 0 CHECK (strike_count >= 0),
    approved_post_count INTEGER NOT NULL DEFAULT 0 CHECK (approved_post_count >= 0),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Dynamic Hot-Reloadable Anti-Toxic Keyword Rules
CREATE TABLE IF NOT EXISTS toxic_keyword_rules (
    id          UUID PRIMARY KEY,
    pattern     VARCHAR(120) NOT NULL UNIQUE,
    category    TEXT NOT NULL CHECK (category IN ('PROFANITY', 'HARASSMENT', 'GAMBLING_SCAM', 'SPAM_LINK', 'HATE_SPEECH')),
    severity    TEXT NOT NULL CHECK (severity IN ('BLOCK_IMMEDIATE', 'HOLD_FOR_REVIEW')),
    active      BOOLEAN NOT NULL DEFAULT true,
    created_by  UUID REFERENCES users(id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO toxic_keyword_rules (id, pattern, category, severity) VALUES
    ('d1000000-0000-0000-0000-000000000001', 'ca do bong da',   'GAMBLING_SCAM', 'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000002', 'nha cai uy tin',  'GAMBLING_SCAM', 'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000003', 'keo nha cai',     'GAMBLING_SCAM', 'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000004', 'lua dao dat coc', 'GAMBLING_SCAM', 'HOLD_FOR_REVIEW'),
    ('d1000000-0000-0000-0000-000000000005', 'dit me',          'PROFANITY',     'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000006', 'dm may',          'PROFANITY',     'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000007', 'ngu nhu bo',      'HARASSMENT',    'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000008', 'oc cho',          'HARASSMENT',    'BLOCK_IMMEDIATE'),
    ('d1000000-0000-0000-0000-000000000009', 'vo hoc',          'HARASSMENT',    'HOLD_FOR_REVIEW'),
    ('d1000000-0000-0000-0000-000000000010', 'telegram.me/',    'SPAM_LINK',     'HOLD_FOR_REVIEW')
ON CONFLICT (pattern) DO NOTHING;

-- 4. Community Posts (Matchmaking, Finding Courts, Team Recruitment, Sharing)
CREATE TABLE IF NOT EXISTS community_posts (
    id              UUID PRIMARY KEY,
    author_id       UUID NOT NULL REFERENCES users(id),
    author_name     VARCHAR(120) NOT NULL,
    author_role     VARCHAR(30) NOT NULL DEFAULT 'USER',
    post_type       TEXT NOT NULL CHECK (post_type IN ('FIND_OPPONENT', 'FIND_COURT', 'RECRUIT_PLAYERS', 'EXPERIENCE_SHARE')),
    sport_code      VARCHAR(40) NOT NULL,
    title           VARCHAR(180),
    body            TEXT NOT NULL,
    district_area   VARCHAR(120),
    play_time_text  VARCHAR(120),
    skill_level     VARCHAR(60),
    slots_needed    SMALLINT NOT NULL DEFAULT 0 CHECK (slots_needed >= 0),
    slots_filled    SMALLINT NOT NULL DEFAULT 0 CHECK (slots_filled >= 0),
    match_open      BOOLEAN NOT NULL DEFAULT true,
    linked_group_id UUID REFERENCES resource_groups(id) ON DELETE SET NULL,
    media_urls      JSONB NOT NULL DEFAULT '[]'::jsonb,
    status          TEXT NOT NULL DEFAULT 'PENDING_MODERATION'
                    CHECK (status IN ('PENDING_MODERATION', 'APPROVED', 'REJECTED', 'HIDDEN_BY_MOD')),
    risk_score      SMALLINT NOT NULL DEFAULT 0,
    risk_flags      JSONB NOT NULL DEFAULT '[]'::jsonb,
    moderation_note VARCHAR(300),
    moderated_by    UUID REFERENCES users(id),
    moderated_at    TIMESTAMPTZ,
    like_count      INTEGER NOT NULL DEFAULT 0 CHECK (like_count >= 0),
    fire_count      INTEGER NOT NULL DEFAULT 0 CHECK (fire_count >= 0),
    love_count      INTEGER NOT NULL DEFAULT 0 CHECK (love_count >= 0),
    comment_count   INTEGER NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
    report_count    INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
    published_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_feed_cursor
    ON community_posts (published_at DESC, id DESC)
    WHERE status = 'APPROVED';

CREATE INDEX IF NOT EXISTS idx_community_posts_sport_cursor
    ON community_posts (sport_code, published_at DESC, id DESC)
    WHERE status = 'APPROVED';

CREATE INDEX IF NOT EXISTS idx_community_posts_type_cursor
    ON community_posts (post_type, published_at DESC, id DESC)
    WHERE status = 'APPROVED';

CREATE INDEX IF NOT EXISTS idx_community_posts_mod_queue
    ON community_posts (created_at ASC, risk_score DESC)
    WHERE status = 'PENDING_MODERATION';

CREATE INDEX IF NOT EXISTS idx_community_posts_author
    ON community_posts (author_id, created_at DESC);

-- 5. Low-Latency 2-Level Threaded Comments
CREATE TABLE IF NOT EXISTS community_comments (
    id                UUID PRIMARY KEY,
    post_id           UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    parent_comment_id UUID REFERENCES community_comments(id) ON DELETE CASCADE,
    author_id         UUID NOT NULL REFERENCES users(id),
    author_name       VARCHAR(120) NOT NULL,
    author_role       VARCHAR(30) NOT NULL DEFAULT 'USER',
    body              TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'APPROVED'
                      CHECK (status IN ('APPROVED', 'PENDING_MODERATION', 'REJECTED', 'AUTO_HIDDEN')),
    risk_score        SMALLINT NOT NULL DEFAULT 0,
    like_count        INTEGER NOT NULL DEFAULT 0 CHECK (like_count >= 0),
    report_count      INTEGER NOT NULL DEFAULT 0 CHECK (report_count >= 0),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_comments_post_visible
    ON community_comments (post_id, created_at ASC, id ASC)
    WHERE status = 'APPROVED';

CREATE INDEX IF NOT EXISTS idx_community_comments_mod_queue
    ON community_comments (created_at ASC)
    WHERE status IN ('PENDING_MODERATION', 'AUTO_HIDDEN');

-- 6. Multi-Emotion Reactions (LIKE, FIRE, LOVE)
CREATE TABLE IF NOT EXISTS community_post_reactions (
    post_id       UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reaction_type TEXT NOT NULL CHECK (reaction_type IN ('LIKE', 'FIRE', 'LOVE')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (post_id, user_id)
);

-- 7. Unified Safety & Abuse Reports Queue
CREATE TABLE IF NOT EXISTS moderation_reports (
    id              UUID PRIMARY KEY,
    target_type     TEXT NOT NULL CHECK (target_type IN ('POST', 'COMMENT', 'REVIEW')),
    target_id       UUID NOT NULL,
    reporter_id     UUID NOT NULL REFERENCES users(id),
    reason_code     VARCHAR(40) NOT NULL,
    details         VARCHAR(400),
    status          TEXT NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN', 'RESOLVED_ACTIONED', 'DISMISSED')),
    resolved_by     UUID REFERENCES users(id),
    resolution_note VARCHAR(300),
    resolved_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (target_type, target_id, reporter_id)
);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_open
    ON moderation_reports (status, created_at ASC)
    WHERE status = 'OPEN';

-- Seed realistic approved & pending community posts for immediate showcase
DO $$
DECLARE
    v_user1 UUID;
    v_user2 UUID;
    v_group1 UUID := 'a0000000-0000-0000-0000-000000000001';
    v_group3 UUID := 'a0000000-0000-0000-0000-000000000003';
BEGIN
    SELECT id INTO v_user1 FROM users ORDER BY created_at ASC LIMIT 1;
    SELECT id INTO v_user2 FROM users ORDER BY created_at DESC LIMIT 1;
    IF NOT EXISTS (SELECT 1 FROM resource_groups WHERE id = v_group1) THEN v_group1 := NULL; END IF;
    IF NOT EXISTS (SELECT 1 FROM resource_groups WHERE id = v_group3) THEN v_group3 := NULL; END IF;

    IF v_user1 IS NOT NULL THEN
        INSERT INTO community_posts (
            id, author_id, author_name, author_role, post_type, sport_code, title, body,
            district_area, play_time_text, skill_level, slots_needed, slots_filled, match_open,
            linked_group_id, media_urls, status, like_count, fire_count, love_count, comment_count,
            published_at, created_at
        ) VALUES
        (
            'f1000000-0000-0000-0000-000000000001',
            v_user1, 'Nguyễn Minh Quân', 'USER', 'RECRUIT_PLAYERS', 'PICKLEBALL',
            'Tuyển gấp 2 tay vợt giao lưu đôi nam nữ tối nay 19h30 - Sân Bách Khoa',
            'Đội mình đã chốt sẵn Sân 02 mái che thoáng mát tại Cụm Pickleball Đại Cồ Việt. Cần tìm thêm 2 bạn trình độ 2.75 - 3.25 đánh vui vẻ, chia tiền sân + bóng Franklin X-40 đều nhau. Ai rảnh comment dưới bài mình chốt slot luôn nhé!',
            'Hai Bà Trưng, Hà Nội', 'Tối nay · 19:30 – 21:30', 'DUPR 2.75 – 3.25', 4, 2, true,
            v_group1, '["/images/real-pickleball-outdoor.jpg"]'::jsonb, 'APPROVED',
            14, 9, 5, 2, now() - interval '35 minutes', now() - interval '40 minutes'
        ),
        (
            'f1000000-0000-0000-0000-000000000002',
            COALESCE(v_user2, v_user1), 'Phạm Tuấn Kiệt', 'USER', 'FIND_COURT', 'BADMINTON',
            'Cần tìm 2 sân Cầu lông thảm Yonex khu vực Đống Đa / Hai Bà Trưng tối Thứ 6',
            'CLB công ty mình khoảng 10 anh em cần thuê cố định 2 sân thảm chuẩn từ 18h-20h tối Thứ 6 hàng tuần, ưu tiên trần cao > 9m và có chỗ để ô tô. Chủ sân hoặc bạn nào biết cụm còn trống khung giờ vàng giới thiệu giúp mình nhé!',
            'Đống Đa / Hai Bà Trưng', 'Thứ 6 hàng tuần · 18:00 – 20:00', 'Phong trào khá', 2, 0, true,
            v_group3, '[]'::jsonb, 'APPROVED',
            8, 4, 2, 1, now() - interval '2 hours', now() - interval '2 hours 10 minutes'
        ),
        (
            'f1000000-0000-0000-0000-000000000003',
            v_user1, 'Hoàng Đức Anh', 'USER', 'FIND_OPPONENT', 'FOOTBALL',
            'Tìm đối bóng đá 7v7 sân Mỹ Đình tối Chủ Nhật tuần này (kèo văn minh 50-50)',
            'FC Văn phòng bọn mình đá nhẹ nhàng giữ chân, độ tuổi 25-32, cần bắt đối 7v7 khung 19h00 Chủ nhật. Cam kết chơi fair-play không xoạc ác ý. Đội nào khớp lịch để lại bình luận kết nối nhé!',
            'Nam Từ Liêm, Hà Nội', 'Chủ Nhật · 19:00 – 20:30', 'Văn phòng Fair-play', 1, 0, true,
            NULL, '[]'::jsonb, 'PENDING_MODERATION',
            0, 0, 0, 0, NULL, now() - interval '12 minutes'
        )
        ON CONFLICT (id) DO NOTHING;

        INSERT INTO community_comments (
            id, post_id, parent_comment_id, author_id, author_name, author_role, body, status, like_count, created_at
        ) VALUES
        (
            'f2000000-0000-0000-0000-000000000001',
            'f1000000-0000-0000-0000-000000000001', NULL,
            COALESCE(v_user2, v_user1), 'Trần Hải Yến', 'USER',
            'Mình đăng ký 1 slot nữ trình 3.0 nhé bạn ơi! Mình ở ngay Bạch Mai chạy qua 5 phút là tới.',
            'APPROVED', 3, now() - interval '25 minutes'
        ),
        (
            'f2000000-0000-0000-0000-000000000002',
            'f1000000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001',
            v_user1, 'Nguyễn Minh Quân', 'USER',
            'Tuyệt quá bạn Yến ơi, mình giữ 1 slot cho bạn nhé! Hẹn gặp 19h20 ở Sân 02 nha.',
            'APPROVED', 2, now() - interval '21 minutes'
        ),
        (
            'f2000000-0000-0000-0000-000000000003',
            'f1000000-0000-0000-0000-000000000002', NULL,
            v_user1, 'Đỗ Quang Huy', 'USER',
            'Bạn thử xem Nhà Thi Đấu 8 Sân Cầu Lông Đại Cồ Việt ngay trên sàn ArenaPulse nhé, thảm Yonex êm và bãi đỗ ô tô rất rộng!',
            'APPROVED', 4, now() - interval '90 minutes'
        )
        ON CONFLICT (id) DO NOTHING;
    END IF;
END $$;

