---
name: entitlements
description: Load before touching subscription tiers, the feature registry/gates, plans & prices, billing/payments (VietQR/MoMo/VNPay, IPN, proration), discounts, or any of the Phase 11-15 capabilities (assignments & gradebook, question bank, co-teachers & live sessions, certificates, course backup/restore). Carries the full gate catalog and the owner-tier vs actor-tier rules.
---

# Entitlements, billing & platform capabilities

> Moved out of the root `AGENTS.md` so it loads only when relevant. The invariants that must
> never be missed (never read `user.tier` directly; always gate through a `FEATURES` key;
> owner-tier vs actor-tier) stay in `AGENTS.md` — this file is the detail behind them.

## Subscription / entitlements

Tier is **independent of role**: role = what your job allows; tier = which features a plan unlocks. Three hierarchical plans (`free` → `premium` → `ultra`) are stored in `Plan`/`Feature`/`PlanFeature` (DB-driven, 60s TTL cache). Features are **typed** — each has a `valueType` of `boolean | number | enum`, and per-plan values live in `PlanFeature` (`enabled` for booleans, `value` for number/enum), all admin-editable. The **single source of truth in code** is the registry `FEATURE_REGISTRY` in `src/configs/features.ts` (key + type + fail-closed default + `category`); `FEATURES` string keys derive from it.

Feature **display metadata is code-owned**: `category` is a typed **`FeatureCategory` enum** (Teaching/Authoring/Learning/Account/Customize/Support, ordered by `FEATURE_CATEGORY_ORDER`) and user-facing names/group labels live in **i18n** (`features.names.*`, `features.category.*`) — the DB `Feature` row's `name/icon/order/category` columns are legacy/unused by the UI. Accordingly `/admin/plans` has **no Add/Edit/Delete-feature UI** (features are code-defined): it shows a **read-only, category-grouped value matrix** that only edits per-plan values.

The catalog's feature **set** is built from `FEATURE_REGISTRY` (not the DB rows) in `getCatalog`, so a feature that is deleted/disabled/renamed in the DB degrades to its registry default (the free baseline) instead of vanishing and failing a numeric gate to `0`. The DB owns only per-plan values + display metadata; the admin API (`DELETE /api/admin/features/[id]`) **refuses to delete a feature whose key is in the registry** (409), and `npm run test:features` (`scripts/check-feature-sync.ts`) guards registry↔seed drift.

### Accessors

The pure resolver is `src/lib/entitlements-core.ts` (`resolveValue`/`hasFeature`, admin gets the most-generous value). Server accessors in `src/lib/entitlements.ts`: `requireFeature` (boolean gate), `getLimit` (number), `getFeatureValue` (enum), `requireWithin(req, key, current)` (quota gate → `FEATURE_LOCKED` with `limit`/`current`), plus `getLimitForTier(tier, key)` for Better Auth hooks. For a route gated by a single static boolean feature, prefer the `withFeature(key, handler)` HOF (`src/lib/with-feature.ts`) — it runs the gate before the handler and routes errors through `handleApiError`, e.g. `export const POST = withFeature(FEATURES.X, async (req, { params }) => {…})`. Quota gates (`requireWithin`) stay inline since they need a runtime count.

Client: `<FeatureGate>` (`src/components/FeatureGate/`) and `useFeature` / `useLimit` / `useFeatureValue` from `EntitlementProvider` (actor-scoped). Client lock badges use the shared `ModernPremiumFeature` (`src/components/ModernPremiumFeature/`) + `useFeature`/`useLimit`.

### Owner-tier client gates (D-219)

Any authoring gate the server resolves on the course-**OWNER's** tier (`requireFeatureForTier`) must use `useOwnerFeature`/`useOwnerLimit` from **`OwnerEntitlementContext`**, NOT the actor's `useFeature` — else a co-teacher whose tier differs from the owner sees the wrong padlock (locked though the server would accept, or unlocked then 403 on save). The four `/teach` pages (lesson, course, classroom gradebook, classroom schedule) seed it with `buildOwnerSnapshot(catalog, ownerTier, viewerRole)` (`src/lib/entitlements-core.ts`).

**Admin bypasses owner-tier gates (D-487).** On the server every `requireFeatureForTier(tier, key, { isAdmin })` / `requireWithinForTier(tier, key, current, { isAdmin })` call passes `isAdmin: <actor role> === "admin"` (or sits inside an existing `if (role !== "admin")`); `isAdmin` is opt-in, so a new call that omits it blocks admin — always pass it. On the client the bypass lives only in `buildOwnerSnapshot` (admin viewer ⇒ most-generous values); never add a per-component `|| role === "admin"` (existing debt, not precedent: `GradebookView.tsx` and `LiveSessionsPanel.tsx` still carry one, now redundant). **Exception: class seats** (`src/lib/class-seats.ts`, rule S8) stay capped on the owner plan even for admin. The other `*ForTier` helpers (`getLimitForTier`, `hasFeatureForTier`, `getFeatureValueForTier`) take no flag: they serve auth hooks, transfer eligibility, upload caps and certificates.

