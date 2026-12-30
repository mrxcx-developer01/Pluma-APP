BEGIN;

ALTER TABLE schools
    ADD COLUMN IF NOT EXISTS allow_student_registration boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS auth_sessions (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    role varchar(16) NOT NULL CHECK (role IN ('school_admin','teacher','student','parent')),
    refresh_hash bytea NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_active
    ON auth_sessions(user_id,school_id,expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version varchar(40) PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO schema_migrations(version)
VALUES ('001_public_registration_sessions')
ON CONFLICT (version) DO NOTHING;

COMMIT;
