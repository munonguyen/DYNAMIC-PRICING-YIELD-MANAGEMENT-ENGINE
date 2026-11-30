-- V34: Expand community post reactions to support full Facebook-style reaction palette
-- Reactions: LIKE, LOVE, FIRE, HAHA, WOW, SAD, ANGRY

DO $$
DECLARE
    constraint_row RECORD;
BEGIN
    FOR constraint_row IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'community_post_reactions'::regclass
          AND contype = 'c'
    LOOP
        EXECUTE format('ALTER TABLE community_post_reactions DROP CONSTRAINT %I', constraint_row.conname);
    END LOOP;
END $$;

ALTER TABLE community_post_reactions
    ADD CONSTRAINT chk_community_post_reactions_type
    CHECK (reaction_type IN ('LIKE', 'LOVE', 'FIRE', 'HAHA', 'WOW', 'SAD', 'ANGRY'));

ALTER TABLE community_posts
    ADD COLUMN IF NOT EXISTS haha_count  INTEGER NOT NULL DEFAULT 0 CHECK (haha_count >= 0),
    ADD COLUMN IF NOT EXISTS wow_count   INTEGER NOT NULL DEFAULT 0 CHECK (wow_count >= 0),
    ADD COLUMN IF NOT EXISTS sad_count   INTEGER NOT NULL DEFAULT 0 CHECK (sad_count >= 0),
    ADD COLUMN IF NOT EXISTS angry_count INTEGER NOT NULL DEFAULT 0 CHECK (angry_count >= 0);

