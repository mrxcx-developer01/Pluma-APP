BEGIN;

CREATE TABLE IF NOT EXISTS pending_registrations (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
    email varchar(254) NOT NULL,
    normalized_email varchar(254) NOT NULL UNIQUE,
    password_hash varchar(100) NOT NULL,
    role varchar(16) NOT NULL CHECK (role IN ('school_admin','teacher','student','parent')),
    code_hash bytea NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (normalized_email = lower(btrim(normalized_email)))
);
CREATE INDEX IF NOT EXISTS ix_pending_registrations_expiry
    ON pending_registrations(expires_at);

CREATE TABLE IF NOT EXISTS pending_email_changes (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email varchar(254) NOT NULL,
    normalized_email varchar(254) NOT NULL,
    code_hash bytea NOT NULL,
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (normalized_email = lower(btrim(normalized_email)))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_pending_email_changes_active_email
    ON pending_email_changes(normalized_email)
    WHERE consumed_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_pending_email_changes_user
    ON pending_email_changes(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS schema_migrations (
    version varchar(40) PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations(version)
VALUES ('003_email_verification_profile')
ON CONFLICT (version) DO NOTHING;

COMMIT;
