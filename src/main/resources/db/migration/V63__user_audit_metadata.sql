-- V63: Explicit user audit metadata (created_by, created_source, updated_by, profile_updated_at)
-- Keeps profile_updated_at / updated_by strictly separate from login/failed-login updates to users.updated_at.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS created_source VARCHAR(24),
    ADD COLUMN IF NOT EXISTS updated_by UUID REFERENCES users(id),
    ADD COLUMN IF NOT EXISTS profile_updated_at TIMESTAMPTZ;

ALTER TABLE users
    DROP CONSTRAINT IF EXISTS ck_users_created_source;

ALTER TABLE users
    ADD CONSTRAINT ck_users_created_source
        CHECK (
            created_source IS NULL
            OR created_source IN (
                'SELF_REGISTER',
                'GOOGLE_OAUTH',
                'ADMIN_CREATED',
                'MANAGER_CREATED',
                'SYSTEM_SEED'
            )
        );

CREATE INDEX IF NOT EXISTS idx_users_created_by ON users(created_by);
CREATE INDEX IF NOT EXISTS idx_users_updated_by ON users(updated_by);
CREATE INDEX IF NOT EXISTS idx_users_profile_updated_at ON users(profile_updated_at DESC);

-- Conservative evidence-only backfill from audit_logs (never fabricate actors for legacy rows without evidence).
UPDATE users u
SET created_by = src.actor_user_id,
    created_source = src.derived_source
FROM (
    SELECT DISTINCT ON (a.entity_id)
        a.entity_id,
        CASE
            WHEN a.action = 'ADMIN_USER_CREATED' THEN a.actor_user_id
            WHEN a.action = 'STAFF_CREATED' THEN a.actor_user_id
            WHEN a.action = 'USER_REGISTERED' THEN COALESCE(a.actor_user_id, a.entity_id::uuid)
            ELSE NULL
        END AS actor_user_id,
        CASE
            WHEN a.action = 'ADMIN_USER_CREATED' THEN 'ADMIN_CREATED'
            WHEN a.action = 'STAFF_CREATED' THEN 'MANAGER_CREATED'
            WHEN a.action = 'USER_REGISTERED' AND COALESCE(a.details->>'provider', '') = 'GOOGLE' THEN 'GOOGLE_OAUTH'
            WHEN a.action = 'USER_REGISTERED' THEN 'SELF_REGISTER'
            ELSE NULL
        END AS derived_source
    FROM audit_logs a
    WHERE a.entity_type = 'USER'
      AND a.action IN ('ADMIN_USER_CREATED', 'STAFF_CREATED', 'USER_REGISTERED')
      AND a.entity_id ~ '^[0-9a-fA-F-]{36}$'
    ORDER BY a.entity_id, a.created_at ASC
) src
WHERE u.id = src.entity_id::uuid
  AND u.created_source IS NULL
  AND (src.actor_user_id IS NULL OR EXISTS (SELECT 1 FROM users actor WHERE actor.id = src.actor_user_id));

-- Fallback evidence for Google OIDC accounts whose registration audit row may have rotated out.
UPDATE users u
SET created_by = COALESCE(u.created_by, u.id),
    created_source = 'GOOGLE_OAUTH'
WHERE u.created_source IS NULL
  AND u.email_verification_source = 'GOOGLE_OIDC';

-- Evidence-only backfill of profile_updated_at / updated_by from latest recorded USER modification audit event.
UPDATE users u
SET profile_updated_at = latest.created_at,
    updated_by = CASE
        WHEN latest.actor_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM users actor WHERE actor.id = latest.actor_user_id)
            THEN latest.actor_user_id
        ELSE NULL
    END
FROM (
    SELECT DISTINCT ON (a.entity_id)
        a.entity_id,
        a.actor_user_id,
        a.created_at
    FROM audit_logs a
    WHERE a.entity_type = 'USER'
      AND a.action IN (
          'USER_STATUS_CHANGED',
          'ACCOUNT_CONTACT_UPDATED',
          'ACCOUNT_CONTACT_VERIFIED',
          'USER_PROFILE_UPDATED',
          'PASSWORD_CHANGED'
      )
      AND a.entity_id ~ '^[0-9a-fA-F-]{36}$'
    ORDER BY a.entity_id, a.created_at DESC
) latest
WHERE u.id = latest.entity_id::uuid
  AND u.profile_updated_at IS NULL;

-- If an inactive user has a deactivation timestamp newer than (or without) any profile update audit row, reflect it.
UPDATE users u
SET profile_updated_at = u.deactivated_at,
    updated_by = u.deactivated_by
WHERE u.deactivated_at IS NOT NULL
  AND (u.profile_updated_at IS NULL OR u.deactivated_at > u.profile_updated_at);
