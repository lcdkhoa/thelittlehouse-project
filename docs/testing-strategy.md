# Testing Strategy

> **Rà 2026-11-16 (D-455):** ngưỡng hiện hành khác phần "Target" bên dưới. Sàn toàn cục là **90% × 4 chỉ số** (`vitest.config.ts`, khối `thresholds`), chỉ được tăng; code mới cần **~70%** để merge (D-234). Các mục "Progress snapshot" và "Phased roadmap to 70%" là lịch sử. Luật viết test hiện hành: mục **Testing** trong file hướng dẫn gốc của repo.

> Status: **Phase 0–2 complete** (BE 80%); **Phase 3 (FE) — logic/primitive scope done** (hooks 100%, contexts 73%, reusable primitives covered; view-heavy components deferred per the option-#2 decision) — 156 test files / 1038 tests — 2026-07-07.
> Target: **80% coverage on both backend and frontend** (D-202), reached by ratchet — the
> `vitest.config.ts` floor tracks what is already achieved and steps up the ladder
> **70 → 72 → 75 → 78 → 80**, read off **branches** (the binding metric). Current floor and
> banked numbers live in `coverage-baseline.json`; `npm run test:coverage:ratchet` fails on a
> regression. The 70% milestone was cleared 2026-07-17.
> Coverage-config `index.tsx` exclude bug **fixed** (see §7 note) — `components` denominator now honest (2,120 lines, 9%).
> Owning docs: this file is the always-current plan; see also `docs/auth.md`,
> `docs/learning-platform-redesign.md` (North Star), `docs/changelogs.html` (Decision Log), and the
> `learning-platform` skill.

This document defines how we test the course platform: the frameworks, what
lives at each layer of the pyramid, how coverage is measured, and the phased
roadmap to reach 80% on backend (BE) and frontend (FE).

---

## 1. Why this exists

The codebase had **no test runner** — only ~9 hand-rolled `tsx` assertion
scripts (`scripts/test-*.ts`, `scripts/check-*.ts`) covering a few pure modules
(entitlements, subscription math, VNPay/MoMo signing, cert codes, feature
sync). Those are valuable smoke checks but:

- they aren't a framework (no watch mode, no coverage, no DOM, no fixtures),
- they aren't wired into CI (there is no CI at all yet), and
- they cover a tiny fraction of the ~443 TS/TSX files.

For a platform that handles **auth/RBAC, payments, entitlements, and graded
learning**, the absence of automated tests is the single biggest quality risk.
This strategy closes it.

### Baseline (measured 2026-07-06, `vitest run --coverage`)

| Metric     | Covered / Total | %     |
| ---------- | --------------- | ----- |
| Statements | 225 / 11,894    | 1.89% |
| Branches   | 51 / 9,040      | 0.56% |
| Functions  | 23 / 2,926      | 0.78% |
| Lines      | 217 / 10,626    | 2.04% |

Reaching 70% lines means covering **~7,400 of 10,626 lines**. That is a large
but very tractable effort because coverage is concentrated: a relatively small
set of `lib`/`utils` modules and reused components account for most of the
executable logic.

---

## 2. Tooling (decided)

| Layer                    | Tool                                             | Why                                                                                            |
| ------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Unit + API-handler tests | **Vitest** (`node` env)                          | ESM/TS-native (matches the repo's `tsx`/ESM style), fast, built-in coverage. No Babel/ts-jest. |
| Component tests          | **Vitest** (`jsdom`) + **React Testing Library** | RTL is the React standard; user-centric queries; works with MUI 9 + Emotion.                   |
| End-to-end               | **Playwright**                                   | First-class Next.js support, parallel, trace viewer, auto-wait; better than Cypress for SSR.   |
| Coverage                 | **@vitest/coverage-v8**                          | Native V8 coverage, no instrumentation overhead; 70% thresholds enforced in config.            |

Single command surface (see `package.json`):

```bash
npm run test          # vitest run — unit + component (the blocking gate)
npm run test:watch    # vitest watch
npm run test:unit     # only the node-env project (lib/utils/api)
npm run test:dom      # only the jsdom project (components/hooks/contexts)
npm run test:coverage # vitest run --coverage (v8, 70% thresholds)
npm run test:e2e      # playwright test
npm run test:e2e:ui   # playwright --ui
npm run typecheck     # tsc --noEmit (main tsconfig; tests excluded from build)
```

Config lives in `vitest.config.ts` (two projects: `unit` = node, `dom` =
jsdom), `playwright.config.ts`, and shared harness under `test/`.

### Key config decisions

- **`server-only` / `client-only` are aliased to an empty stub**
  (`test/stubs/empty-module.ts`) so server modules (`module-gating.ts`,
  `auth.ts`, `get-course.ts`, …) import cleanly under Vitest.
- **MUI ESM is inlined** (`server.deps.inline`) to fix
  react-transition-group's directory imports under jsdom.
- **`next/navigation` is globally mocked** in `test/setup.ts` so any client
  component using `useRouter`/`usePathname` renders without an App Router.
- **Test files are excluded from the Next build** (`tsconfig.json` excludes
  `**/*.test.*`, `e2e/`, `test/`); `tsconfig.test.json` type-checks them
  separately with `vitest/globals` + jest-dom types.

---

## 3. The test pyramid — what goes where

```
        ▲  E2E (Playwright)          ~5–10% of effort
       ╱ ╲   4 priority flows: auth · enroll+player · payment+entitlements · authoring
      ╱───╲
     ╱     ╲ Integration / API-handler (Vitest, mocked Prisma)   ~25%
    ╱───────╲   src/app/api/**/route.ts — envelope, status, RBAC branch, validation
   ╱         ╲
  ╱───────────╲ Unit (Vitest, node + jsdom)                       ~65%
 ╱─────────────╲   src/lib, src/utils (pure logic) · src/components, src/hooks (RTL)
```

### 3a. Unit — pure logic (`src/lib`, `src/utils`) — **highest ROI, do first**

These are the crown jewels: pure, deterministic, no I/O, and they encode the
rules that must not regress. Priority targets (most already have a `*-core`
split that makes them trivially testable):

- **Entitlements & plans:** `entitlements-core.ts` (has a script — migrate to
  Vitest), `entitlements.ts` accessors, `features.ts` registry, `with-feature.ts`.
- **Access & gating:** `module-gating.ts` ✅ (sample), `course-access.ts`,
  `module-password.ts`, `lesson-completion.ts`.
- **Billing math:** `subscription-core.ts`, `discount-core.ts`, `payments/*`
  signing (VNPay/MoMo have scripts — migrate).
- **Content & formatting:** `reading-time.ts` ✅ (sample),
  `resolve-locale.ts` ✅ (sample), `format.ts`, `lesson-content.ts`,
  `course-progress.ts`, `gradebook.ts`, `quiz-exam.ts`, `chart-question.ts`,
  `docx-quiz-parser.ts`, `cert-code.ts`.
- **Validation:** every zod schema in `validation.ts` (valid + invalid cases).

> **Migrate the existing `scripts/test-*.ts`** into Vitest `*.test.ts` so they
> count toward coverage and run in one command. Keep the `npm run test:*`
> aliases pointing at the scripts until migrated, then retire them.

### 3b. Component — RTL (`src/components`, `src/hooks`, `src/contexts`)

Use `renderWithProviders` (`test/render.tsx`) which wraps the MUI theme +
`LocaleProvider`. Prefer **accessible, user-centric queries** (`getByRole`,
`getByLabel`, `getByText`) over test IDs.

- Presentational/logic components: `OrderStatusChip` ✅ (sample), `PlanIcon`,
  `FeatureGate`, `ModernPremiumFeature`, `SaveStatus`, `OrderStatusChip`,
  `AuthGuard`, `ModernBreadcrumb`, `ModernEmptyState`, `UpgradeModal`.
- Hooks: `useFavorites`, `usePageTitle`, `useClockTick` (fake timers).
- Contexts: `EntitlementProvider` (`useFeature`/`useLimit`), `LocaleContext`.
- **Skip** pure-visual/styling components with no logic (they're excluded from
  coverage — see §4); test where there is branching behaviour.

### 3c. API-handler / integration — Vitest with mocked Prisma

Drive `route.ts` handlers directly with a fake `NextRequest` and assert the
JSON envelope + HTTP status. Mock the three side-effect seams:

- `@/lib/prisma` → `prismaMock` (`test/prisma-mock.ts` — auto-mocks any
  `prisma.model.method` and the `$transaction` callback/array forms).
- `@/lib/auth` → mock `getAuthContext`/`requirePermission` but **re-export a
  real `AuthError`** so `handleApiError`'s instanceof-mapping still works.
- `@/lib/entitlements` → mock `requireWithin`/gates as needed.

`src/app/api/courses/route.test.ts` ✅ is the reference: it covers the success
envelope, the 201 create path, the private-course quota gate, a zod-400, and an
`AuthError`→403 mapping. Every write route should cover, at minimum:

1. happy path (correct status + envelope + the Prisma call it makes),
2. **the RBAC denial branch** (unauthenticated → 401, forbidden → 403),
3. validation failure (400),
4. any domain/quota gate (FEATURE_LOCKED / 403 / 409).

This layer is where BE coverage is won: there are **97 route files**, and each
covered handler pulls in its `lib`/`validation`/`utils` imports too.

> **Trade-off (mocked DB):** we do **not** hit a real database in unit/API
> tests, so we don't catch bad queries, migration drift, or constraint
> violations. That gap is covered later by real-DB E2E (§5) — see the
> escalation options in §7.

---

## 4. Coverage — how the target is defined

- **Goal: 80%** on lines/functions/branches/statements (D-202).
- Provider: **v8**. The `vitest.config.ts` thresholds are **not** the goal — they are the
  **ratchet floor**, i.e. the rung we have already cleared (today: 70). Below it,
  `test:coverage` fails. Ladder: **70 → 72 → 75 → 78 → 80**, stepped only once **branches**
  genuinely clears the next rung — branches trails the other three, so it binds.
- **Never lower a threshold to make CI green.** Adding source without tests drops coverage;
  the fix is tests, not a smaller number.
- **Included:** `src/**/*.{ts,tsx}`.
- **Excluded** (not counted — no meaningful logic to unit-test):
  `*.d.ts`, `*.test.*`, `src/i18n/messages/**` (static tables),
  `src/styles/**` (theme/tokens), `src/app/**/layout.tsx`,
  `src/app/**/page.tsx` (page shells — exercised via E2E, not unit coverage),
  `src/**/index.ts` barrels.
- **BE vs FE split:** report BE as the `unit` project (`lib`+`utils`+`api`) and
  FE as the `dom` project (`components`+`hooks`+`contexts`). Run each project's
  coverage separately when you need the per-side number; the global gate is
  the combined figure.

### Ratchet policy (D-202)

The floor only ever reflects what we have **already achieved**, so CI stays green and a PR is
blocked only when it makes coverage **worse**. Flipping straight to 80% would red-line CI for
~1,250 uncovered branches and block every unrelated PR — hence the ladder.

```bash
npm run test:coverage:ratchet            # fail if any metric fell below coverage-baseline.json
npm run test:coverage:ratchet -- --update  # bank a real improvement into the baseline
```

Tolerance is 0.1% (absorbs v8 instrumentation jitter); an improvement is banked at ≥0.5%.
When branches clears a rung, raise `vitest.config.ts` thresholds to it in the same commit.

---

## 5. E2E — priority flows

Priority order (agreed with the owner):

1. **Auth** — login/signup/email-verify, RBAC role clamping.
2. **Enroll + Course player** — enroll, module gating (password/schedule),
   progress, completion.
3. **Payment + Entitlements** — VietQR checkout → admin confirm → tier upgrade;
   feature/quota gates flipping by plan.
4. **Authoring (`/teach`)** — create course/module/lesson, block editor, quiz,
   publish.

Specs live in `e2e/` (`auth.spec.ts`, `enroll-player.spec.ts`,
`payment-entitlements.spec.ts`, `authoring.spec.ts`). Today only **DB-free
smokes** run green (login page renders, sign-up link, protected-route redirect);
every flow needing seeded data is `test.fixme` with a description of the intended
assertion, so the suite is a living checklist.

### Enabling real E2E (test DB)

Real E2E is blocked on a **test database**. When ready:

1. Provision a Postgres with the `littlehouse` schema (Supabase branch, a
   throwaway Supabase project, or a Docker Postgres in CI).
2. Set `DATABASE_URL`/`DIRECT_URL` (test) — CI reads `secrets.TEST_DATABASE_URL`
   / `TEST_DIRECT_URL` (see `.github/workflows/test.yml`, `e2e` job).
3. Add a **test seed** provisioning `admin`/`teacher`/`student` users
   (`e2e/helpers.ts → TEST_USERS`) + one published course.
4. Implement `loginAs(role)` in `e2e/helpers.ts` persisting a `storageState`,
   then remove `test.fixme` from the flows one at a time.

---

## 6. CI

`.github/workflows/test.yml` runs on push/PR to `master`:

- **`unit` job (blocking):** `npm ci` → `db:generate` → `lint` → `typecheck` →
  `test` → coverage (non-blocking during ramp-up, uploaded as an artifact).
- **`e2e` job:** installs Chromium, runs Playwright (non-blocking until a test
  DB is wired), uploads the HTML report.

Once green and at 70%, make coverage + e2e blocking. Consider adding a
lightweight pre-push hook later (not added now to avoid slowing local commits).

---

## 7. Phased roadmap to 70%

| Phase                    | Scope                                                                                                                                       | Exit criteria                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **0 — Foundation** ✅    | Vitest+RTL+Playwright wired, `test/` harness, CI, 1 sample per layer (5 files / 31 tests), this doc.                                        | `npm run test` green; coverage report + E2E list run.                 |
| **1 — BE core logic** 🟢 | Unit-test all pure `lib`/`utils`; migrate the `scripts/test-*.ts` into Vitest; every zod schema.                                            | `unit` project ≥ 70% lines.                                           |
| **2 — API handlers** 🟢  | Cover the 97 `route.ts` handlers (happy + RBAC-deny + validation + gate), starting with courses/modules/lessons/enroll/quiz/payments/admin. | BE (unit+api) ≥ 70%; enough component tests to pull `dom` toward 70%. |
| **3 — FE components** 🟡 | RTL for reused components, hooks, providers (esp. entitlement gates + player pieces).                                                       | `dom` project ≥ 70%; global ≥ 70% → flip coverage gate to blocking.   |
| **4 — Real E2E**         | Provision test DB + seed + `loginAs`; unskip the 4 priority flows.                                                                          | E2E job blocking; the 4 flows green in CI.                            |

**Rough sizing:** Phases 1–2 (BE) carry most of the coverage number because the
logic is concentrated in `lib`/`utils` + funnelled through route handlers;
budget the majority of effort there. Phase 3 (FE) is broader but shallower per
file. Do them in parallel once the harness patterns (already shipped) are
familiar.

### Progress snapshot (2026-07-06)

Phase 1 **pure-logic** goal is met: every deterministic, no-I/O module in
`src/lib`/`src/utils` now has a colocated Vitest suite (**42 files / 436 tests,
all green**). Per-folder lines coverage from `vitest run --project unit --coverage`:

| Folder             | Lines %  | Note                                                           |
| ------------------ | -------- | -------------------------------------------------------------- |
| `src/lib`          | **67.7** | all pure modules covered; remainder is I/O-bound (below)       |
| `src/lib/email`    | **100**  | template builders                                              |
| `src/lib/payments` | **66.7** | VNPay/MoMo signing + VietQR + config; `momo.ts` IPN paths left |
| `src/utils`        | **11.8** | remaining files are DB/R2 fetchers → Phase 2                   |

The `unit` project's own **≥70% lines** exit gate is **not yet met** — the gap is
entirely **I/O-bound** modules that need mocked Prisma/R2, not pure logic:
`auth*`, `notifications`, `discounts`, `admin-audit`, `cert-service`/`cert-config`,
`course-backup-{access,export,restore,upload}`, `course-settings`, `session-cache`,
`rate-limit`, `prisma`, `supabase-*`, `api-fetch`, and all `src/utils/get-course*` /
`cloudflare-bucket` / `cert-storage` / `submission-content`. These are covered by
**Phase 2** (API-handler tests with `prismaMock` pull in their imports) plus a few
direct mocked-DB unit tests. So Phase 1's pure work is done; closing to 70% lines
rolls into Phase 2.

> Migration of `scripts/test-*.ts` (VNPay/MoMo/entitlements/subscription/cert) is
> effectively complete — the equivalent logic is now covered by
> `payments/{vnpay,momo,signature}.test.ts`, `entitlements-core.test.ts`,
> `subscription-core.test.ts`, and `cert-*` tests. The old `scripts/*.ts` were
> already deleted (see git status); retire the `npm run test:*` aliases if any remain.

### Phase 2 snapshot — API handlers complete (2026-07-07)

**96 of 97 `route.ts` handlers** now have a colocated `route.test.ts` (only
`auth/[...all]` — a pure Better Auth re-export with no logic — is intentionally
skipped). Whole suite: **137 files / 963 tests, all green**; lint clean. Each
handler is covered for happy-path (status + envelope + key Prisma call), the
RBAC/gate deny branch, validation 400s, and domain gates (quota/feature/idempotency).

Individual route folders land **~85–100%** lines.

**BE has ALREADY cleared the 70% target — the bottleneck is FE, not BE.** Measured
per this doc's definition (BE = the `unit` project = `lib`+`utils`+`api`), BE lines
coverage is **80.4%** (3107/3865 executable lines): `src/app/api` **93.0%**,
`src/lib` **71.3%**, `src/utils` **12.7%** (a small 204-line denominator). The
often-quoted **global 29.7%** figure is _not_ BE — it is dragged down almost
entirely by **FE components** (`src/components`/`hooks`/`contexts`/non-excluded
`app/**`), which sit at ~0.7% (≈6,760 executable lines) and are the **`dom`/Phase-3
project's** responsibility. So the global `test:coverage` gate only moves
materially once Phase 3 (FE) lands; further BE work barely shifts the global number
(BE is ~3.9k of the ~10.6k total lines and already at 80%).

**Optional Phase 2b (hardening, not required for the 70% BE gate).** Several
individual BE modules are still 0% because the route tests mock them:
`course-backup-restore.ts`, `notifications.ts`, `auth.ts` (the RBAC resolver — high
value), `cert-service.ts`, and the `src/utils/get-course*.ts` fetchers +
`cloudflare-bucket.ts`. Direct unit tests (with `prismaMock` + stubbed R2/env) for
these improve real safety even though the BE aggregate already passes 70%.

### Phase 3 snapshot — FE started (2026-07-07)

First FE batch shipped (RTL, `dom` project): **all 3 hooks (100%)**, **6 of 7
contexts (72.7%)** — `useFavorites`, `useClockTick`, `usePageTitle`,
`LocaleContext`, `SnackbarContext`, `DeviceContext`, `CourseSettingsContext`,
`EntitlementContext` (incl. `useFeature`/`useLimit`/`useFeatureValue`),
`QuizTimerContext` — plus two component modules (`chart-math.ts` pure, `Analytic/
utils.ts`). Suite is now **148 files / 1012 tests**.

**dom-project coverage: hooks 100%, contexts 72.7%, components 7.2%** (120/1677) →
dom total ≈ **16.6%**. The remaining climb to `dom` ≥ 70% is almost entirely
**components** (~1,036 more of 1,677 executable lines), and the biggest files are
view-heavy: the Tiptap `BlockEditor` (+ `render/renderDoc`, `extensions/*`,
`Toolbar`, `richText/*`), the `quiz/ChartInteractive` SVG widgets, and the `Auth/*`
forms (Better-Auth-backed). Expect diminishing ROI here vs. the logic already
covered — these are big and mostly presentational.

**Reminder — the global 70% gate needs `app/**`too.** The`dom`project's include
is only`components|hooks|contexts`(~1,938 executable lines). The ~6,760
still-uncovered lines in`other`are **client components colocated under`src/app/**`** (teach/courses/account subtrees) which _no_ project's include reaches
today. Getting the global figure to 70% requires either widening the `dom` include
to `src/app/**/*.tsx` (then RTL-testing those too) or covering them via real E2E
(Phase 4). Reaching `dom` ≥ 70% (its own 1,938-line scope) does **not** by itself
lift the global gate to 70%.

**⚠️ Coverage-config bug found — `Component/index.tsx` files are excluded.** The
coverage `exclude` entry `"src/**/index.ts"` (intended for barrel re-exports) also
matches `index.tsx` in the v8/test-exclude matcher. This repo's convention puts
component **implementations** in `ComponentName/index.tsx`, so **all ~33 of them are
silently omitted from coverage** — including the `OrderStatusChip` Phase-0 sample
and every reusable primitive (`FeatureGate`, `PlanIcon`, `ModernEmptyState`, …).
Consequence: the RTL tests written for those primitives pass and add real safety but
register **zero measured coverage**, and the reported `components` figure (1,677
lines) covers only the _non-index_ component files. **Fix:** narrow the exclude so it
no longer matches `.tsx` (e.g. drop the barrel exclude — barrels are trivial
re-exports — or list genuine `*.ts` barrels explicitly). Verified: removing the rule
reclassifies 33 `components/*/index.tsx` files into the denominator and lets the
primitive tests count. This changes the gate's denominator, so it's a config
decision to make deliberately.

### Phase 3 batch 2 — reusable primitives (2026-07-07)

Added RTL tests for the reused primitives with real branching: `FeatureGate`
(allowed / locked / custom-fallback), `ModernPremiumFeature`, `PlanIcon` (tier
switch), `SaveStatus` (dirty / synced / saved-at), `ModernEmptyState`,
`ModernBreadcrumb` (link / onClick / current), `UpgradeModal`, and `AuthGuard` (the
async server-component route gate, invoked directly with `redirect` made to throw).
Suite: **156 files / 1038 tests, all green**, lint clean. These currently score 0 in
coverage due to the `index.tsx` exclude bug above — fixing that exclude is the
prerequisite for the `dom` number to reflect them.

**Harness gotchas found while stabilizing Phase 2 (all now encoded in the tests):**

1. **Never deep-compare an assertion against the `prismaMock` proxy.**
   `toHaveBeenCalledWith(id, prismaMock)` throws `TypeError: b[IteratorSymbol] is
not a function` — the catch-all Proxy returns a truthy value for
   `Symbol.iterator`, so Vitest's equality checker thinks it's iterable. Assert
   positionally: `expect(fn.mock.calls[0][1]).toBe(prismaMock)`.
2. **`vi.clearAllMocks()` clears call history but NOT implementations.** A test
   that sets `mock.mockImplementation(() => { throw … })` leaks the throw into
   later tests in the file. Use `mockImplementationOnce`.
3. **Mocking `@/lib/rate-limit` must re-export a real `RateLimitError`** (and
   likewise any module `handleApiError` imports an error class from — it maps
   `AuthError` from `@/lib/auth`, `FeatureError` from `@/lib/entitlements-core`,
   `RateLimitError` from `@/lib/rate-limit`). Omitting the class makes the
   instanceof-map crash on unrelated error paths.
4. **A route that never imports `@/lib/auth` can still pull it transitively** via
   `@/lib/api-helpers` → `./auth` → `auth-server` → `prisma` (throws
   `Missing DATABASE_URL` at import). Mock `@/lib/auth` (bare `AuthError` class is
   enough) in such tests (e.g. the cron routes).
5. **Relative depth to `test/prisma-mock` is easy to miscount** in deep dynamic
   routes — `src/app/api/account/certs/[courseId]` is six `../`. A wrong depth
   fails as `Cannot find module '/src/test/prisma-mock'`.
6. **`bankQuestionUpdateSchema` (`.partial()`) still applies field defaults**, so
   a bare `{prompt}` PATCH fails the answer-shape refine (400) — a valid edit must
   carry a well-formed question. (Real route behavior, captured as a test.)

---

## 8. How to write a test (quickstart)

- **Pure function** → copy `src/lib/reading-time.test.ts`. Cover every branch
  incl. boundaries; no mocks.
- **Server module importing `server-only`** → just import it; the alias handles
  it (see `src/lib/module-gating.test.ts`).
- **Component** → `renderWithProviders` from `test/render.tsx`; query by role/
  label/text (see `src/components/ModernOrderStatusChip/index.test.tsx`).
- **API route** → mock `@/lib/prisma` with `prismaMock`, mock auth/entitlement
  seams, drive the handler with a fake `NextRequest` (see
  `src/app/api/courses/route.test.ts`).
- **E2E** → add to the relevant `e2e/*.spec.ts`; use accessible locators; keep
  DB-dependent specs `test.fixme` until the test DB lands.

Colocate `*.test.ts(x)` next to the source file. E2E specs live in `e2e/`.
Run `npm run test:watch` while developing.
