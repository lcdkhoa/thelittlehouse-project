# Product Feature Specs (As-Is)

This directory holds hand-written, English, **as-is** feature specifications for `littlehouse-project`, organized by domain.

## Rules

1. **As-is only:** Every spec describes what the code **actually does today**, never planned or desired behaviour.
2. **Discrepancies become Open Questions:** Where code disagrees with a Decision Log entry (`D-###`) or the North Star (`docs/learning-platform-redesign.md`), do **not** "fix" the behaviour in prose. Record an `OQ-NNN-k` item under `## Open questions` citing the conflicting `D-###` or file.
3. **Every claim needs evidence:** Every rule and scenario must cite repo evidence. Scenarios require at least one `test:` or `code:` line (prefer `test:`, quoting `it()`/`test()`/`describe()` titles verbatim).
4. **No real user data:** Examples must use clearly synthetic names and addresses (e.g. `Student A`, `teacher@example.test`).

## Template

All feature specs live in `docs/product/features/F-NNN-<slug>.md` and follow [`features/_template.md`](./features/_template.md).

Required sections in exact order:

1. `# F-NNN <Title>`, `Domain: ...`, `Status: as-is (verified YYYY-MM-DD)`
2. `## Summary`
3. `## Roles` — must include `student`, `teacher-owner`, `co-teacher`, `admin` (plus `teacher` / `anonymous` when relevant). Every role listed in a scenario's `Role:` line must reference that scenario in `## Roles`.
4. `## Rules` — `BR-NNN-k` items with `Evidence:`
5. `## Scenarios` — `### S-NNN-k <title>` with `Role:` (comma-separated list of allowed roles), `Given`, `When`, `Then`, and `Evidence:`
6. `## Endpoints` — table of `METHOD /api/...` matching `docs/api/permission-matrix.json`
7. `## UI surfaces` — per role, what the user sees and where (`code: <path>#<Component>`), or `None — API only.`
8. `## Data` — Prisma model or enum names matching `prisma/schema.prisma`
9. `## Open questions` — `OQ-NNN-k` items, or `None.`

## Evidence syntax

- `code: <path>#<symbol>` — top-level symbol declared in `<path>` (no line numbers).
- `test: <path> › [<describe> › ]<title>` — verbatim substring of an `it(`/`test(` title (optionally prefixed with enclosing `describe(` title segments, outermost first) matching **exactly one** `it`/`test` call in `<path>`.
- `decision: D-NNN` — decision ID present in `docs/changelogs.html`.
- `endpoint: METHOD /api/...` — route present in `docs/api/permission-matrix.json`.

## Roles

- `student` — enrolled or prospective learner.
- `teacher-owner` — `Course.ownerId`.
- `co-teacher` — `CourseTeacher` with `status = "ACCEPTED"`.
- `admin` — `User.role = "admin"`.
- `teacher` — a `teacher`-role account not on this course's team (e.g., invitee, transfer recipient, stranger).
- `anonymous` — unauthenticated visitor (when applicable).

## How to add a spec

1. Copy `docs/product/features/_template.md` to `docs/product/features/F-NNN-<slug>.md` using the next sequential `F-NNN` ID.
2. Read the route handlers, `src/lib/*` modules, their tests, relevant UI pages, and related `D-###` entries.
3. Fill every section with verified as-is behaviour and run `npm run docs:specs:check`.
4. Update the index table below.

## Verification

Run:

```bash
npm run docs:specs:check
```

Note: `spec-check.ts` verifies that every referenced file, top-level symbol, test title, decision ID, and endpoint exists in the repository, and rejects scenario headings outside `## Scenarios` as well as duplicate section headings; it does **not** prove that the cited evidence semantically supports the prose claim (that is verified by human/controller review).

## Feature Index

