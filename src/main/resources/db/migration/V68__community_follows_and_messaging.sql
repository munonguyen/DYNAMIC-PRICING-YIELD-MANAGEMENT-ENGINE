-- User follows and private community messaging (direct + group conversations).
CREATE TABLE community_user_follows (
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT pk_community_user_follows PRIMARY KEY (follower_id, followed_id),
    CONSTRAINT ck_community_user_follows_not_self CHECK (follower_id <> followed_id)
);
CREATE INDEX idx_community_user_follows_followed ON community_user_follows (followed_id, created_at DESC);

CREATE TABLE community_chat_conversations (
    id UUID PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('DIRECT', 'GROUP')),
    name VARCHAR(80),
    created_by UUID NOT NULL REFERENCES users(id),
    direct_user_a UUID REFERENCES users(id),
    direct_user_b UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_message_at TIMESTAMPTZ,
    CONSTRAINT ck_community_chat_conversation_shape CHECK (
        (type = 'DIRECT' AND name IS NULL AND direct_user_a IS NOT NULL AND direct_user_b IS NOT NULL AND direct_user_a < direct_user_b)
        OR (type = 'GROUP' AND name IS NOT NULL AND length(btrim(name)) BETWEEN 1 AND 80 AND direct_user_a IS NULL AND direct_user_b IS NULL)
    )
);
CREATE UNIQUE INDEX uq_community_chat_direct_pair
    ON community_chat_conversations (direct_user_a, direct_user_b) WHERE type = 'DIRECT';
CREATE INDEX idx_community_chat_conversations_activity
    ON community_chat_conversations (last_message_at DESC NULLS LAST, created_at DESC);

CREATE TABLE community_chat_members (
    conversation_id UUID NOT NULL REFERENCES community_chat_conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    member_role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (member_role IN ('OWNER', 'MEMBER')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_read_at TIMESTAMPTZ,
    left_at TIMESTAMPTZ,
    CONSTRAINT pk_community_chat_members PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX idx_community_chat_members_user_activity
    ON community_chat_members (user_id, left_at, conversation_id);

CREATE TABLE community_chat_messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES community_chat_conversations(id) ON DELETE CASCADE,
    sender_user_id UUID NOT NULL REFERENCES users(id),
    body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_community_chat_messages_conversation_time
    ON community_chat_messages (conversation_id, created_at DESC, id DESC);
CREATE TRIGGER trg_community_chat_messages_append_only
    BEFORE UPDATE OR DELETE ON community_chat_messages
    FOR EACH ROW EXECUTE FUNCTION fn_prevent_append_only_mutation();
