ALTER TABLE users ADD COLUMN bio varchar(300);
ALTER TABLE users ADD COLUMN city varchar(80);
ALTER TABLE users ADD COLUMN hometown varchar(80);
ALTER TABLE users ADD COLUMN website varchar(255);
ALTER TABLE users ADD COLUMN date_of_birth date;
ALTER TABLE users ADD COLUMN gender varchar(24);
ALTER TABLE users ADD COLUMN favorite_sports jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE users ADD CONSTRAINT ck_user_profile_gender CHECK (gender IS NULL OR gender IN ('MALE','FEMALE','OTHER','PREFER_NOT_TO_SAY'));
ALTER TABLE users ADD CONSTRAINT ck_user_profile_sports CHECK (jsonb_typeof(favorite_sports)='array' AND jsonb_array_length(favorite_sports)<=8);
ALTER TABLE users ADD CONSTRAINT ck_user_profile_birthday CHECK (date_of_birth IS NULL OR date_of_birth >= DATE '1900-01-01');

CREATE TABLE user_profile_media (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id),
    kind varchar(10) NOT NULL CHECK (kind IN ('AVATAR','COVER')),
    revision uuid NOT NULL,
    storage_key varchar(180) NOT NULL,
    content_type varchar(30) NOT NULL DEFAULT 'image/jpeg' CHECK (content_type='image/jpeg'),
    file_size_bytes bigint NOT NULL CHECK (file_size_bytes>0),
    width integer NOT NULL CHECK (width>0),
    height integer NOT NULL CHECK (height>0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_profile_media UNIQUE (user_id,kind)
);
CREATE INDEX idx_community_profile_timeline ON community_posts(author_id,created_at DESC,id DESC);
