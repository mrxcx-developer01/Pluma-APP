# Pluma - Finalized Full-Stack Plan (v1)

**Plan status:** Finalized for implementation planning. This document is not a claim that every feature is implemented.  
**Confirmed:** PostgreSQL; multi-school SaaS from launch.  
**Workspace audited:** `C:\Users\marco\OneDrive\Documents\files` (2026-12-13)

## 1. Product and v1 outcomes

Pluma is a multi-school learning and school-management system. The website, Windows desktop client and Android mobile app use one ASP.NET Core .NET 8 API and one PostgreSQL source of truth. The API enforces identity, school membership, role, class membership and record-level access. Accepted online changes should appear on connected clients within five seconds; reconnect/refetch is authoritative.

### Role workflows

- **Student:** join classes; read published lessons/activities/announcements; view tasks and rubrics; save drafts and submit work; take quizzes; see only own recorded scores/feedback; manage private notes; receive due-date and grade notifications; view own attendance.
- **Teacher:** manage assigned classes; publish lessons, activities, announcements, tasks and quizzes; take/correct attendance; review submissions; grade, give feedback or return work; monitor class progress; notify class members. Changes to published or graded work are versioned and audited.
- **Parent:** read-only view of only confirmed linked student(s), showing class/activity progress, attendance and recorded feedback/grades; receive relevant notifications. Parent sees no score until a teacher records one and cannot modify or grade work.
- **School admin:** provision/suspend school members, assign school roles, manage classes/enrollment exceptions, confirm parent links where policy requires, and view privacy-minimized school reports. Sensitive access/actions are audited.
- **Platform operator:** create/suspend schools and manage platform health. Platform operators are distinct from school admins; platform support access to student data is limited, justified and audited.

### Parent status and score rules (authoritative)

Status derives from due time, submission event, completion requirements and grading state. Status and score are separate fields.

| Situation | Parent-visible status | Score |
|---|---|---|
| Before deadline, no work started | Not started / Upcoming | None |
| Before deadline, draft or unfinished work | Not complete | None |
| At/after deadline, no submitted event | Missing (may add -draft saved, not submitted-) | None |
| Submitted but incomplete | Not complete | None unless separately recorded |
| Complete submission awaiting teacher | Submitted / Awaiting grade | None |
| Teacher recorded a grade | Graded | Recorded value and band |
| Recorded score below 75 | Graded; score outcome Failed | Recorded value and Failed band |

After a late submission, Missing changes to the current submitted/graded state, retaining the late timestamp and history. Never infer zero from absence, incompletion, pending grading or network failure. Score bands: 90-100 Excellent; 85-<90 Very Satisfactory; 80-<85 Satisfactory; 75-<80 Passed; 0-<75 Failed. Do not round across a band boundary unless the school grading policy specifies rounding.

### End-to-end workflows

1. **School/account onboarding:** platform operator creates a school and its initial school admin. School admin invites teachers/staff and provisions or approves students. Parent may register but sees no student information until link confirmation. Public clients cannot choose privileged roles. Verify email; provide password reset, session/device revocation and audit. MFA is required for staff/admin; optional for students/parents.
2. **School membership:** a global user account may belong to multiple schools, with a separate role/status per membership. User selects the active school; every API request derives/validates membership server-side. Email is globally unique and normalized.
3. **Class enrollment:** authorized teacher creates a class and a hashed, expiring, revocable join code. Student joins or school staff roster the student. API checks school, role, code expiry/capacity and duplicate enrollment. Parent accounts do not enroll in classes.
4. **Publish content:** teacher drafts, previews, and publishes lesson/activity/task/quiz with class visibility, dates/timezone, submission rules, rubric, availability and attempt policy. Only published content is visible to students/linked parents. Published/graded content edits create a new version and audit event.
5. **Student work:** notStarted is derived when no work exists; inProgress means a draft/attempt exists; submitted records an explicit submit event; graded records teacher score/feedback; returned requests revision if permitted. Keep versions/attempt history. Completion is not equivalent to a score.
6. **Grading:** authorized teacher reviews and records score/rubric/feedback, confirms, and optionally returns work. Commit grade, audit event and notification outbox atomically. Retakes default to one attempt; teacher may set the count before publishing. Late work is accepted and labeled late by default; no automatic penalty unless published policy states one. Grade corrections require a reason and preserve previous values.
7. **Attendance:** for each class meeting, teacher records present/late/absent/excused for enrolled students. Corrections require reason, actor and audit. Students see own history; linked parents see only their student-s attendance. Attendance edits require online connection.
8. **Parent link:** default is a one-time, short-lived student-generated code redeemed by a signed-in parent and confirmed by the student. Store only a code hash. A school admin may verify/confirm instead when school guardian policy requires it. Unconfirmed links reveal no student data. Revocation immediately blocks reads and realtime subscriptions.
9. **Notifications:** in-app notifications cover announcements, due reminders, missing-work changes, returned submissions and newly recorded/changed grades. Email covers verification/reset and optional notices with preferences, retry and failure states. Do not place sensitive grades in lock-screen/email subjects. Push events invalidate/refresh authorized data; they are not the source of truth.
10. **Offline/recovery:** reads may use timestamped local cache. Queue only approved student notes/task drafts by default, tagged with operation ID, client ID, entity version and createdAt. Grading, publishing, attendance, admin actions and parent linking are online-only. Offline quiz/submission resume is excluded until safe semantics are specified and tested. Pending is never shown as saved; reconnect handles idempotency, conflicts and validation errors explicitly.

