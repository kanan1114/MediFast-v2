-- Up Migration
-- 1. Refresh tokens: login sessions that can be revoked. Only a SHA-256 hash of
--    each token is stored, so a database leak doesn't hand out working sessions.
CREATE TABLE refresh_tokens (
    token_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash CHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    -- Why it was revoked. Only a 'rotated' token coming back means it was copied.
    revoked_reason VARCHAR(20) CHECK (revoked_reason IN ('rotated', 'logout', 'password', 'deactivated', 'reuse')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);

-- 2. Prescription files are stored in the database instead of on disk, because
--    serverless hosts like Vercel have no permanent disk.
ALTER TABLE prescriptions ADD COLUMN file_data BYTEA;
ALTER TABLE prescriptions ADD COLUMN file_size INT;
ALTER TABLE prescriptions ALTER COLUMN image_url DROP NOT NULL;

-- Down Migration
ALTER TABLE prescriptions ALTER COLUMN image_url SET NOT NULL;
ALTER TABLE prescriptions DROP COLUMN IF EXISTS file_size;
ALTER TABLE prescriptions DROP COLUMN IF EXISTS file_data;
DROP TABLE IF EXISTS refresh_tokens;
