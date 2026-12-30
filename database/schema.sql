BEGIN;

CREATE TABLE IF NOT EXISTS schools (
    id uuid PRIMARY KEY,
    name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
    slug varchar(80) NOT NULL UNIQUE,
    status varchar(16) NOT NULL CHECK (status IN ('pending','active','suspended','closed')),
    time_zone varchar(64) NOT NULL DEFAULT 'Asia/Manila',
    allow_student_registration boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE schools ADD COLUMN IF NOT EXISTS allow_student_registration boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY,
    name varchar(120) NOT NULL CHECK (btrim(name) <> ''),
    email varchar(254) NOT NULL,
    normalized_email varchar(254) NOT NULL UNIQUE,
    password_hash varchar(100) NOT NULL,
    email_verified_at timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (normalized_email = lower(btrim(normalized_email)))
);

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

CREATE TABLE IF NOT EXISTS platform_operators (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS school_memberships (
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role varchar(16) NOT NULL CHECK (role IN ('school_admin','teacher','student','parent')),
    status varchar(16) NOT NULL CHECK (status IN ('invited','active','suspended','left')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id,user_id),
    UNIQUE (school_id,user_id,role)
);
CREATE INDEX IF NOT EXISTS ix_membership_user ON school_memberships(user_id,status,school_id);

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

CREATE TABLE IF NOT EXISTS invitations (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    email_normalized varchar(254) NOT NULL,
    role varchar(16) NOT NULL CHECK (role IN ('school_admin','teacher','student','parent')),
    code_hash bytea NOT NULL UNIQUE,
    invited_by uuid NOT NULL REFERENCES users(id),
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS classes (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    teacher_id uuid NOT NULL,
    name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
    subject varchar(100) NOT NULL DEFAULT '',
    section varchar(80) NOT NULL DEFAULT '',
    grade smallint CHECK (grade IS NULL OR grade BETWEEN 1 AND 12),
    archived_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id,id),
    FOREIGN KEY (school_id,teacher_id) REFERENCES school_memberships(school_id,user_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_classes_school_teacher ON classes(school_id,teacher_id,archived_at);

CREATE TABLE IF NOT EXISTS class_join_codes (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    code_hash bytea NOT NULL UNIQUE,
    created_by uuid NOT NULL REFERENCES users(id),
    expires_at timestamptz NOT NULL,
    max_uses integer CHECK (max_uses IS NULL OR max_uses > 0),
    uses integer NOT NULL DEFAULT 0 CHECK (uses >= 0),
    revoked_at timestamptz,
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS enrollments (
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    student_id uuid NOT NULL,
    status varchar(16) NOT NULL CHECK (status IN ('active','removed')),
    enrolled_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (school_id,class_id,student_id),
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_enrollments_student ON enrollments(school_id,student_id,status);

CREATE TABLE IF NOT EXISTS parent_links (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    parent_id uuid NOT NULL,
    student_id uuid NOT NULL,
    status varchar(16) NOT NULL CHECK (status IN ('pending','confirmed','revoked','expired')),
    code_hash bytea,
    expires_at timestamptz,
    confirmed_by uuid REFERENCES users(id),
    confirmed_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (parent_id <> student_id),
    FOREIGN KEY (school_id,parent_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_parent_link_active ON parent_links(school_id,parent_id,student_id) WHERE status IN ('pending','confirmed');
CREATE INDEX IF NOT EXISTS ix_parent_links_student ON parent_links(school_id,student_id,status);

CREATE TABLE IF NOT EXISTS parent_link_codes (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    student_id uuid NOT NULL,
    code_hash bytea NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL,
    redeemed_by uuid REFERENCES users(id),
    redeemed_at timestamptz,
    confirmed_at timestamptz,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS feed_items (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    author_id uuid NOT NULL REFERENCES users(id),
    kind varchar(20) NOT NULL CHECK (kind IN ('lesson','activity','announcement')),
    title varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    body text NOT NULL DEFAULT '',
    status varchar(16) NOT NULL CHECK (status IN ('draft','published','archived')),
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_feed_class_published ON feed_items(school_id,class_id,published_at DESC);

CREATE TABLE IF NOT EXISTS tasks (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    creator_id uuid NOT NULL REFERENCES users(id),
    title varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    description text NOT NULL DEFAULT '',
    due_at timestamptz,
    status varchar(16) NOT NULL CHECK (status IN ('draft','published','archived')),
    grading_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id,id),
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_tasks_class_due ON tasks(school_id,class_id,due_at,id);

CREATE TABLE IF NOT EXISTS task_submissions (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    task_id uuid NOT NULL,
    student_id uuid NOT NULL,
    status varchar(16) NOT NULL CHECK (status IN ('inProgress','submitted','returned','graded')),
    content text NOT NULL DEFAULT '',
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    submitted_at timestamptz,
    completed_at timestamptz,
    score numeric(5,2) CHECK (score IS NULL OR score BETWEEN 0 AND 100),
    feedback text,
    graded_by uuid REFERENCES users(id),
    graded_at timestamptz,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id,id),
    UNIQUE (school_id,task_id,student_id),
    FOREIGN KEY (school_id,task_id) REFERENCES tasks(school_id,id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE,
    CHECK (score IS NULL OR status='graded'),
    CHECK (status <> 'graded' OR (score IS NOT NULL AND graded_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_submissions_student ON task_submissions(school_id,student_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS ix_submissions_task ON task_submissions(school_id,task_id,status,student_id);

CREATE TABLE IF NOT EXISTS submission_versions (
    submission_id uuid NOT NULL REFERENCES task_submissions(id) ON DELETE CASCADE,
    version integer NOT NULL CHECK (version > 0),
    content text NOT NULL,
    submitted_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (submission_id,version)
);

CREATE TABLE IF NOT EXISTS quizzes (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    creator_id uuid NOT NULL REFERENCES users(id),
    title varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    description text NOT NULL DEFAULT '',
    questions jsonb NOT NULL CHECK (jsonb_typeof(questions)='array'),
    max_attempts smallint NOT NULL DEFAULT 1 CHECK (max_attempts > 0),
    status varchar(16) NOT NULL CHECK (status IN ('draft','published','archived')),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id,id),
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_quizzes_class ON quizzes(school_id,class_id,status,published_at DESC);

CREATE TABLE IF NOT EXISTS quiz_attempts (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    quiz_id uuid NOT NULL,
    student_id uuid NOT NULL,
    attempt_number smallint NOT NULL CHECK (attempt_number > 0),
    answers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answers)='array'),
    status varchar(16) NOT NULL CHECK (status IN ('inProgress','submitted','graded')),
    score numeric(5,2) CHECK (score IS NULL OR score BETWEEN 0 AND 100),
    started_at timestamptz NOT NULL DEFAULT now(),
    submitted_at timestamptz,
    graded_at timestamptz,
    graded_by uuid REFERENCES users(id),
    UNIQUE (school_id,quiz_id,student_id,attempt_number),
    FOREIGN KEY (school_id,quiz_id) REFERENCES quizzes(school_id,id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notes (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    class_id uuid,
    title varchar(200) NOT NULL CHECK (btrim(title) <> ''),
    content text NOT NULL DEFAULT '',
    visibility varchar(12) NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','class')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (school_id,owner_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_notes_owner_updated ON notes(school_id,owner_id,updated_at DESC);

CREATE TABLE IF NOT EXISTS attendance_sessions (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    class_id uuid NOT NULL,
    starts_at timestamptz NOT NULL,
    created_by uuid NOT NULL REFERENCES users(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (school_id,id),
    FOREIGN KEY (school_id,class_id) REFERENCES classes(school_id,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS attendance_records (
    school_id uuid NOT NULL,
    session_id uuid NOT NULL,
    student_id uuid NOT NULL,
    status varchar(12) NOT NULL CHECK (status IN ('present','late','absent','excused')),
    updated_by uuid NOT NULL REFERENCES users(id),
    reason text,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (session_id,student_id),
    FOREIGN KEY (school_id,session_id) REFERENCES attendance_sessions(school_id,id) ON DELETE CASCADE,
    FOREIGN KEY (school_id,student_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notifications (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    user_id uuid NOT NULL,
    kind varchar(40) NOT NULL,
    title varchar(180) NOT NULL,
    entity_type varchar(40),
    entity_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    read_at timestamptz,
    FOREIGN KEY (school_id,user_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(school_id,user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS attachments (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL,
    owner_id uuid NOT NULL,
    object_key varchar(500) NOT NULL UNIQUE,
    file_name varchar(255) NOT NULL,
    media_type varchar(120) NOT NULL,
    byte_length bigint NOT NULL CHECK (byte_length BETWEEN 1 AND 52428800),
    sha256 bytea,
    scan_status varchar(16) NOT NULL CHECK (scan_status IN ('pending','clean','rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (school_id,owner_id) REFERENCES school_memberships(school_id,user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    school_id uuid REFERENCES schools(id) ON DELETE SET NULL,
    actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
    action varchar(80) NOT NULL,
    entity_type varchar(60) NOT NULL,
    entity_id uuid,
    reason text,
    request_id varchar(80),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_audit_school_time ON audit_events(school_id,created_at DESC);

CREATE TABLE IF NOT EXISTS outbox_events (
    id uuid PRIMARY KEY,
    school_id uuid NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
    event_type varchar(80) NOT NULL,
    entity_id uuid NOT NULL,
    payload jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    dispatched_at timestamptz
);
CREATE INDEX IF NOT EXISTS ix_outbox_pending ON outbox_events(created_at) WHERE dispatched_at IS NULL;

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

COMMIT;