## 2. Scope and deferred features

### Included in v1

Multi-school onboarding/isolation; student/teacher/parent/school-admin/platform-operator workflows above; classes/enrollment; lessons/feed; tasks/submissions/grading; quizzes/attempts/scores; notes; attendance; parent monitoring; audit; in-app notifications; cross-client sync; staff/admin MFA; teacher lesson and student assignment file attachments; responsive accessible website; WPF Windows and MAUI Android clients.

Attachments use private object storage: PostgreSQL stores metadata/ownership, storage holds bytes. Enforce school/object ownership, size/type/quota, malware scan, short-lived authorized downloads, retention/deletion and audited access. Never expose public bucket URLs or trust client MIME type alone.

### Explicitly deferred

Group tasks, peer review, chat/forums, advanced analytics/exports, biometric login, automated grading beyond objective quiz scoring, native iOS release until build environment is verified, and multi-region active-active deployment. Attendance and attachments are **included**, not deferred. Do not expose deferred features in navigation/API until scope is deliberately expanded.

## 3. Audited workspace and current implementation

The current workspace is `C:\Users\marco\OneDrive\Documents\files`; the separately supplied `C:\Users\marco\OneDrive\Documents\PLUMA-APP\PLUMA-APP` path was not found in this checkout.

- Existing web files: `index.html`, `site.css`, `app.js`, unused `jquery-3.7.1.min.js`, `logo.png`.
- Solution projects: `Pluma.Api`, `Pluma.Shared`, `Pluma.Desktop` (WPF), `Pluma.Mobile` (MAUI Android), and `database/schema.sql`, `database/seed.sql`.
- `Pluma.PreServerTester` is absent. `bin/obj` entries are generated output, not source. No root `AGENTS.md` was found.
- API was changed to Npgsql/PostgreSQL with BCrypt/JWT/rate limiting and compatibility per-user JSONB CRUD in `user_records`. It does not yet implement tenant-aware domain workflows. Current public registration permits student/teacher/parent; no privileged self-registration.
- Existing normalized PostgreSQL DDL is only an initial draft and is **not safe for multi-school production**: several tables lack `school_id`/membership constraints, and normalized tables are not wired to routes. `user_records` JSONB CRUD is transitional, not a substitute for domain authorization.
- Web is vanilla JS with basic auth/CRUD, per-tab `sessionStorage`, polling, and System/Light/Dark appearance. It is not role-aware yet. WPF and MAUI are JSON CRUD starter screens; no persisted offline queue or push sync exists. MAUI currently targets `net8.0-android` only.
- Current solution build fails in MAUI Android because Android platform references are unavailable in the installed SDK/workload combination. API and desktop builds succeeded in the last recorded check; website JS syntax check passed. PostgreSQL integration was not verified: Docker was unavailable and the running local service required unconfigured credentials. Do not treat these checks as current release evidence; rerun them after implementation.
- Existing Mongo ObjectIds are 24-character IDs; current PostgreSQL IDs are UUIDs. If retaining external prototype data, define an explicit ID map and migration. Otherwise explicitly declare local prototype data disposable.

## 4. Architecture, security and data contract

```text
Website (vanilla JS) ----+
WPF desktop ------------+--> HTTPS JSON API (.NET 8) --> private PostgreSQL
MAUI Android -----------+              |                private object storage
                                        +--> roles/tenant policy, validation, audit
                                        +--> realtime outbox + SignalR notifications
                                        +--> idempotent sync for approved offline drafts
```

