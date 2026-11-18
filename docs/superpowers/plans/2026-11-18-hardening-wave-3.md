# Hardening wave 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> In this repo the controller delegates each task to the implementer (OrcaRouter free, else agy —
> `docs/agent-handbook/CONTROLLER.md`); the implementer never commits, the controller commits after
> audit + mutation.

**Goal:** Close the six security gaps deferred by wave 2 (H1–H6) with no visible change for valid data.

**Architecture:** Two small shared client-safe helpers (`isHttpUrl`, `cssUrl`, `safeInternalPath`)
applied at every sink; schema refines in `validation.ts` / `course-backup-schema.ts`; one Better Auth
user hook; a rewrite of the in-memory limiter's `hit`; `CHECK` constraints in one hand-authored
migration plus shared TypeScript unions.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, zod 4.6.7, Better Auth, Prisma 7 / PostgreSQL, vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-11-18-hardening-wave-3-design.md`

## Global Constraints

- Branch `fix/hardening-wave-3` from `master`; FIX_BASE = the commit holding this plan + the spec.
- No visible change for a valid value; Upstash path of `src/lib/rate-limit.ts` unchanged.
- Shared helpers live in `src/utils/`, import nothing from Node, no `server-only`.
- Error key for a bad profile image: `errors.field.profileImageInvalid` (already in vi + en).
- Never run `db:migrate:deploy`, seeds, `npm run format`, `next dev`; never read `.env*`. The owner applies the migration.
- `npx prettier --write` only on changed files (never `docs/changelogs.html`); LF + final newline.
- Every new test is red before its fix; new file in `src/lib`, `src/utils`, `scripts` ⇒ sibling test.
- jsdom: assert CSS through `getComputedStyle(el)`, never `el.style` (MUI `sx` writes a class).

## Review Focus

- A `ctaUrl` stored before this wave as `//evil.example` (or `/\evil`) must not navigate — Task 1 consumer tests.
- A `coverImage` like `https://x.test/a.png);position:fixed;inset:0` must stay inside a quoted `url("…")` and add no declaration — Task 2 site tests.
- A Better Auth internal user update with no `image` key (e.g. `emailVerified`) must pass the hook untouched — Task 3.
- Limiter calls exactly at a window boundary and after a gap longer than two windows must not over- or under-count — Task 5.
- A writer using a status value outside the set must be found before the migration exists — Task 6 Step 1 stops the task.

---

### Task 0: Branch and baseline (controller)

- [ ] `git checkout -b fix/hardening-wave-3 master`; commit spec + plan (`docs: wave 3 spec + plan`); record the hash as FIX_BASE in `.superpowers/sdd/2026-11-18-hardening-wave-3/progress.md`.
- [ ] Baseline: `npm test` ⇒ expected only red = `src/brands/no-hardcoded-brand.test.ts`.

### Task 1: `isHttpUrl` + H1 internal paths

**Files:**

- Create: `src/utils/http-url.ts`, `src/utils/http-url.test.ts`, `src/utils/safe-internal-path.ts`, `src/utils/safe-internal-path.test.ts`
- Modify: `src/lib/validation.ts:35-48` (import `isHttpUrl`), `src/lib/validation.ts:~1436` (`internalPath`), `src/components/Header/components/HeaderNotificationBell.tsx:149`, `src/components/Notifications/NotificationInbox.tsx:89`, `src/app/admin/notifications/BroadcastForm.tsx:63`
- Test: `src/lib/validation.test.ts` (or `validation.http-url.test.ts`), the three components' existing `.test.tsx`

**Interfaces:**

- Produces: `isHttpUrl(v: string): boolean` (`@/utils/http-url`); `safeInternalPath(v: unknown): string | null` (`@/utils/safe-internal-path`).