Currently owner-scoped in the client: QuizEditor's `quiz_media`/`interactive_chart`/`interactive_classification`/`question_groups`/`quiz_random_pool`/`quiz_import_docx` (lesson `.docx`/JSON import, D-489 — a co-teacher may import, so the gate cannot sit on the actor) and CourseEditor's `module_access_lock`. Actor-scoped by design: CourseEditor's two `customize_appearance` controls (accent picker + background picker) — those edits are owner-only server-side, so the actor is the owner; and `BankManager`'s `quiz_import_docx` (bank import) — the question bank belongs to the actor, not to a course.

### Gate catalog

The device-session limit (`device_limit`, free 2 / premium 5 / ultra 10) is a numeric feature resolved through this system (`src/lib/auth-server.ts`).

Phase 2 gates:

- `max_students_per_course` — enrollment cap by **course-owner** tier; a plain 403, not an upsell (`enroll` route).
- `quiz_retries` — per-plan attempts, backed by `QuizAttempt`, enforced in `quiz/submit` for QUIZ lessons only.
- `autosave` — boolean, client `LessonEditor`.
- `quiz_import_docx` — boolean, `.docx`/JSON import. Lesson import routes + QuizEditor buttons gate on the course OWNER tier (D-489); bank import routes + BankManager buttons on the ACTOR tier.
- `priority_support` — display-only.
- `max_private_courses` — number, free **0** / premium 30 / ultra 1000; `requireWithin` when a course flips **into** `PRIVATE` (`POST /api/courses` + `PATCH /api/courses/[id]`).
- `module_access_lock` — boolean, premium+; `requireFeature` when a module, section or lesson sets a password or scheduled window (module/section/lesson create/update routes, via `resolveLockWrite` in `src/lib/access-lock-write.ts`; owner-tier, D-410). Clearing is never gated.
- `customize_appearance` — boolean, premium+, category **Customize**. Gates the course accent **and** the player's content background. Both are **owner-only** columns on `Course` (`accentKey`, `bgType`/`bgColor`/`bgImage` — the background moved off the per-learner `CourseSetting` row in D-278), both written through `PATCH /api/courses/[id]`, and both gated on the **actor** via `requireFeature` + `useFeature` — safe precisely because the route restricts the change to the owner, so actor tier _is_ owner tier (admin bypasses both). Turning a background on is gated; setting `bgType: "none"` never is, so a lapsed owner can always clear it. Learners cannot set a background at all — `PUT /api/courses/[id]/settings` carries no gated field and is plain free reading prefs.

Also in the registry, all resolved on the course-OWNER's tier via `requireFeatureForTier` unless noted:

- `quiz_media` (bool — media on quiz Q/A, D-140), `interactive_chart` (bool — CHART questions, D-141).
- `course_certificate` (bool — issue completion certificates).
- `max_assignments_per_course` (number 2/20/∞) + `grading_rubric` (bool) + `gradebook_export` (bool, Ultra) [Phase 11].
- `question_bank_size` (number 50/500/5000) + `quiz_random_pool` (bool) [Phase 12].
- `co_teachers_per_course` (number 0/1/5) + `live_sessions` (bool) + `announcement_email` (bool, Ultra) [Phase 13].
- `course_backup_restore` (bool, Ultra-only, owner-only — not co-teachers).
- `quiz_proctoring` (bool, premium+; D-182) — per-course `CourseProctorConfig` enabling clipboard poisoning + tab-away tracking + a retyped-pledge overlay + per-question timing, reported in the gradebook. Gated **only when enabling** — the disable path is never gated so a downgraded owner can always turn it off — and `getProctorPolicy` does not re-check the owner's tier, so already-enabled courses stay proctored until the owner disables them.

Phase 14's `ai_generations_per_month` is specced but **not yet in the registry**. `src/configs/features.ts` is the authoritative list.

Public pricing page at `/pricing` renders typed values (monthly prices only — the yearly toggle was deferred; prices sourced from `PlanPrice`).

## Billing integration

Three provider adapters exist in `src/lib/payments/` (`MOMO`, `VNPAY`, `VIETQR`). **The live flow is `VIETQR`: a self-rendered VietQR QR on the internal `/order` page + manual admin confirmation via `PATCH /api/admin/orders/[orderCode]/status` (D-114). MoMo/VNPay (signed gateway redirect + verified IPN) are implemented but hidden in the UI pending business registration.**

Checkout requests (`POST /api/payments/checkout`) generate a signed gateway redirect URL for MoMo/VNPay, or an `/order` redirect + admin email for VietQR. Gateways communicate status asynchronously via verified IPN webhooks (`POST /api/payments/[provider]/ipn`), which act as the source of truth, updating `Order` status atomically within a transaction to prevent double-fulfillment.