- PostgreSQL is canonical. Add versioned SQL migrations and a migration-history table. Include `schools`, global `users`, `school_memberships`, invitations/join codes, classes/enrollments, feed, attendance, tasks/submission versions, quizzes/attempts, notes, parent links, attachments, notifications/preferences, audit and outbox records.
- Every tenant-owned row carries `school_id` or is constrained through a school-owned parent. Use composite unique/FK constraints to prevent cross-school references. Every query/update/delete is scoped by authenticated user + active membership + role/resource policy. Never trust client-supplied school, owner, teacher, role or grade fields.
- Global user accounts have school-scoped memberships/roles. Separate platform operator from school admin. Tenant provisioning/suspension, invites, joins, reports and file downloads are school-scoped. Suspension blocks access immediately; data deletion/retention follows approved policy.
- Normalize email server-side; database unique constraint handles concurrent registration. Passwords use a modern vetted password hasher (BCrypt acceptable for the existing .NET baseline with configured work factor); generic login failure; rate limits; short-lived tokens; refresh rotation/revocation and replay detection; staff/admin MFA. Password-reset tokens are one-use, expiring, stored hashed; revoke sessions after reset.
- **Browser session decision:** preserve the explicit independent-per-tab requirement: short-lived access JWT in `sessionStorage`, never `localStorage`, plus strict CSP, output encoding and XSS/dependency defenses. This is a documented script-readable-token trade-off. Native access token remains in memory; refresh credential in OS secure storage. If school policy later selects BFF HttpOnly cookies, browser sessions become browser-wide and that behavior must be changed/tested explicitly.
- API is reachable to clients, so do not attempt to hide it. Expose only HTTPS client routes; never expose database ports/credentials, signing secrets, debug endpoints or unauthenticated OpenAPI in production. CORS is not authorization. Use safe errors/trace IDs, rate limits, request bounds, structured redacted logs, private DB network, least-privilege DB account, backups/restoration drills and incident process.
- One versioned camelCase JSON contract. Current clients call unversioned `/api/...` compatibility routes. Implement `/api/v1/...` domain routes, migrate all clients, then deprecate generic JSON CRUD. Never allow generic document writes to bypass field/role rules or expose quiz answer keys.
- Proposed route groups: `/api/v1/auth`, `/me`, `/schools`, `/classes`, `/classes/{id}/members`, `/classes/{id}/feed`, `/classes/{id}/attendance`, `/tasks/{id}/submissions`, `/submissions/{id}/grade`, `/quizzes/{id}/attempts`, `/notes`, `/parent-links`, `/parent/students/{id}/progress`, `/notifications`, `/admin`, `/sync`, and authenticated SignalR hub.
- SignalR sends authorized change hints; clients re-fetch current authorized records. Persist outbox in same transaction as grade/publish/status changes. Reconnect uses a version/cursor. Polling fallback is bounded/backed off. Offline operations are ordered/idempotent and return per-operation success/conflict/validation outcomes.
- Store timestamps UTC; each school has an IANA timezone used for due/late boundaries. Store grading-policy version with a result. Use optimistic concurrency; SQL transactions for grading/submission/link redemption; indexes follow tenant-scoped query patterns.

## 5. UI and visual requirements

### Design direction

Reference sites are inspiration, not templates: STI/eLMS for school learning/class structure; eGovPH for clear service/trust/privacy messaging; Coursera for scannable learning/progress; Tarsi for restrained, purposeful animation and mobile polish. The supplied STI main site was available in the shared browser for review; recheck references during design because sites can change. Keep Pluma school-focused and original: calm warm neutrals, ink text, restrained teal learning action, semantic status colors, clear hierarchy, real data, no decorative fake metrics, generic gradient/glass-card dashboard or excessive animation.

Use semantic tokens and **System / Light / Dark** modes; system follows OS, explicit user setting persists. Meaning is invariant across themes. Status includes text/icon, not color alone. Respect reduced motion. Meet WCAG 2.2 AA: keyboard/focus, labels, accessible validation/live status, screen reader, zoom/reflow, contrast, touch targets, landmarks/skip link. Responsive web: desktop sidebar and focused canvas, tablet collapsible nav, phone bottom nav for Home/Classes/Tasks/More; no horizontal scrolling for core workflows.

Tarsi-inspired animation: original paper/page or feather unfolds into lesson -> task -> feedback cards, with subtle web/desktop/phone sync pulse. One short entrance or user-triggered replay, offscreen pause, static/reduced-motion alternative. Never animate real grades or imply false sync.

### Screens

1. Public landing, sign-in/register, verify email, reset password, accessible validation/errors and privacy explanation. Student self-registration only if school permits; staff/admin invitation; parent registration requires link before student data.
2. Role dashboard with actionable due/review/attendance/linked-student summaries; every count links to its filtered source. No fake totals.
3. School selector, classes, class detail, teacher roster, student join-code flow, lessons/feed, published state and attachments.
4. Task/quiz authoring and preview; student work/attempt view; submission confirmation, late label, resume/conflict states; teacher review/grading/return history.
5. Parent monitor with linked-student switcher, timeline, status definitions, recorded score only, timestamped refresh and no edit controls.
6. Attendance session/roster and audited corrections (teacher); own attendance (student); linked attendance (parent).
7. Notes with explicit private/class visibility, search, autosave acknowledgement/pending state.
8. Notification inbox/preferences; audit/admin school management; profile, sessions, security, appearance and accessibility settings.

Every screen defines loading, empty, stale-cache, offline, permission-denied, validation, server-error and conflict states. Show Saved only after server acknowledgement.