- [ ] **Step 1: Failing tests**
  - `http-url.test.ts`: `isHttpUrl("https://a.b")` true, `"http://a.b"` true, `"javascript:alert(1)"` false, `"data:text/html,x"` false, `"/relative"` false, `"not a url"` false, `"HTTPS://A.B"` true.
  - `safe-internal-path.test.ts`: `"/learn"` ⇒ `"/learn"`; `" /a?b=1 "` ⇒ `"/a?b=1"`; `"//evil.example"`, `"/\\evil"`, `"/\t/evil"`, `"https://evil"`, `""`, `null`, `42` ⇒ `null`.
  - schema: `notificationBroadcastSchema.safeParse({…valid, ctaUrl: "//evil.example"}).success === false`, same for `"/\\evil"`; `"/courses/x"` still true. Same three cases on `courseAnnouncementSchema`.
  - `HeaderNotificationBell.test.tsx` + `NotificationInbox.test.tsx`: clicking an item with `ctaUrl: "//evil.example"` ⇒ `router.push` not called; with `"/courses/x"` ⇒ called with `"/courses/x"`.
  - `BroadcastForm.test.tsx`: typing `//evil.example` and submitting shows the `admin.notifications.ctaError` field error and sends no request.
- [ ] **Step 2: Run** `npx vitest run src/utils src/lib/validation src/components/Header src/components/Notifications src/app/admin/notifications` ⇒ the new cases FAIL (module missing / push called / schema accepts).
- [ ] **Step 3: Implement** the two helpers (strip control chars + whitespace like `src/utils/safe-href.ts` before testing the prefix); `internalPath` gets `.refine(v => !v.startsWith("//") && !v.startsWith("/\\"), <same message as the regex>)`; consumers call `safeInternalPath(item.ctaUrl)` and push only a non-null result; BroadcastForm's check rejects the same two prefixes.
- [ ] **Step 4: Run** the same command ⇒ PASS. Controller mutation: drop the refine ⇒ schema tests red; push raw `item.ctaUrl` ⇒ consumer tests red.
- [ ] **Step 5: Commit** `fix(notifications): refuse protocol-relative ctaUrl in schema and on push (wave 3 H1)`.

### Task 2: H2 `cssUrl` at every CSS `url()` sink

**Files:**

- Create: `src/utils/css-url.ts`, `src/utils/css-url.test.ts`
- Modify: `src/app/courses/components/CourseCard.tsx:165`, `src/app/courses/components/overview/CourseOverview.tsx:297`, `src/app/courses/components/overview/SeriesCoursesTab.tsx:49`, `src/app/instructor/components/InstructorProfileClient.tsx:118`, `src/app/my-learning/components/ResumeHero.tsx:107`, `src/app/my-learning/notes/MyNotesList.tsx:177`, `src/app/teach/components/TeachCourseCard.tsx:98`, `src/lib/course-settings.ts:66`, `src/app/teach/components/CourseEditor.tsx:2533`, `src/lib/validation.ts:152` (`coverImage` ⇒ `httpUrl().nullable().optional()`)
- Test: each file's existing sibling test; `CourseEditor` covered through `course-settings`/helper tests only (its test file is a known flake — do not add to it).

**Interfaces:**

- Consumes: `isHttpUrl` (Task 1).
- Produces: `cssUrl(v: unknown): string | null` (`@/utils/css-url`).

