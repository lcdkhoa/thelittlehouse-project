---
name: entitlements
description: Use when touching tiers, the feature registry or a gate, plans and prices, checkout, orders or payments (VietQR, MoMo/VNPay IPN, proration, downgrade), discounts, or a paid capability — assignments and gradebook, question bank, co-teachers, live sessions, certificates, course backup/restore. Carries the gate catalog and the owner-tier vs actor-tier rule.
---

# Entitlements, billing & paid capabilities

`CLAUDE.md`/`AGENTS.md` keep the invariants (gate through an accessor, admin bypass, owner-tier vs
actor-tier, the disable path is open). This file is the detail behind them. As-is behaviour per
role: `docs/product/features/` F-051…F-060 (commercial), F-013…F-020 (assessment), F-035…F-038
(certificates).

## Subscription / entitlements

Tier is **independent of role**: role = what your job allows; tier = which features a plan unlocks.
Three hierarchical plans (`free` → `premium` → `ultra`) live in `Plan`/`Feature`/`PlanFeature`
(DB-driven, 60 s TTL cache). Features are **typed** (`valueType` `boolean | number | enum`); per-plan
values live in `PlanFeature` (`enabled` for booleans, `value` for number/enum), admin-editable. The
**single source of truth in code** is `FEATURE_REGISTRY` in `src/configs/features.ts` (key + type +
fail-closed default + `category`); `FEATURES` string keys derive from it.

**Per-plan numbers are data, not code.** Read them from the seed (`prisma/seed-content/plans.ts`) or
`/admin/plans`; never quote a limit from memory.

Display metadata is code-owned: `category` is the typed `FeatureCategory` (order in
`FEATURE_CATEGORY_ORDER`); names and group labels live in i18n (`features.names.*`,
`features.category.*`). The DB `Feature` row's `name/icon/order/category` columns are legacy. So
`/admin/plans` has no add/edit/delete-feature UI — a read-only, category-grouped matrix that edits
per-plan values only.