## 6. Delivery and acceptance sequence

1. **Tenant/schema first:** versioned PostgreSQL migrations, school/membership model, constraints/indexes, school timezone/grading settings, attendance, parent links, attempts/submission versions, attachments metadata, notifications/outbox/audit. Seed only non-sensitive reference data. Test fresh install and migration/rollback.
2. **API/auth:** secure registration/invites, email verify/reset, MFA for staff/admin, session revoke, tenant/role authorization, domain state transitions, attachment access, audit, safe errors, health/readiness and rate limits. Add tests before exposing routes.
3. **Shared contract and realtime/offline:** typed DTOs, client compatibility migration, idempotent draft queue, version conflicts, SignalR outbox and refetch/reconnect.
4. **Website:** responsive role-aware screens, design tokens, themes, accessibility, honest state and API-only data.
5. **WPF + MAUI Android:** same workflows and domain semantics; desktop multi-pane/keyboard navigation; mobile Shell/touch/pull-to-refresh; shared client and secure native session.
6. **Deploy/operate:** choose Philippine region if suitable managed services are available; Singapore fallback requires school data-transfer/privacy approval. HTTPS ingress; private PostgreSQL/object storage; secrets manager; backups/restore, monitoring, alerts, rollback and incident owner.

### Release acceptance tests

- Parallel same-email registration yields exactly one success and one conflict; invalid input, generic wrong-password response, reset/verify expiry and session revocation behave safely.
- Tenant matrix: provision two schools, users with multiple memberships, roles per school; attempt cross-school IDs, search, class joins, admin operations, parent links and attachment downloads. No cross-tenant reads or identifier leaks.
- Enrollment/invitation/code uniqueness, expiry, capacity, revocation and role checks; unauthorized class operations denied.
- Parent-link confirmation/revocation; unconfirmed link reveals nothing; revoked link immediately blocks API and realtime.
- Status precedence at before/after due boundary, draft, incomplete submission, awaiting grade, late submit, graded/ungraded, score thresholds 74.99/75/79.99/80/84.99/85/89.99/90/100, no score vs true zero, retakes and grade corrections.
- Attendance create/correct audit; attachment type/size/quota/scan/download authorization and delete/retention.
- Cross-client: create in Web, authorized teacher changes in WPF, Android receives event/refetch, parent sees only linked student's permitted update; verify target freshness <=5s online.
- Offline queue order/idempotency/retry/conflict and no false saved state. Verify unsupported writes remain blocked offline.
- UI keyboard/screen-reader, WCAG contrast in system/light/dark, reduced motion, small-screen reflow, validation/error/empty/stale/offline states.
- Backup restore, safe logs/errors, rate limits, TLS, CORS allow/deny and production secret checks.

### Manual end-to-end demonstration

Provision school A and school B. In A, invite teacher/student/parent; create class; enroll student; confirm parent link; publish lesson/task/quiz; take attendance; submit work; grade it. Verify each role sees only authorized records across Web/WPF/Android and parent gets no score before grade. Test no work before deadline, draft before deadline, no submission after deadline, incomplete submitted work, awaiting grade, late submit and failed recorded grade. Attempt every same operation from school B and confirm denial. Revoke parent link, suspend a user, disconnect/reconnect clients, and demonstrate event refresh, audit, conflict and recovery.

## 7. Local environment and known blockers

- Development only: API `http://0.0.0.0:5000`; website server `5500`; local Compose PostgreSQL `5433` bound to loopback. These are not production ports. Android emulator reaches host API via `10.0.2.2:5000`; physical phone uses approved LAN address/firewall. Never expose database port publicly or ship certificate bypass.
- Current environment has .NET SDK 11 and .NET 8 runtimes; API/desktop last built, but solution and explicit MAUI Android target failed due Android reference/workload mismatch. Install matching .NET 8 MAUI Android workload or deliberately upgrade MAUI target/packages together; verify before claiming Android/iOS release.
- PostgreSQL integration was not verified: Docker was unavailable and installed local PostgreSQL required credentials not configured here. Configure connection via environment/secret manager and run migrations before integration claims.
- `Pluma.PreServerTester` does not exist. Create dedicated unit/integration/browser QA projects as Stage 1/2 work; never report absent tests as passed. Run API/desktop/mobile builds separately and report actual results.

## 8. Final decisions and deferred operational configuration

Locked for v1: PostgreSQL; multi-school SaaS; ASP.NET Core .NET 8 API; vanilla JS website; WPF Windows; MAUI Android; user membership/role scoped per school; global normalized email; platform operator distinct from school admin; per-tab browser JWT requirement honored with documented XSS trade-off; native refresh credential in OS secure storage; MFA required staff/admin; student-confirmed single-use parent link with school-admin verification fallback; status precedence above; score bands above; one quiz attempt by default with teacher-configured retakes; late accepted/flagged absent explicit penalty; teacher grade corrections audited; online-only grade/publish/attendance/link actions; offline notes/task drafts only; files/attendance/notifications included; group tasks, peer review, forums/chat, advanced analytics, biometrics, iOS release and active-active regions deferred.

