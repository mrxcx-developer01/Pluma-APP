BEGIN;

CREATE TABLE IF NOT EXISTS password_reset_codes (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash bytea NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_password_reset_codes_user
    ON password_reset_codes(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ix_password_reset_codes_active
    ON password_reset_codes(user_id, expires_at DESC)
    WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version varchar(40) PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations(version)
VALUES ('001_public_registration_sessions'), ('002_password_reset_codes')
ON CONFLICT (version) DO NOTHING;

COMMIT;