The user's tier is extended (`tierExpiresAt`) with proration logic (Google Play `IMMEDIATE_WITH_TIME_PRORATION` rules converting leftover value to bonus days at daily rate `monthly / 30`) or immediately downgraded (non-payment, credit-converting days extension). Daily cron (`GET /api/cron/subscriptions`, called by the host crontab in `deploy/crontab.oracle` with `CRON_SECRET`) expires user tiers and alerts them 7 days prior. Active plan info, proration previews, and order history render under `/account/payment` (detail at `/account/subscription`).

An admin may grant a tier without an order **only** via `PATCH /api/admin/users/[id]/tier` (`{ tier, months }` → `grantTierByAdmin`, audited); `tier` is deliberately **not** in `adminUpdateUserSchema`, so a grant always sets `tierExpiresAt` and can never be perpetual (D-184).

The payment specs (`2026-06-30-payment-integration-design.md`, `2026-07-01-payment-integration-fe-design.md`) were removed from the tree on 2026-11-16; read one with `git show 0043196f:docs/superpowers/specs/<file>`. The code and the Decision Log are the live source.

## Discounts (D-153/160)

The `Discount` model backs both admin-managed **CODE**s (applied at checkout) and **AUTO** campaigns (auto-applied, strikethrough pricing + `CampaignBadge` countdown). Pure core `src/lib/discount-core.ts`; **no stacking** (best-for-buyer wins), 1000đ floor, redemption consumed at PENDING→PAID inside `applySubscriptionForOrder`. `Order.amount` stays the final payable amount (VietQR/IPN exact-match untouched); `originalAmount`/`discountAmount`/`discountId` are snapshot columns. Admin CRUD at `/admin/discounts`.

## Platform capabilities beyond the core (Phases 11–15)

Shipped since the original roadmap (see the Decision Log for each; original specs in git history: `git show 0043196f:docs/superpowers/specs/2026-07-04-phase-<n>-….md`):

- **Assignments & gradebook (Phase 11, D-136):** `ASSIGNMENT` lesson type with text/file submissions in R2 (`Assignment`/`Submission`), teacher grading + rubric + feedback, per-course gradebook (teacher matrix; `.xlsx` export in the UI, CSV via the API only; no student gradebook view). Since **D-256** an assignment may instead carry a list of writing questions (`Assignment.questions`: prompt + short/long box + word limits + points + sample answer), which **replace** the rubric as the grading breakdown (the two are mutually exclusive) and are scored per question via `Submission.rubricScores` matched on `questionId`. The R2 body is then `{ answers: { [questionId]: string | doc } }` — the legacy bare-doc shape still reads fine. Sample answers never travel with the config: they come from `GET /api/lessons/[id]/assignment/hints`, unlocked only once the student has submitted or submissions are permanently closed. Pure helpers (word count, both body shapes, hint stripping, unlock rule) live in `src/lib/assignment-questions.ts`. Every `ASSIGNMENT` lesson is guaranteed an `Assignment` row (**D-255**) — without one the player used to hide the submit form silently.
- **Question bank & exams (Phase 12, D-137):** teacher-owned cross-course bank (`BankQuestion`/`BankQuestionOption`, copy-on-use snapshots), quiz random pool + shuffle + time limit, docx→bank import.
- **Class & communication (Phase 13, D-139):** per-course announcements (COURSE-audience notifications), **co-teachers** (`CourseTeacher` + team-aware `requirePermission` — owner-only allowlist to invite, `courseTeamRole` gates on `status==="ACCEPTED"`), live-session schedule (`LiveSession`, `publishAt` reminders).
- **Course overview & series (Phase 15, D-147):** Coursera-style overview landing at `/courses/[slug]` (hero + Enroll CTA, tabs, instructor card); the **player moved to `/courses/[slug]/learn`**. PUBLIC-course overview + `/instructor/[id]` profile are anonymous-accessible (middleware allowlist + loader RBAC). `CourseSeries` is a light owner-only shelf.
- **Certificates:** owner-issued branded completion certificates (`CourseCertConfig`/`Certificate`/`CertRevocationRequest`), gated by `course_certificate` on the owner's tier.
- **Course backup & restore (D-155, Ultra, owner-only):** owner downloads a single JSON snapshot of authored content (no learner data) and restores via **ID-preserving diff-sync in one transaction** (`src/lib/course-backup-*.ts`) — never delete-then-recreate (would cascade-wipe `LessonProgress`/`QuizAttempt`/`Submission`). Rate-limited; audited into `AdminAuditLog` (`resource="course_backup"`), viewable at `/admin/audits`.
- **AI-assisted authoring (Phase 14, D-135):** specced (draft-only quiz/summary generation via `src/lib/ai/` + Anthropic API, `ai_generations_per_month` quota) but **not yet implemented**.