`getCatalog` builds the feature **set** from `FEATURE_REGISTRY`, not from DB rows, so a feature
deleted or renamed in the DB degrades to its registry default instead of failing a numeric gate to
`0`. `DELETE /api/admin/features/[id]` refuses a registry key (409); `npm run test:features`
(`scripts/check-feature-sync.ts`) guards registry↔seed drift — no workflow runs it yet (#121).

### Plan lifecycle (D-499)

- `catalog.plans` lists **active** plans only; entitlement cells cover **every** plan. Deactivating
  a plan stops selling it; its subscribers keep the features until expiry + grace.
- `free` is always active and cannot be deleted. A plan key never changes (409 `keyImmutable`).
  `DELETE` needs the plan switched off first (409 `deactivateFirst`) and no user or order on its key
  (409 `inUse`).
- Downgrade accepts only an active plan key (`errors.subscription.downgradeInvalidPlan`).

### Accessors

Pure resolver: `src/lib/entitlements-core.ts` (`resolveValue`/`hasFeature`; admin gets the
most-generous value). Server accessors in `src/lib/entitlements.ts`: `requireFeature` (boolean),
`getLimit` (number), `getFeatureValue` (enum), `requireWithin(req, key, current)` (quota →
`FEATURE_LOCKED` with `limit`/`current`), and `getLimitForTier(tier, key)` for Better Auth hooks. A
route gated by one static boolean uses the `withFeature(key, handler)` HOF (`src/lib/with-feature.ts`):
`export const POST = withFeature(FEATURES.X, async (req, { params }) => {…})`. Quota gates
(`requireWithin`) stay inline because they need a runtime count.

Client: `<FeatureGate>` (`src/components/FeatureGate/`) and `useFeature` / `useLimit` /
`useFeatureValue` from `EntitlementProvider` (actor-scoped). Lock badges use `ModernPremiumFeature`.

### Owner-tier client gates (D-219)

An authoring gate the server resolves on the course **owner's** tier (`requireFeatureForTier`) uses
`useOwnerFeature`/`useOwnerLimit` from `OwnerEntitlementContext` on the client, never the actor's
`useFeature` — otherwise a co-teacher on another tier sees the wrong padlock. The four `/teach`
pages (lesson, course, classroom gradebook, classroom schedule) seed it with
`buildOwnerSnapshot(catalog, ownerTier, viewerRole)`.

**Admin bypasses owner-tier gates (D-487).** Every `requireFeatureForTier(tier, key, { isAdmin })` /
`requireWithinForTier(…, { isAdmin })` call passes `isAdmin: <actor role> === "admin"` (or sits
inside an `if (role !== "admin")`). `isAdmin` is opt-in: a call that omits it blocks admin. On the
client the bypass lives only in `buildOwnerSnapshot`; add no per-component `|| role === "admin"`
(`GradebookView.tsx` and `LiveSessionsPanel.tsx` still carry a redundant one — debt). **Exception:
class seats** (`src/lib/class-seats.ts`, rule S8) stay capped on the owner's plan even for admin.
`getLimitForTier`, `hasFeatureForTier`, `getFeatureValueForTier` take no flag; they serve auth
hooks, transfer eligibility, upload caps.

Owner-scoped on the client today: QuizEditor's `quiz_media`, `interactive_chart`,
`interactive_classification`, `question_groups`, `quiz_random_pool`, `quiz_import_docx` (lesson
import, D-489) and CourseEditor's `module_access_lock`. Actor-scoped by design: CourseEditor's
`customize_appearance` controls (owner-only route ⇒ actor is the owner) and BankManager's
`quiz_import_docx` (the bank belongs to the actor).

### Gate catalog

Resolved on the course **owner's** tier via `requireFeatureForTier` unless noted.

- `device_limit` — number, resolved in `src/lib/auth-server.ts` (see the `auth` skill).
- `max_students_per_course` — enrollment cap; a plain 403, not an upsell (`enroll` route).
- `quiz_retries` — attempts per QUIZ lesson, enforced in `quiz/submit`.
- `autosave` — boolean, client `LessonEditor`.
- `quiz_import_docx` — `.docx`/JSON import: lesson import on the owner tier (D-489), bank import on
  the **actor** tier.
- `priority_support` — display-only.
- `max_private_courses` — number; `requireWithin` when a course flips **into** `PRIVATE`
  (`POST /api/courses`, `PATCH /api/courses/[id]`).
- `module_access_lock` — password or scheduled window on a module, section or lesson, through
  `resolveLockWrite` (`src/lib/access-lock-write.ts`, D-410). Clearing is never gated.
- `customize_appearance` — course accent **and** player background (`accentKey`, `bgType`/`bgColor`/
  `bgImage` on `Course`, D-278), both through `PATCH /api/courses/[id]`, gated on the **actor** —
  safe because only the owner may change them. `bgType: "none"` is never gated. Learners set no
  background; `PUT /api/courses/[id]/settings` carries no gated field.
- `quiz_media` (D-140), `interactive_chart` (D-141).
- `course_certificate` — gated on the **actor** via `requireFeature` in `src/lib/cert-config.ts`:
  the routes are owner-only, so actor tier = owner tier (D-124). Do not "fix" it to owner-tier.
- `max_assignments_per_course` + `grading_rubric` + `gradebook_export`.
- `question_bank_size` + `quiz_random_pool`.
- `co_teachers_per_course` + `live_sessions` + `announcement_email`.
- `course_backup_restore` — owner-only, not co-teachers.
- `quiz_proctoring` (D-182) — per-course `CourseProctorConfig`. Gated **only when enabling**;
  `getProctorPolicy` does not re-check the tier, so an enabled course stays proctored until the
  owner disables it.

`ai_generations_per_month` (D-135) is specced but **not in the registry**.

`/pricing` renders typed values, monthly prices only (from `PlanPrice`).

## Billing

Adapters in `src/lib/payments/` (`MOMO`, `VNPAY`, `VIETQR`).

- **Live flow = VietQR:** a self-rendered QR on `/order` + admin confirmation via
  `PATCH /api/admin/orders/[orderCode]/status` (D-114). The VietQR webhook stores only
  `{ amount, orderCode, timestamp }` from the bank notification (D-499, legal R-12).
- **MoMo/VNPay are off** unless named in `PAYMENT_GATEWAYS_ENABLED` (`src/lib/payments/config.ts`,
  D-497): unset ⇒ IPN 404 before the body is read, checkout 400 `PAYMENT_PROVIDER_DISABLED`. When
  on, `POST /api/payments/checkout` returns a signed redirect and the verified IPN
  (`POST /api/payments/[provider]/ipn`) updates `Order` in one transaction.
- Payment extends `tierExpiresAt` with proration (leftover value → bonus days at `monthly / 30`).
  Daily cron `GET /api/cron/subscriptions` (host crontab `deploy/crontab.oracle`, `CRON_SECRET`)
  expires tiers and warns 7 days ahead. Account pages: `/account/payment`, `/account/subscription`.
- An admin grants a tier without an order **only** via `PATCH /api/admin/users/[id]/tier`
  (`{ tier, months }` → `grantTierByAdmin`, audited). `tier` is not in `adminUpdateUserSchema`, so a
  grant always sets `tierExpiresAt` (D-184).

## Discounts (D-153/160)

`Discount` backs admin **CODE**s (at checkout) and **AUTO** campaigns (strikethrough price +
`CampaignBadge`). Pure core `src/lib/discount-core.ts`; no stacking (best for the buyer wins), 1000đ
floor, redemption consumed at PENDING→PAID in `applySubscriptionForOrder`. `Order.amount` is the
final payable amount; `originalAmount`/`discountAmount`/`discountId` are snapshots. Admin CRUD at
`/admin/discounts`.

## Paid capabilities

Each has a Decision Log entry; original specs: `git show 0043196f:docs/superpowers/specs/<file>`.

- **Assignments & gradebook (D-136):** `ASSIGNMENT` lesson with text/file submissions in R2,
  grading + rubric + feedback, per-course gradebook (`.xlsx` in the UI, CSV via API; no student
  gradebook). Since **D-256** an assignment may carry writing questions (`Assignment.questions`),
  which **replace** the rubric and are scored per question via `Submission.rubricScores` by
  `questionId`; the R2 body is then `{ answers: { [questionId]: string | doc } }`. Sample answers
  come only from `GET /api/lessons/[id]/assignment/hints`, after submission or final close. Helpers:
  `src/lib/assignment-questions.ts`. Every `ASSIGNMENT` lesson has an `Assignment` row (**D-255**).
- **Question bank & exams (D-137):** teacher-owned cross-course bank, copy-on-use snapshots, random
  pool + shuffle + time limit, docx→bank import.
- **Co-teachers, announcements, live sessions (D-139):** `CourseTeacher` + team-aware
  `requirePermission` (`status === "ACCEPTED"`), COURSE-audience notifications, `LiveSession`.
- **Certificates:** `CourseCertConfig`/`Certificate`/`CertRevocationRequest`, owner-issued.
- **Course backup & restore (D-155):** JSON snapshot of authored content (no learner data),
  restored by **ID-preserving diff-sync in one transaction** (`src/lib/course-backup-*.ts`) — never
  delete-then-recreate, which would cascade-wipe progress, attempts and submissions. Rate-limited;
  audited as `resource="course_backup"`.
