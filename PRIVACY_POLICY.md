# Pluma Privacy Policy

> **Pre-production notice:** This is a development build. Known security gaps are listed in `security-pentest/PENTEST_REPORT.md`. Do not enter real student or family data until those gaps are closed.

## 1. Scope

Pluma is a school learning workspace: classes, lessons, tasks, quizzes, notes, attendance, grades, notifications and parent progress. Each school controls its own school records. The Pluma operator runs the platform and handles account, security and operational data as agreed with the school. This Policy does not cover outside services such as Google Fonts or your school's email or messaging provider.

## 2. What we collect

- **Account:** your name, email and password (stored only as a hash), plus your role and school membership.
- **Sign-in:** a short-lived access token and a refresh token (stored only as a hash). Your IP address is used briefly for rate limiting and may appear in server logs.
- **Classes:** class details (name, subject, section, grade level, teacher), enrollment, and one-time join codes (stored only as hashes).
- **Learning records:** lessons and announcements, tasks, submissions, grades and feedback, quiz answers and scores, notes, attendance, and related audit and notification records.
- **Parent links:** one-time link codes (stored only as hashes) and link status. A parent sees nothing about a student until the student confirms the link.
- **On your device:** sign-in tokens for the current tab, plus settings (language, theme, text size, accessibility), drafts and saved items in your browser. Clearing browser data signs you out.
- **Not collected:** file uploads are not enabled. We use no advertising or analytics cookies or SDKs.

**Current gap:** email ownership is not yet verified, and multi-factor authentication for staff is not yet available.

## 3. Why we use it

- Create and protect accounts, and enforce school roles.
- Deliver classes, lessons, tasks, quizzes, notes and attendance.
- Record and share grades, feedback and progress with the right people.
- Let a parent follow a linked student's progress.
- Keep the service secure, investigate misuse, and meet school and legal obligations.

We never sell personal data or use student content for advertising.

## 4. Who can see it

| Role | Can see |
|---|---|
| **Student** | Own profile and classes, published content without answer keys, own work, grades, notes and attendance |
| **Parent** | Nothing until the student confirms a link; then only that student's progress and attendance, read-only |
| **Teacher** | Their own classes: roster, content, submissions, grades and attendance |
| **School administrator** | Members, classes and records within their own school only |
| **Platform operator** | School setup, health and security logs; support access must be limited and audited |

## 5. Children's privacy

Pluma is used in schools and handles data about minors. Schools and guardians are responsible for the required consent before students are invited or allowed to register. Parent access always requires a student-confirmed link.

## 6. Retention

- Invitation codes last 2 days; class join codes 1–168 hours; parent link codes 24 hours.
- Sign-in sessions last 15 minutes (access) and 14 days (refresh); they are revoked on sign-out, suspension or deactivation.
- School records (grades, attendance, audit) are kept for the school's records. Automated retention and self-service export or deletion are **not implemented yet**.

For access, correction, export or deletion, contact your school administrator.

## 7. Security

We use parameterized database queries, school and role checks on every request, hashed passwords and tokens, short-lived tokens, server-side quiz grading, an origin allowlist, and rate limiting on sign-in.

**Known gaps before production:** no email verification or multi-factor authentication, no enforced HTTPS or strict security headers in the local build, incomplete audit coverage, and no automated retention or export. Details are in `security-pentest/PENTEST_REPORT.md`.

## 8. Changes

We may update this Policy as the service evolves. Material changes will be shared with school administrators. You may also raise a concern with your local data protection authority.
