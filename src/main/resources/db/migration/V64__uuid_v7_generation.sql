-- Add UUID v7 generation without rewriting any existing key or foreign key.
-- Uses only PostgreSQL 13+ built-ins; no extension or PostgreSQL 18 upgrade is required.
CREATE FUNCTION arenapulse_uuid_v7() RETURNS uuid
LANGUAGE plpgsql VOLATILE
SET search_path = pg_catalog
AS $$
DECLARE
    value bytea := uuid_send(gen_random_uuid());
    unix_ms bigint := floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint;
BEGIN
    -- RFC 9562 section 5.7: 48-bit Unix milliseconds, version 7 and RFC variant.
    -- gen_random_uuid supplies the 74 random bits and the already-correct variant.
    FOR i IN 0..5 LOOP
        value := set_byte(value, i, ((unix_ms >> (8 * (5 - i))) & 255)::integer);
    END LOOP;
    value := set_byte(value, 6, (get_byte(value, 6) & 15) | 112);
    RETURN encode(value, 'hex')::uuid;
END;
$$;

COMMENT ON FUNCTION arenapulse_uuid_v7() IS
    'RFC 9562 UUID v7 for new records; random suffix, no global ordering guarantee within one millisecond.';

ALTER TABLE user_profile_media ALTER COLUMN id SET DEFAULT arenapulse_uuid_v7();