- [ ] **Step 0: Grep** `url(\${` and `` `url( `` in `src/**/*.ts(x)` excluding tests; paste the list in the ledger. Any hit not in the Files list ⇒ report, do not change.
- [ ] **Step 1: Failing tests**
  - `css-url.test.ts`: `cssUrl("https://a.b/c.png")` ⇒ `'url("https://a.b/c.png")'`; `cssUrl('https://a.b/x"y\\z')` ⇒ `'url("https://a.b/x\\"y\\\\z")'`; `cssUrl("https://a.b/a.png);position:fixed")` ⇒ `'url("https://a.b/a.png);position:fixed")'`; newline/CR/FF inside ⇒ removed; `"javascript:x"`, `"/rel.png"`, `""`, `null`, `undefined` ⇒ `null`.
  - `course-settings.test.ts`: `courseBackgroundSx({bgType:"image", bgImage:"https://a.b/i.png"}).backgroundImage === 'url("https://a.b/i.png")'`; with `bgImage:"javascript:x"` ⇒ no `backgroundImage` key.
  - Each of the 7 component tests: render with `coverImage: "https://x.test/a.png);position:fixed;inset:0"` ⇒ the cover element's `getComputedStyle(el).position` is not `"fixed"` and its `backgroundImage` contains `url("https://x.test/a.png);position:fixed;inset:0")`; with `coverImage: "javascript:alert(1)"` ⇒ the existing no-image fallback renders.
  - validation: `courseUpdateSchema.safeParse({ coverImage: "javascript:x" }).success === false`; `"https://a.b/c.png"` true; `null` true.
- [ ] **Step 2: Run** `npx vitest run src/utils/css-url.test.ts src/lib/course-settings.test.ts src/lib/validation <the 7 test files>` ⇒ new cases FAIL.
- [ ] **Step 3: Implement** `cssUrl` per spec §5 H2; at each site build the style as `backgroundImage: cssUrl(x) ?? undefined` (or spread only when non-null) and keep the existing fallback branch keyed on the same null check.
- [ ] **Step 4: Run** ⇒ PASS; `npm run test:style-literals` and `npm run test:layout-guard` exit 0. Controller mutation: `cssUrl` returns `` `url(${v})` `` ⇒ red.
- [ ] **Step 5: Commit** `fix(ui): quote and validate every CSS url() from stored data (wave 3 H2)`.

### Task 3: H3 backup URLs + Better Auth image hook

**Files:**

- Modify: `src/lib/course-backup-schema.ts:~116-117`, `src/lib/auth-server.ts` (`databaseHooks.user.create.before` ~line 292, new `update.before`)
- Test: `src/lib/course-backup-schema.test.ts`, `src/lib/auth-server.test.ts`

**Interfaces:**

- Consumes: `httpUrl` (`@/lib/validation`), `isHttpUrl` (Task 1).
- Produces: exported `assertHttpImage(data: Record<string, unknown>): void` in `src/lib/auth-server.ts` (throws `APIError("BAD_REQUEST", { message: "errors.field.profileImageInvalid" })` from `better-auth/api`), used by both hooks — exported so the test calls it directly as well as through the hook config.

- [ ] **Step 1: Failing tests**
  - backup: a lesson with `videoUrl: "javascript:alert(1)"` fails parse; `"https://www.youtube.com/watch?v=x"` and `null` pass; `audioUrl: "data:audio/mp3;base64,AA"` fails; the existing round-trip fixture still passes.
  - auth: `assertHttpImage({ image: "javascript:x" })` throws with message `errors.field.profileImageInvalid`; `{ image: "https://lh3.googleusercontent.com/a" }`, `{ image: null }`, `{ image: "" }`, `{ emailVerified: true }` do not throw; the configured `databaseHooks.user.update.before` called with `{ image: "javascript:x" }` rejects, with `{ emailVerified: true }` resolves without changing data; `create.before` with a bad image rejects and with a Google https image keeps its current behaviour (brand assignment test still green).
- [ ] **Step 2: Run** `npx vitest run src/lib/course-backup-schema.test.ts src/lib/auth-server.test.ts` ⇒ new cases FAIL.
- [ ] **Step 3: Implement** — load the `auth` skill first; call `assertHttpImage(user)` at the top of `create.before`, add `update: { before: async (data) => { assertHttpImage(data); } }` (return nothing ⇒ data unchanged, per `with-hooks.mjs:44-61`).
- [ ] **Step 4: Run** ⇒ PASS; also `npx vitest run src/app/api/account src/lib/course-backup` green. Controller mutation: remove the `update.before` call ⇒ red.
- [ ] **Step 5: Commit** `fix(auth,backup): http(s)-only image and lesson media URLs (wave 3 H3)`.

### Task 4: H4 render no link for an unsafe URL

**Files:**

- Modify: `src/components/content/ExternalEmbed.tsx:~35`, `src/components/BlockEditor/render/renderDoc.tsx:100`, `src/app/my-learning/components/today/UpcomingList.tsx:186`, `src/app/my-learning/schedule/components/ScheduleList.tsx:324`, `src/app/teach/components/classroom/LiveSessionsPanel.tsx:351`, `src/app/teach/components/today/TeacherToday.tsx:413`
- Test: each file's existing test (update the wave 2 `href="#"` assertions)

**Interfaces:**

- Consumes: `safeHref` (`@/utils/safe-href`, unchanged).

- [ ] **Step 1: Failing tests** (replace the wave 2 `href="#"` cases): ExternalEmbed with `url: "javascript:alert(1)"` ⇒ no `<a>` in the fallback card and the URL text is visible; renderDoc link mark `href: "javascript:x"` ⇒ the text renders, `container.querySelector("a")` is null; each live-session list with `javascript:` URL ⇒ the join button is disabled and has no `href`/`target`; with an `https://meet.example/x` URL ⇒ unchanged (enabled, `href`, `target="_blank"`, `rel` contains `noopener`).
- [ ] **Step 2: Run** `npx vitest run src/components/content src/components/BlockEditor/render src/app/my-learning/components/today src/app/my-learning/schedule src/app/teach/components/classroom/LiveSessionsPanel src/app/teach/components/today` ⇒ new cases FAIL.
- [ ] **Step 3: Implement** per spec §5 H4 (`const href = safeHref(x); const safe = href !== "#";` then branch). Use the existing button component in each file; no new component.
- [ ] **Step 4: Run** ⇒ PASS; `npm run test:input-labels` and `npm run test:mui-wrapped` exit 0.
- [ ] **Step 5: Commit** `fix(ui): no link at all for an unsafe URL (wave 3 H4)`.

