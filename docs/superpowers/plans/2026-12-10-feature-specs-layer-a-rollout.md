# Feature Specs Layer A — Rollout of the 9 Remaining Domains

> **For agentic workers:** one domain = one branch = one PR. Follow the pilot exactly: template, evidence syntax and checker are in `docs/product/README.md` and `docs/product/features/_template.md`; F-001…F-006 are the worked examples.

**Goal:** As-is feature specs for every domain of the ERD (`scripts/docs/erd-domains.ts`), so that every model and every handler in `docs/api/permission-matrix.json` belongs to at least one spec.

**Spec:** `docs/superpowers/specs/2026-12-10-feature-specs-layer-a-pilot-design.md` (pilot, approved and merged as PR #38, D-483). The owner approved the template on 2026-12-10.

> **Status (2026-12-13): complete.** All ten domains merged (last: PR #142). 70 specs, 886 scenarios; 66/66 ERD models and 224/224 matrix handlers covered. Milestone: D-493. Scanner nits #30 done (PR #145); layer C done (D-494).

## Domain order

F-numbers continue in sequence across PRs. One PR is open at a time.

| # | Domain (ERD) | Why this position |
| - | ------------ | ----------------- |
| 2 | Learner progress | Next to Classes in the Moodle core; gating (D-17, D-307, D-410→414) branches by role and mode. |
| 3 | Assessment | Largest domain (quizzes, assignments, gradebook, question bank, proctoring). May split into two PRs. |
| 4 | Catalog & content | Courses, modules, sections, lessons, series, favorites, `CourseInvite` + share links, edit log. |
|   | ↳ split (2026-12-11) | **4a** authoring & structure: course CRUD + settings, modules, sections, lessons + R2 content, attachments, edit log + its purge cron, backup/restore. **4b** discovery & access: catalog listing, categories, series, favorites, `CourseInvite`, share links. |
| 5 | Communication | Discussions, notifications, preferences. |
| 6 | Certificates | Issue, verify, revoke. |
| 7 | Identity & auth | Sign-up/in, sessions, devices, role switch. |
|   | ↳ split (2026-12-12) | **7a** authentication & sessions: Better Auth flows (`/api/auth/*`, not in the matrix — cite `src/lib/auth-server.ts`), email verification, password change/reset, sessions + device limits, device link (QR), login events, routing after sign-in, unverified-accounts cron. **7b** account & user administration: profile, avatar, theme, role switch, admin user edit/delete/ban/role/password/sessions/login warning, demo accounts. `PATCH /api/admin/users/{id}/tier` belongs to domain 8. |
| 8 | Commercial | Plans, orders, billing, discounts, seats/usage. |
|   | ↳ split (2026-12-12) | **8a** catalog & subscription state: plans + prices, features + plan values (`FEATURE_REGISTRY` vs DB), admin tier grant `PATCH /api/admin/users/{id}/tier`, effective tier / expiry / grace / reminders (`GET /api/cron/subscriptions`), `SubscriptionEvent`, owner usage `GET /api/teach/usage`, pricing/subscription pages. **8b** buying: checkout, discount validation + admin discounts, orders (learner status + admin list/status), payment providers (VietQR webhook, MoMo/VNPay IPN), proration/downgrade. Seats stay in F-001. |
| 9 | Media | Uploads, video hosting, media assets. |
| 10 | Platform ops | Admin audit, cron, error issues. |

## Per-domain rules (lessons from the pilot)

1. **Coverage.** Every model of the domain appears in some spec's `## Data`. Every matrix handler that mainly reads or writes those models appears in some spec's `## Endpoints`; a handler left to another domain is named in the digest with the reason.
2. **UI surfaces need the mount site.** Cite the component **and** check where it is rendered and with which props (pilot round 2: a student UI line was invented for a component mounted only with `isTeacher={true}`).
3. **Admin branches.** Check every tier gate on the admin path. Since D-487 `requireFeatureForTier`/`requireWithinForTier` bypass only when the caller passes `{ isAdmin: true }` (opt-in); a route that omits it still locks admin. Class seats never bypass.
4. **Co-teacher claims.** A route test that mocks `requirePermission` does not prove team access; add `code: src/lib/auth.ts#requirePermission`.
5. **Open questions** cite the `D-###` or file they contradict. The controller opens one GitHub issue per OQ and links it ("Tracked in #n.").
6. **Glossary.** Add the domain's terms to `GLOSSARY.md` with `Source:` evidence.
7. **Checker.** Change `scripts/docs/spec-check.ts` only when a real gap blocks the domain; test first, RED seen.

## Controller steps per domain

1. Brief agy (fresh conversation, this file + the pilot as models).
2. Audit: re-run the gates; run the title-ambiguity probe; open the code behind a sample of `Role:`/`Then` claims, all admin branches and all UI-surface lines.
3. Independent reviewer, four lenses, at most 3 rounds.
4. Open OQ issues, push, open the PR. The owner merges.
5. Decision Log: no entry per domain unless the domain produces a decision. One entry (milestone) when the last domain merges.

## Gates (every domain)

`npm run docs:specs:check` · `npx vitest run scripts/docs` · `npx tsc --noEmit` · `npm run lint`. Nothing changes under `src/`, `prisma/` or `docs/api/`.