| ID                                                                         | Title                                                                  | Domain            | Scenarios | Open questions |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------- | --------- | -------------- |
| [F-001](./features/F-001-classes.md)                                       | Classes (OPEN, MANAGED, Lifecycle, Seats)                              | Classes & rosters | 13        | 0              |
| [F-002](./features/F-002-roster-and-class-invites.md)                      | Roster & Class Invites                                                 | Classes & rosters | 12        | 0              |
| [F-003](./features/F-003-class-student-codes.md)                           | Class Student Codes                                                    | Classes & rosters | 6         | 0              |
| [F-004](./features/F-004-class-schedule.md)                                | Class Schedule & Overrides                                             | Classes & rosters | 7         | 0              |
| [F-005](./features/F-005-co-teachers-and-owner-transfer.md)                | Co-Teachers & Owner Transfer                                           | Classes & rosters | 12        | 0              |
| [F-006](./features/F-006-live-sessions.md)                                 | Live Sessions                                                          | Classes & rosters | 9         | 1              |
| [F-007](./features/F-007-enrollment-and-my-learning.md)                    | Enrollment & My Learning                                               | Learner progress  | 11        | 0              |
| [F-008](./features/F-008-lesson-progress-and-completion.md)                | Lesson Progress & Completion                                           | Learner progress  | 10        | 0              |
| [F-009](./features/F-009-content-gating-and-unlocks.md)                    | Content Gating & Unlocks                                               | Learner progress  | 9         | 0              |
| [F-010](./features/F-010-video-watch-tracking.md)                          | Video Watch Tracking                                                   | Learner progress  | 7         | 0              |
| [F-011](./features/F-011-notes-and-highlights.md)                          | Notes & Highlights                                                     | Learner progress  | 7         | 0              |
| [F-012](./features/F-012-in-lesson-checkpoints.md)                         | In-Lesson Checkpoints                                                  | Learner progress  | 7         | 0              |
| [F-013](./features/F-013-quiz-authoring.md)                                | Quiz Authoring                                                         | Assessment        | 9         | 0              |
| [F-014](./features/F-014-quiz-attempts-and-grading.md)                     | Quiz Attempts & Grading                                                | Assessment        | 14        | 0              |
| [F-015](./features/F-015-question-bank.md)                                 | Question Bank                                                          | Assessment        | 9         | 0              |
| [F-016](./features/F-016-quiz-proctoring.md)                               | Quiz Proctoring                                                        | Assessment        | 7         | 0              |
| [F-017](./features/F-017-assignment-authoring.md)                          | Assignment Authoring                                                   | Assessment        | 11        | 0              |
| [F-018](./features/F-018-submissions-and-versions.md)                      | Submissions & Versions                                                 | Assessment        | 14        | 1              |
| [F-019](./features/F-019-grading-and-feedback.md)                          | Grading & Feedback                                                     | Assessment        | 13        | 0              |
| [F-020](./features/F-020-gradebook-teacher-review-and-exports.md)          | Gradebook, Teacher Review & Exports                                    | Assessment        | 11        | 0              |
| [F-021](./features/F-021-course-lifecycle-and-settings.md)                 | Course Lifecycle & Settings                                            | Catalog & content | 9         | 1              |
| [F-022](./features/F-022-course-structure.md)                              | Course Structure (Modules, Sections, Lessons)                          | Catalog & content | 11        | 0              |
| [F-023](./features/F-023-lesson-content-and-attachments.md)                | Lesson Content & Attachments                                           | Catalog & content | 10        | 1              |
| [F-024](./features/F-024-course-edit-log.md)                               | Course Edit Log & Purge                                                | Catalog & content | 4         | 0              |
| [F-025](./features/F-025-course-backup-and-restore.md)                     | Course Backup & Restore                                                | Catalog & content | 4         | 0              |
| [F-026](./features/F-026-public-catalog-and-course-overview.md)            | Public Catalog & Course Overview                                       | Catalog & content | 9         | 2              |
| [F-027](./features/F-027-course-series.md)                                 | Course Series                                                          | Catalog & content | 4         | 0              |
| [F-028](./features/F-028-favorites.md)                                     | Favorites                                                              | Catalog & content | 4         | 0              |
| [F-029](./features/F-029-course-invites.md)                                | Course Invites                                                         | Catalog & content | 5         | 1              |
| [F-030](./features/F-030-share-links.md)                                   | Share Links                                                            | Catalog & content | 6         | 2              |
| [F-031](./features/F-031-lesson-discussions.md)                            | Lesson Discussions                                                     | Communication     | 12        | 2              |
| [F-032](./features/F-032-course-announcements.md)                          | Course Announcements                                                   | Communication     | 11        | 3              |
| [F-033](./features/F-033-notification-inbox-and-realtime.md)               | Notification Inbox & Realtime                                          | Communication     | 16        | 4              |
| [F-034](./features/F-034-notification-preferences.md)                      | Notification Preferences                                               | Communication     | 7         | 0              |
| [F-035](./features/F-035-certificate-configuration-and-templates.md)       | Certificate Configuration & Templates                                  | Certificates      | 11        | 3              |
| [F-036](./features/F-036-certificate-issuance-and-learner-access.md)       | Certificate Issuance & Learner Access                                  | Certificates      | 13        | 4              |
| [F-037](./features/F-037-public-verification.md)                           | Public Verification                                                    | Certificates      | 5         | 3              |
| [F-038](./features/F-038-certificate-revocation.md)                        | Certificate Revocation                                                 | Certificates      | 13        | 1              |
| [F-039](./features/F-039-signup-and-email-verification.md)                 | Sign-up & Email Verification                                           | Identity & auth   | 23        | 2              |
| [F-040](./features/F-040-signin-and-routing-after-auth.md)                 | Sign-in & Routing After Auth                                           | Identity & auth   | 20        | 1              |
| [F-041](./features/F-041-passwords.md)                                     | Passwords (Change, Reset & Temp Password)                              | Identity & auth   | 19        | 2              |
| [F-042](./features/F-042-sessions-and-device-limits.md)                    | Sessions & Device Limits                                               | Identity & auth   | 13        | 2              |
| [F-043](./features/F-043-device-link-qr-signin.md)                         | Device Link (QR Sign-In)                                               | Identity & auth   | 12        | 1              |
| [F-044](./features/F-044-unverified-account-cleanup.md)                    | Unverified-Account Cleanup                                             | Identity & auth   | 5         | 0              |
| [F-045](./features/F-045-profile-avatar-and-theme.md)                      | Profile, Avatar & Theme                                                | Identity & auth   | 18        | 3              |
| [F-046](./features/F-046-role-choice-and-role-switch.md)                   | Role Choice & Role Switch                                              | Identity & auth   | 19        | 0              |
| [F-047](./features/F-047-admin-user-directory-edit-and-delete.md)          | Admin User Directory, Edit & Delete                                    | Identity & auth   | 17        | 2              |
| [F-048](./features/F-048-admin-account-controls.md)                        | Admin Account Controls (Ban, Login Warning, Role, Sessions, Passwords) | Identity & auth   | 23        | 0              |
| [F-049](./features/F-049-impersonation-and-better-auth-admin-endpoints.md) | Impersonation & Unwrapped Better Auth Admin Endpoints                  | Identity & auth   | 15        | 1              |
| [F-050](./features/F-050-demo-accounts.md)                                 | Demo Accounts                                                          | Identity & auth   | 10        | 1              |
| [F-051](./features/F-051-plans-and-prices.md)                              | Plans & Prices                                                         | Commercial        | 24        | 1              |
| [F-052](./features/F-052-features-and-plan-values.md)                      | Features & Plan Values                                                 | Commercial        | 21        | 2              |
| [F-053](./features/F-053-effective-tier-and-gate-mechanism.md)             | Effective Tier & Gate Mechanism                                        | Commercial        | 19        | 0              |
| [F-054](./features/F-054-subscription-lifecycle.md)                        | Subscription Lifecycle                                                 | Commercial        | 28        | 0              |
| [F-055](./features/F-055-owner-usage-and-limits.md)                        | Owner Usage & Limits                                                   | Commercial        | 19        | 0              |
| [F-056](./features/F-056-checkout-and-orders.md)                           | Checkout & Orders                                                      | Commercial        | 19        | 2              |
| [F-057](./features/F-057-payment-providers-and-fulfillment.md)             | Payment Providers & Fulfillment                                        | Commercial        | 18        | 2              |
| [F-058](./features/F-058-discounts.md)                                     | Discounts                                                              | Commercial        | 17        | 0              |
| [F-059](./features/F-059-proration-and-downgrade.md)                       | Proration & Downgrade                                                  | Commercial        | 13        | 1              |
| [F-060](./features/F-060-admin-orders-console.md)                          | Admin Orders Console                                                   | Commercial        | 15        | 0              |
| [F-061](./features/F-061-media-library-and-asset-metadata.md)              | Media Library & Asset Metadata                                         | Media             | 15        | 2              |
| [F-062](./features/F-062-image-and-audio-uploads.md)                       | Image & Audio Uploads                                                  | Media             | 14        | 2              |
| [F-063](./features/F-063-video-hosting-via-bunny.md)                       | Video Hosting via Bunny                                                | Media             | 15        | 1              |
| [F-064](./features/F-064-trash-restore-and-purge.md)                       | Trash, Restore & Purge                                                 | Media             | 15        | 3              |
| [F-065](./features/F-065-audio-transcripts-and-asr.md)                     | Audio Transcripts & ASR                                                | Media             | 15        | 1              |
| [F-066](./features/F-066-admin-audit-log.md)                               | Admin Audit Log                                                        | Platform ops      | 16        | 1              |
| [F-067](./features/F-067-scheduled-jobs-and-cron-run-tracking.md)          | Scheduled Jobs & Cron Run Tracking                                     | Platform ops      | 14        | 0              |
| [F-068](./features/F-068-health-checks-incidents-and-liveness.md)          | Health Checks, Incidents & Liveness                                    | Platform ops      | 16        | 0              |
| [F-069](./features/F-069-error-issues-and-log-files.md)                    | Error Issues & Log Files                                               | Platform ops      | 17        | 2              |
| [F-070](./features/F-070-csp-violation-reports.md)                         | CSP Violation Reports                                                  | Platform ops      | 10        | 0              |