Still environment-specific (not product-flow gaps): exact PostgreSQL/provider version, production cloud account/domain, Philippine region availability (Singapore fallback requires approval), school-specific guardian/retention policies, email/object storage provider, budget, expected volumes and named operations owner. Resolve before production deployment; keep safe defaults and tenant security in place meanwhile.

## 9. Restored detailed web UI specification

This detail supplements the shorter screen inventory in Section 5; it does not replace the platform workflows above.

### Shared application shell and responsive behavior

- Header: Pluma/school identity, active-school switcher, active term/class context, scoped search, sync state, notification inbox, help/privacy, user/security menu, and System/Light/Dark appearance control.
- Desktop: collapsible left navigation, content canvas, optional contextual panel. Keep tables for administrative rosters only; provide a card/list alternative where space is limited. Keyboard shortcuts are optional and must be discoverable.
- Tablet: collapsible navigation and two-column layout only when the content benefits from it.
- Phone: bottom navigation for Home, Classes, Tasks, More; secondary destinations in a labeled menu. Touch targets, single-column cards, filter sheets and accessible action labels. Never rely on horizontal table scrolling for a core task.
- Navigation and data controls reflect the authenticated school membership/role. Hiding an item is not authorization; API policy remains decisive.

### Screen-specific behavior

1. **Sign in/registration:** email/password and accessible validation; password reveal; verification, reset, rate-limit and expired-session messages; disabled/loading submit states. Student account creation is policy-configurable. Teachers/admins join by invitation. A parent can register but sees no child data before confirmed linking. Never describe client-side validation as security.
2. **Student Home:** next due items, class announcements, unfinished work, recently recorded grades and attendance summary. Actions go directly to the actual item; empty state links to join a class or open published materials. No fictitious trend charts.
3. **Teacher Home:** assigned-class selector, upcoming deadlines, ungraded queue, recent attendance sessions and class announcements. Counts filter the underlying records and are school/class scoped.
4. **Parent Home:** linked-student switcher, clear last-updated time, class/status summary, attendance and notification list. Each student remains separated; no cross-student blended score unless explicitly requested by policy. The detailed status precedence from Section 1 appears in contextual help.
5. **School admin/platform operator:** role-specific boundaries and separate surfaces. School admin sees only own school's member/class operations; platform operator sees school provisioning/operational aggregates, not unrestricted student content. Any elevated support access is purpose-bound and audited.
6. **Classes:** search/filter by school membership/term, class card with teacher, subject, section, next due item and role-specific action. Detail view has overview, published feed, activities, roster/progress (authorized staff only), attendance and assessments. Join-code form reports expired/full/already-enrolled states and never reveals other schools.
7. **Lessons/feed:** chronological activity with pinned school/class notice, lesson/activity/announcement type, author/time, attachment state and publish status visible only to authorized staff. Draft -> preview -> publish -> edit/version/archive transitions are explicit. Students and linked parents see published items only.
8. **Tasks/submissions:** filters for upcoming, in progress, submitted/awaiting grade, returned, graded, missing/late. Show due time in school timezone and status text. Student draft/editor, evidence attachment upload, submit confirmation and receipt; teacher rubric/feedback/grade/return history. Parent view is read-only and separates work status from score outcome.
9. **Quizzes:** teacher authoring/preview and hidden answer key; availability and attempt count locked at publication. Student distraction-light question flow, progress, reconnect/resume rules, submit confirmation and result/review policy. API calculates objective score; never send correct answers in a student payload before policy permits review. Parent sees attempt status and only recorded score.
10. **Notes:** personal search/list/editor, explicit private vs class-shared visibility, optional class association, safe autosave acknowledgement, offline pending indicator and conflict resolution. Search only within user's permitted school scope.
11. **Attendance:** teacher selects a dated class session, sees the enrolled roster, marks Present/Late/Absent/Excused, reviews changes and submits; corrections require reason. Student sees own history; parent sees linked child's history. Admin reports are aggregate and permission-limited.
12. **Notifications:** inbox groups unread/read, shows source and timestamp, deep-links to a permitted item, and supports mark-read/preferences. Delivery failure does not lose the underlying domain change. Never leak grade details in a notification preview where device-lock privacy is a concern.
13. **Settings/security:** profile, school memberships, active sessions/revocation, MFA setup for staff/admin, password reset, appearance, accessibility, privacy and allowed export/deletion requests.

### Appearance and visual quality