### Task 5: H5 two-bucket limiter

**Files:**

- Modify: `src/lib/memory-rate-limit.ts`
- Test: `src/lib/memory-rate-limit.test.ts` (keep the claim tests; rewrite the hit tests)

**Interfaces:**

- Produces (unchanged): `createMemoryLimiter({ maxKeys?, now? }) => { hit(key, limit, windowSec): boolean; claim(key, ttlSec): boolean; size(): number }`; new option `sweepBatch?: number` (default 64).

- [ ] **Step 1: Failing tests** (injected clock, `windowSec: 10`, `limit: 10`):
  - 10 hits at t=0 ⇒ all true, 11th false; at t=10 000 (new window, elapsed 0) estimate = 10 ⇒ false; at t=15 000 estimate = 10×0.5 + 0 = 5 ⇒ next 5 hits true, 6th false; at t=30 000 (gap ≥ 2 windows) ⇒ prev = 0, 10 hits true.
  - A rejected hit does not change the count (11th, 12th rejected; after window shift the estimate uses 10, not 12).
  - Memory: the stored entry for a key has numeric fields only (inspect via a test-only `__entryForTests(key)` export or by `size()` + behaviour; no arrays).
  - Sweep: with `maxKeys: 5, sweepBatch: 2`, insert 5 keys, advance past expiry, insert 1 new key ⇒ `size() <= 5` and a key hit again after the advance starts fresh; a live key is never removed by the sweep.
  - Claims: unchanged tests stay green; 1 000 distinct hit keys with `maxKeys: 3` never evict a live claim.