- Tokens: canvas/surface/elevated surface, text/muted text, border, focus, primary action, success/warning/danger/info, overlay and shadow. Use a warm neutral base, ink text and restrained teal action color; semantic statuses keep the same meaning in both themes.
- System follows `prefers-color-scheme`; Light/Dark are user overrides persisted locally. Theme changes must not change status, role, or chart meaning. Check focus and contrast separately in each mode and high contrast OS settings.
- Motion is small, purposeful and optional. Honor `prefers-reduced-motion`; use no animation to communicate a required status or confirm a database save.
- Meet WCAG 2.2 AA target: keyboard-only operation, visible focus, skip link/landmarks, label/instructions, announced async validation/status, accessible dialogs, zoom and reflow, non-color status, adequate touch target, and contrast tests.

### Tarsi-inspired animation (design task, not an existing feature)

Create an original paper/page or feather illustration that unfolds into lesson -> task -> recorded feedback cards. A subtle sync pulse may connect web/desktop/phone silhouettes. One short entrance animation or user-triggered replay; pause when offscreen; static and reduced-motion alternatives; no copied Tarsi assets, no continuous looping, no fake live data. Prefer CSS/SVG; use heavier animation tooling only if it improves the deliverable.

## 10. Restored API contract and security detail

### Route groups and behavior

- `/api/v1/auth`: sign-up by approved policy, invitation acceptance, login, email verification, password reset, refresh/session rotation, logout/revoke, MFA enrollment/challenge for staff/admin.
- `/api/v1/me`, `/schools`, `/school-memberships`, `/invitations`: active school selection and authorized membership administration. Enforce tenant membership on every school-scoped request.
- `/api/v1/classes`, `/classes/{id}/members`, `/classes/{id}/feed`, `/classes/{id}/attendance`, `/classes/{id}/tasks`, `/classes/{id}/quizzes`: teacher/staff writes, student reads/enrollment as authorized.
- `/api/v1/tasks/{id}/submissions`, `/submissions/{id}/grade`, `/api/v1/quizzes/{id}/attempts`, `/attempts/{id}/submit`, `/scores`: role-specific DTOs, attempt/version handling, due policy and grade history. Do not expose answer keys in student reads.
- `/api/v1/notes`: user-owned records and explicit class visibility. `/api/v1/parent-links`: create/redeem/confirm/revoke. `/api/v1/parent/students/{id}/progress`: confirmed-link-only, read-only monitoring.
- `/api/v1/attendance`, `/notifications`, `/attachments`, `/admin`, `/sync`, and authenticated SignalR hub complete the v1 surface.
- Responses are camelCase. Use a consistent problem/error body with safe message and trace ID; expected codes include 400 validation, 401 unauthenticated, 403 forbidden where existence may be disclosed safely, 404 cross-tenant/non-owned object, 409 duplicate/version conflict, and 429 rate limit. Never include stack traces, SQL, token values, passwords, answer keys or other tenant identifiers in errors/logs.
- Existing unversioned generic CRUD is migration-only. During cutover, new `/api/v1` clients are built and tested first; then generic JSONB write routes are disabled. Do not let generic CRUD mutate normalized entities.

### Security, privacy and operations requirements

- TLS/HTTPS end-to-end; HSTS and secure headers at production ingress; restricted CORS allowlist; no public PostgreSQL/object-store endpoints; secrets from a secret manager, rotated and never shipped in any client.
- Login returns generic failures; rate limit by appropriate identity/IP signals; enforce password length/BCrypt byte constraints or vetted identity provider; email verification and one-use expiring hashed reset token; revoke active sessions after password reset or admin suspension.
- MFA mandatory for staff/admin. Native refresh token is rotating/revocable and kept in OS secure storage. Browser per-tab access token is intentionally JS-readable due the user's independent-tab requirement, so CSP, encoding/sanitization, dependency controls, no inline scripts and XSS testing are release gates.
- If browser auth changes to HttpOnly cookie/BFF, add anti-CSRF/origin validation and document browser-wide session behavior; CORS is not a CSRF defense.
- Authorization uses school membership plus role and resource relationship in the query/write boundary. Cross-school tests cover list, get-by-id, update/delete, search, exports, notifications, SignalR, and attachments. Validate input sizes/types/state transitions; parameterize all SQL; never bind persistence rows directly from untrusted JSON.
- Data minimization, guardian consent, access/correction/export/deletion, retention and school termination are configurable under approved school policy. Log actor/action/target/time/reason/request ID, not tokens, passwords, raw reset codes, full answer keys or unnecessary student content.
- Private object storage, malware scanning, short-lived access URLs and cleanup policies for deleted/retained content. Encrypted DB backups and tested restore; least-privilege DB user; query-plan/index review with representative multi-school load; alert on auth abuse, failures, queue lag and backup health.

## 11. Restored QA plan and local troubleshooting

### Automated/integration suites to create