- [ ] **Step 2: Run** `npx vitest run src/lib/memory-rate-limit.test.ts` ⇒ new cases FAIL.
- [ ] **Step 3: Implement** per spec §5 H5 (entry `{ win: number; curr: number; prev: number; expiresAt: number }`; estimate `prev * (1 - (t - win*W)/W) + curr`; sweep up to `sweepBatch` front entries per call; evict oldest when full).
- [ ] **Step 4: Run** ⇒ PASS; `npx vitest run src/lib/rate-limit.test.ts src/app/api/csp-report` green. Controller mutation: drop the `prev` weighting ⇒ red.
- [ ] **Step 5: Commit** `refactor(rate-limit): two-bucket sliding window, amortised sweep (wave 3 H5)`.

### Task 6: H6 status `CHECK` constraints + unions

**Files:**

- Create: `src/lib/status-values.ts`, `src/lib/status-values.test.ts`, `prisma/migrations/20261118120000_status_check_constraints/migration.sql`
- Modify: `prisma/schema.prisma` (comment above the 6 columns), writers that build these values (found in Step 1), zod schemas in `src/lib/validation.ts` that validate them

**Interfaces:**

- Produces: `ORDER_STATUSES`, `DISCOUNT_KINDS`, `DISCOUNT_TYPES`, `SUBSCRIPTION_EVENT_TYPES`, `CERT_REVOCATION_STATUSES`, `DEVICE_LOGIN_STATUSES` (`as const`, values exactly as spec §5 H6) and types `OrderStatus`, `DiscountKind`, `DiscountType`, `SubscriptionEventType`, `CertRevocationStatus`, `DeviceLoginStatus`.

- [ ] **Step 1: Grep and stop-check** every literal written to `Order.status`, `Discount.kind/type`, `SubscriptionEvent.type`, `CertRevocationRequest.status`, `DeviceLoginRequest.status` in `src/`, `scripts/`, `prisma/seed*` (non-test). Paste file:line list in the ledger. Any value outside the spec sets ⇒ STOP and report to the controller.
- [ ] **Step 2: Failing test** `status-values.test.ts`: reads `migration.sql`, extracts each `CHECK ("<col>" IN (…))` and asserts it equals the matching array (same order not required, same set required); asserts the migration names exactly the 6 constraints `orders_status_check`, `discounts_kind_check`, `discounts_type_check`, `subscription_events_type_check`, `cert_revocation_requests_status_check`, `device_login_requests_status_check`.
- [ ] **Step 3: Run** `npx vitest run src/lib/status-values.test.ts` ⇒ FAIL (files missing).
- [ ] **Step 4: Implement** the module, the migration (`ALTER TABLE "littlehouse"."<table>" ADD CONSTRAINT … CHECK (…);`, no `NOT VALID`; header comment like `20261116120000_fk_indexes`), the schema comments, and type the writers/zod schemas with the unions (`z.enum(ORDER_STATUSES)` where a schema exists).
- [ ] **Step 5: Run** the test ⇒ PASS; `npm run typecheck` 0; `npx vitest run src/app/api/payments src/app/api/admin/orders src/app/api/admin/discounts src/app/api/device-link src/lib/subscription` green; `npm run test:fk-indexes` 0. Controller mutation: drop `"FAILED"` from the migration ⇒ red.
- [ ] **Step 6: Commit** `feat(db): CHECK constraints for six status columns (wave 3 H6)`.

### Task 7: Gates, browser check, review (controller)

- [ ] Gates from spec §7; `npm test` only red = `no-hardcoded-brand`.
- [ ] `npm run build` then `npx next start -p 3001` (port 3000 is taken on the main machine): catalog card, course overview, a player with course background still show images; a notification with a valid `ctaUrl` navigates; `/api/csp-report` gets no new report.
- [ ] Review: one Opus/high subagent, 4 lenses, `git diff FIX_BASE..HEAD` + spec + plan, max 3 rounds; fixes back to the implementer.
- [ ] Decision Log entry (`D-460`), memory, `npm run memory:pack`. Owner: apply `20261118120000_status_check_constraints`, merge, tag.