1. **Auth:** parallel same normalized email -> exactly one success and one conflict; unique emails both succeed; malformed email/password/role fail; role cannot be escalated; wrong password generic 401; verification/reset expiry and replay rejected; password hash never serialized.
2. **Tenant/authorization matrix:** every role across every route; multiple school memberships/roles; cross-school IDs and parent links; platform vs school admin; assignment to unowned class; owner/school fields spoofed; suspended school/user; safe no-leak responses.
3. **Domain state:** status precedence at due-time/timezone boundaries; no score vs score zero; exact band boundaries; incomplete/late/returned/graded transitions; duplicate submit, retake, concurrent grade correction, audited attendance edit, class capacity and expired invitation.
4. **Cross-client/realtime:** create/edit/grade across Website -> WPF -> Android; linked parent receives only authorized status; event loss/reconnect refetch; measure <=5 seconds online. Test school switching and token/session isolation.
5. **Offline:** approved notes/task drafts only; operation ordering, idempotency, partial failure, retry/backoff, stale base-version conflict and user resolution; unsupported grade/publish/link actions remain disabled offline.
6. **Files/security:** school/object authorization, content-type sniffing, file-size/quota, malware scan quarantine/failure, expired download URL, deletion/retention; CORS, CSP/XSS, rate limit, token expiry/revocation, secret/log scan, backup/restore.
7. **UX/accessibility:** keyboard, screen reader, focus/modal, reduced motion, high contrast, light/dark/system contrast, zoom/reflow and 320px mobile layout, all error/loading/offline/empty/conflict states.

### Manual acceptance flow

1. Provision two schools and users in each. Attempt every cross-school read/write/search/export/notification/attachment path; all must fail without existence leakage.
2. In school A, invite teacher and student; create class, join with expiring code, create parent account and confirm one-time parent link. Verify unconfirmed/revoked links show no child data.
3. Teacher publishes a lesson, task and quiz and records a class attendance session. Student sees published work only, submits work, and takes quiz. Parent sees only the linked student.
4. Exercise parent statuses before deadline, draft/in-progress, overdue no-submit, incomplete submission, awaiting grade, late submission and recorded below-75 score. Confirm no fabricated score and exact score bands.
5. Grade/return/correct work; inspect audit history and student/parent notifications. Cross-client propagation is within target when online.
6. Disconnect, edit an allowed draft, reconnect and inspect pending/acknowledged/conflict behavior. Revoke session/link and suspend user/school; verify subsequent API/SignalR denial.

### Local development and diagnostics

- Development API uses port 5000/HTTP and binds `0.0.0.0:5000`; static web server uses 5500; Compose PostgreSQL uses 5433 bound to loopback. These are local-only settings; production ports are behind HTTPS ingress. Never publish database port 5432/5433.
- Android emulator uses `10.0.2.2:5000`; physical device uses a reachable LAN address and deliberate firewall rule. Android cleartext trust is debug-only; never ship `DangerousAcceptAnyServerCertificateValidator` or certificate bypass.
- Prefer `dotnet dev-certs https --trust` for desktop local HTTPS; Android emulator trust requires its own development certificate configuration. Keep release HTTPS strict.
- Current `.NET 8` MAUI Android project does not build in the audited SDK/workload combination. Install matching .NET 8 MAUI Android workload or upgrade target and package set together; verify platform builds independently. Do not infer iOS readiness from Android workload.
- Current local PostgreSQL service required credentials and Docker was unavailable. Configure `ConnectionStrings__Pluma`/secret manager and run the versioned migrations before integration tests; never paste production credentials into chat or source.
- `Pluma.PreServerTester` is absent. Add unit, API integration (disposable PostgreSQL), browser and client QA projects; report actual pass/fail and environment. No "zero bugs" guarantee.

## 12. Finalized v1 decisions and deployment inputs

Locked v1: PostgreSQL; multi-school SaaS; .NET 8 API; vanilla HTML/CSS/JS website; WPF Windows; MAUI Android; tenant-scoped memberships/roles; global normalized email; platform operator separate from school admin; independent browser-tab sessions via short-lived sessionStorage access JWT with XSS trade-off; native refresh in OS secure storage; MFA staff/admin; one-time student-confirmed parent linking with school-admin verification fallback; status precedence and score bands in Section 1; one quiz attempt default with teacher-configured retakes; late accepted/flagged absent explicit penalty; grade corrections audited; online-only grading/publishing/attendance/linking; offline notes/task drafts only; notifications, attendance and private attachments included.

Deferred beyond v1: group tasks, peer review, chat/forums, advanced analytics, biometrics, native iOS release until verified, active-active multi-region.

Deployment inputs still needed before production (they do not block implementation of the specified flows): exact PostgreSQL/provider version, cloud account/domain, Philippine region service availability (Singapore fallback requires school data-transfer/privacy approval), school-specific guardian/retention policy, email/object-storage provider, budget, expected volumes and named operations/incident owner.

## 13. Restored implementation checklist and detailed acceptance

### Database and migration checklist

- Add a migration ledger and apply forward-only, reviewed PostgreSQL migrations in order; do not rely on ad-hoc startup table creation in production.
- Create `schools` and `school_memberships`; enforce membership role and status per school, with global normalized unique user email.
- Add composite constraints that prove class, enrollment, task, submission, quiz, attendance, parent link and attachment belong to the same school.
- Hash class join codes, invitations and parent-link codes; show raw value once; expire, revoke and rate-limit redemption.
- Add unique enrollment rules, explicit submission attempts/versions, grade history, attendance session/record constraints and notification preferences.
- Store quiz answers separately from answer keys; only the grading service can load answer keys for a student attempt.
- Add attachment metadata with tenant, uploader, owner entity, scan status, size, hash and deletion lifecycle; bytes remain in private object storage.
- Keep timestamp storage UTC and define school IANA timezone for due dates, attendance dates and reports.
- Use decimal score storage and constrain score to 0..100; preserve exact score and grading-policy version used for band label.
- Add tenant-oriented indexes for school/membership, class/term, due tasks, submission state, attendance date, parent links, notifications and audit time.
- Use generated non-sensitive reference seeds only. Never seed accounts with plaintext passwords or production student data.
- If importing Mongo prototype data, export a manifest, map ObjectIds to UUIDs, migrate users before dependents, compare counts/relationships, sample-check privacy scope and rehearse rollback.

### API and contract checklist

- Define request/response DTOs per role; whitelist writable fields and derive owner, school, author, grader and timestamps from server identity.
- Add cursor or bounded page pagination and filter/sort allowlists to all large list endpoints; do not return every school's data.
- Return stable IDs and entity versions; require expected version on concurrent edits and return a conflict response without silently overwriting newer data.
- Use idempotency keys for submission, attendance batch, grade and offline operations; duplicate retries must not duplicate side effects or notifications.
- Keep domain state transitions in services and transaction boundaries, not UI code or client-provided booleans.
- Record an audit event with actor, active school, action, entity, reason, timestamp and request ID for privileged actions and grade/attendance corrections.
- Emit notification outbox rows in the same transaction as publish, grade, return, missing-state change or parent-link revocation.
- Ensure SignalR group membership is derived from server-side school/class membership and revalidated after reconnect or revocation.
- Validate file signatures/types and scan status before making an uploaded object downloadable; use short-lived scoped download authorization.
- Normalize API errors and correlation IDs; suppress SQL/provider exceptions and sensitive values from client responses.
- Make readiness verify required dependencies without returning connection strings, database names, package versions or secret diagnostics publicly.
- Keep `/health` minimal; expose detailed readiness only to trusted infrastructure probes.

### Client behavior checklist

- Web API origin is deployment-configured; no API key, database string or signing secret is shipped in HTML/JavaScript.
- Web stores the short-lived access JWT per tab in `sessionStorage`, clears it on sign-out/401 and does not persist it in `localStorage`.
- Desktop/mobile share typed DTOs and API semantics through `Pluma.Shared`, but UI view models remain platform-specific.
- Native refresh credentials use platform secure storage; access token remains in memory; sign-out revokes the server session when online and clears local credentials immediately.
- School switch changes active membership context and clears/reloads school-scoped cached data; no previous-school records remain visible during transition.
- Every save distinguishes saving, saved, queued/pending, conflict and failed. A network exception is never reported as a successful save.
- Empty states explain the next allowed action; forbidden items are not merely hidden if deep links can still reveal data.
- Parent screens have no edit/grading actions; student screens never receive answer keys or another student's submission payload.
- File upload communicates progress, scan-pending, rejected, retry and removal state without exposing a permanent object URL.
- Theme selection is System/Light/Dark and applies semantic tokens consistently; test status text/icon against each background.

### Release gates and ownership

- **Gate A - schema:** a clean PostgreSQL database can migrate from zero; constraints pass; migration and rollback are reviewed.
- **Gate B - API:** auth, tenant isolation, role matrix, state transitions, attachment access and audit tests pass against disposable PostgreSQL.
- **Gate C - integration:** web, WPF and Android use the same account/domain contract; cross-client status/grade update meets the five-second target in a measured environment.
- **Gate D - accessibility/security:** keyboard and screen-reader review; theme contrast; reduced motion; XSS/CSP, session handling, file scanning and secret scan complete.
- **Gate E - operations:** TLS, secrets, backups/restore, monitoring, alerts, support runbook, privacy retention settings, rollback and incident owner are ready.
- QA report records build commands, target frameworks, database version, test environment, pass/fail, defect severity and known limitations. Never call a skipped environment-dependent test passed.
- Product owner approves school policy for guardian verification, attendance corrections, grading/retakes, late work, retention and exports before production data is enabled.
- Engineering owner signs tenant threat model, migration/import report, API contract and rollback plan before production launch.
