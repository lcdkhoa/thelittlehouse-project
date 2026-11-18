# Hardening wave 3 — design

> Status: design approved in conversation 2026-11-18 (owner: "theo cách A", then "ok" on the
> per-item design). Source: the deferred list in Decision Log D-457 / D-459.
> Plan: `docs/superpowers/plans/2026-11-18-hardening-wave-3.md`.
> Skills that govern this work: `rbac` (routes, guards, user-typed text), `auth` (Better Auth hook),
> `database` (migration, Prisma queries), `component-reuse` (UI touched by H4).
> Branch: `fix/hardening-wave-3` from `master` (`bf125f0a` or later).

## 1. Intent

Close the security gaps that the wave 2 review deferred, with no visible change for legitimate users.
Each gap lets a user-typed or stored value do something the product never intended: send a learner to
another site, inject CSS into public catalog cards, store a non-web URL, or show a dead link. The wave
also replaces the in-memory limiter algorithm and makes the database refuse unknown status values.

**Success:** every item below has a test that fails when the fix is reverted, the full suite has no new
red, production behaviour for current data is unchanged (measured: all stored URLs are `https`, all
status values are inside the documented sets — §6).

## 2. Scope (option A, chosen by the owner)

| #   | Gap                                                                                                        | Fix                                                                      |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| H1  | `ctaUrl` `internalPath` accepts `//evil.example` ⇒ `router.push` goes off-site                             | Reject protocol-relative paths in the schema + guard both `router.push`  |
| H2  | `coverImage` / `bgImage` / editor preview interpolated unquoted into CSS `url(${…})`                       | One `cssUrl()` helper (http(s) only, quoted, escaped) at every site      |
| H3  | Backup restore keeps `videoUrl`/`audioUrl` as plain strings; Better Auth `update-user` accepts any `image` | `httpUrl()` in the backup schema; Better Auth user hooks reject non-http |
| H4  | When `safeHref` returns `#`, links keep `target="_blank"` (opens a duplicate tab)                          | Render no link at all for an unsafe URL                                  |
| H5  | Fallback limiter keeps up to `limit` timestamps per key and scans 50k keys when full                       | Two-bucket sliding-window counter, amortised expiry sweep                |
| H6  | Six string status columns accept any value                                                                 | `CHECK` constraints + shared TypeScript unions (not Postgres enums)      |

## 3. Non-goals and anti-goals

- **Not in this wave:** enforcing `script-src` (needs the owner to turn off Cloudflare Email
  Obfuscation and some weeks of production reports — D-459; wave 4); migrating raw MUI imports
  (separate epic, each batch needs a browser check); `User.role` (Better Auth writes it).
- **Anti-goals:** any visible change for a valid value; any change to the Upstash path of the rate
  limiter; any deploy-order coupling between migration and code (that is why H6 is not an enum).

## 4. Approaches considered

- **Scope:** A (small security wave; MUI and CSP enforcement split out) vs B (everything in one
  branch). Owner chose **A**: smaller, deployable soon, no UI risk.
- **H6:** (1) Prisma/Postgres enums — typed client, but old code writes text params into an enum
  column and fails (and new code fails against a text column), so every write to `orders` (payment
  IPN included) errors between migration and container swap; (2) **`CHECK` constraint + TypeScript
  unions** — column stays `text`, old and new code both work, the DB still refuses unknown values.
  Chosen: **(2)** (controller's proposal, owner agreed). Prisma does not model `CHECK` constraints and
  leaves them in place.
- **H4:** keep `href="#"` but drop `target` vs **render no link**. Chosen: **no link** — a link that
  goes nowhere is still a dead affordance.

## 5. Design per item

### Shared — `src/utils/http-url.ts` (new)

Move `isHttpUrl(v: string): boolean` out of `src/lib/validation.ts` (today a private const at line 35)
into `src/utils/http-url.ts` and export it; `validation.ts` imports it. No `server-only`, no Node
imports — it is used on the client by H2. Behaviour unchanged: `new URL(v).protocol` ∈
{`http:`, `https:`}, try/catch ⇒ false.

### H1 — internal paths

- `src/lib/validation.ts` `internalPath` (around line 1436): keep the regex and add a refine that
  rejects values starting with `//` or `/\` (same message key/text as today). Used by
  `notificationBroadcastSchema` and `courseAnnouncementSchema` (line ~1442, ~1463).
- New `src/utils/safe-internal-path.ts`: `safeInternalPath(v: unknown): string | null` — returns the
  trimmed value when it starts with exactly one `/` and the second char is not `/` or `\` (after the
  same control-char stripping `safeHref` does), else `null`.
- `src/components/Header/components/HeaderNotificationBell.tsx:149` and
  `src/components/Notifications/NotificationInbox.tsx:89`: `const to = safeInternalPath(item.ctaUrl);
if (to) router.push(to);` — stored rows written before this wave are covered too.
- `src/app/admin/notifications/BroadcastForm.tsx:63` client check: also reject `//` and `/\`.
- Roles: the schema is shared by admin broadcast and teacher announcements (owner and co-teacher
  ACCEPTED); students only consume. One schema test + one test per consumer component.

### H2 — `cssUrl()`

- New `src/utils/css-url.ts`: `cssUrl(v: unknown): string | null` — `null` unless `isHttpUrl(v)`;
  otherwise `url("…")` where the value is escaped for a CSS double-quoted string: `\` ⇒ `\\`,
  `"` ⇒ `\"`, and every newline / carriage return / form feed ⇒ removed (they are invalid in a URL
  anyway). Never returns an unquoted `url(`.
- Replace every interpolation: `CourseCard.tsx:165`, `overview/CourseOverview.tsx:297`,
  `overview/SeriesCoursesTab.tsx:49`, `instructor/components/InstructorProfileClient.tsx:118`,
  `my-learning/components/ResumeHero.tsx:107`, `my-learning/notes/MyNotesList.tsx:177`,
  `teach/components/TeachCourseCard.tsx:98`, `src/lib/course-settings.ts:66` (`bgImage`),
  `teach/components/CourseEditor.tsx:2533` (cover position preview; its `url` prop is the stored
  `meta.coverImage` passed at line ~893, never a `blob:` URL — checked). When `cssUrl` returns `null`,
  omit `backgroundImage` (each site already has a no-image fallback — keep it).
- The implementer re-greps `url(\${` and `url(` + template in `src/**/*.tsx?` and lists every hit in
  the ledger; any hit not listed above is reported, not silently changed.
- `courseCreateShape.coverImage` (`validation.ts:152`): `z.string().trim().min(1)` ⇒ `httpUrl()`
  keeping `.nullable().optional()`. Measured 2026-11-18: 12/12 stored values are `https`.
- None of these files is in `scripts/check-layout-guard.ts`; the change does not touch layout
  properties. If the implementer finds otherwise, stop.

### H3 — backup restore and Better Auth image

- `src/lib/course-backup-schema.ts` (~lines 116–117): `videoUrl: httpUrl().nullable()`,
  `audioUrl: httpUrl().nullable().optional()`. Measured: 20 stored `videoUrl` all `https`, `audioUrl`
  all null. Backup round-trip tests must stay green.
- `src/lib/auth-server.ts` `databaseHooks.user`: add `update.before` and extend the existing
  `create.before` so that when the incoming data has an `image` key whose value is a non-empty string
  that fails `isHttpUrl`, the hook throws Better Auth's `APIError("BAD_REQUEST", { message:
"errors.field.profileImageInvalid" })` (same key as `updateProfileSchema.image`). `null` and absent
  pass. Contract (checked in `node_modules/better-auth/dist/db/with-hooks.mjs:44-61`):
  `update.before(data, ctx)` runs for every user update, returning `false` aborts, returning
  `{ data }` merges, a throw propagates to the caller. Internal updates without an `image` key
  (e.g. `emailVerified`) must pass untouched — test that. Measured: 76/76 stored
  `users.image` are `https` (Google avatars and R2).
- Load the `auth` skill. Do not change any other hook behaviour.

### H4 — no link for an unsafe URL

- `ExternalEmbed.tsx` fallback card: when `safeHref(url) === "#"`, show the URL as plain text (no
  anchor), keep the card.
- `renderDoc.tsx:100` link mark: when unsafe, render the children inside a `<span>` (no anchor).
- Live-session join buttons (`UpcomingList.tsx:186`, `ScheduleList.tsx:324`,
  `LiveSessionsPanel.tsx:351`, `TeacherToday.tsx:413`): when unsafe, render the button **disabled**
  with no `href`/`target` (same label and icon).
- Update the wave 2 tests that assert `href="#"` to assert "no anchor / disabled" instead.

### H5 — two-bucket limiter

- `src/lib/memory-rate-limit.ts` `hit(key, limit, windowSec)`: per key store `{ windowStart, curr,
prev }`. Window index = `floor(now / windowMs)`. On a new window, shift (`prev = curr` if exactly
  one window passed, else 0; `curr = 0`). Estimated count = `prev × (1 − elapsedInWindow / windowMs) +
curr`. If estimate `>= limit` return `false` (not counted); else `curr++`, return `true`. Same as
  Upstash `slidingWindow`. `expiresAt = (windowIndex + 2) × windowMs`.
- Expiry: no full scan. Each call sweeps at most 64 entries from the front of the Map (insertion
  order) and deletes the expired ones; when a new key arrives and the Map is at `maxKeys`, evict the
  oldest entry. Same for the claim Map (claims keep their own Map and bound — wave 2 R1-7).
- Public API (`hit`, `claim`, `size`, `createMemoryLimiter` options) unchanged. Tests: boundary
  behaviour across two windows, estimate weighting, constant memory per key (no arrays), sweep never
  deletes a live key, claim map untouched by hit floods.

### H6 — `CHECK` constraints + unions

- New `src/lib/status-values.ts` (no `server-only`): `as const` arrays and union types —
  `ORDER_STATUSES = ["PENDING","PAID","FAILED","CANCELED"]`, `DISCOUNT_KINDS = ["CODE","AUTO"]`,
  `DISCOUNT_TYPES = ["PERCENT","FIXED"]`,
  `SUBSCRIPTION_EVENT_TYPES = ["GRANT","RENEW","UPGRADE","DOWNGRADE","EXPIRE","ADMIN"]`,
  `CERT_REVOCATION_STATUSES = ["pending","approved","rejected"]`,
  `DEVICE_LOGIN_STATUSES = ["PENDING","APPROVED","CONSUMED","EXPIRED"]`.
  The implementer first greps every literal written to each column (route handlers, lib, scripts,
  seeds) and reports any value outside these sets **before** writing the migration — stop and report,
  do not extend a set silently.
- Use the unions where the code builds a value for these columns (zod enums in `validation.ts` where
  a schema exists; typed constants in writers). No behaviour change.
- Hand-authored migration `prisma/migrations/<timestamp>_status_check_constraints/migration.sql`
  (format like `20261116120000_fk_indexes`): one `ALTER TABLE "littlehouse"."<table>" ADD CONSTRAINT
"<table>_<col>_check" CHECK ("<col>" IN (…))` per column (tables: `orders`, `discounts` ×2,
  `subscription_events`, `cert_revocation_requests`, `device_login_requests`). Plain `ADD CONSTRAINT`
  (validating): the tables hold under 50 rows each (§6), and `NOT VALID` + `VALIDATE` in one
  migration transaction would hold the same lock anyway.
- A comment in `prisma/schema.prisma` above each column: the allowed set lives in
  `src/lib/status-values.ts` and is enforced by the `CHECK` constraint (name).
- A test reads the migration SQL and asserts each constraint lists exactly the values in
  `status-values.ts` (so the two cannot drift).
- **The owner applies the migration** (`npm run db:migrate:deploy`) — controller and implementer never
  run it. Order does not matter: the constraint only refuses values the code never writes.

## 6. Measurements behind the design (read-only SQL, 2026-11-18, owner-approved)

- `lessons.videoUrl`: 20 https, 220 null. `lessons.audioUrl`: 240 null.
- `courses.coverImage`: 12 https, 10 null; 0 values containing `)`, `;` or `"`.
  `courses.bgImage`: 3 https, 19 null. `users.image`: 76 https, 135 null.
- Status values: `orders.status` CANCELED 29, PAID 17; `discounts.kind` AUTO 1, CODE 2;
  `discounts.type` FIXED 1, PERCENT 2; `subscription_events.type` ADMIN 12, DOWNGRADE 1, EXPIRE 13,
  GRANT 10, RENEW 4, UPGRADE 3; `cert_revocation_requests` 0 rows; `device_login_requests.status`
  PENDING 1.

## 7. Acceptance

- Every new test is red before its fix or fails under a controller mutation.
- Roles (D-213): H1 consumers — student inbox and bell; schema — admin broadcast, teacher-owner and
  co-teacher ACCEPTED announcements. H2 — catalog card seen by guest, student, teacher, admin (one
  component test each site is enough; the helper is role-free). H3 — owner restore, any user profile
  update. H4 — learner, guest `?share=`/`?trial=1`, teacher preview use the same components.
- Gates: `npm run lint`, `npm run typecheck`, `npm run test:i18n`, `npm run test:input-labels`,
  `npm test` (no new red vs `no-hardcoded-brand`), `npm run build`, `npm run test:new-files`,
  `npm run test:style-literals`, `npm run test:fk-indexes`, `npm run test:mui-wrapped`.
- Controller browser check on a production build: a catalog card, a course overview and a player with
  a course background still show their images; a notification with a valid `ctaUrl` still navigates.
- Review: one Opus/high subagent, 4 lenses, max 3 rounds (`docs/agent-handbook/CONTROLLER.md` §5).

## 8. Risks

| Risk                                                           | Handling                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A Better Auth hook throw breaks sign-up/OAuth                  | Only a non-empty non-http `image` throws; OAuth avatars are https (76/76) |
| `cssUrl` escaping changes how an existing image URL loads      | Values are plain https with no quotes/backslashes (measured)              |
| Two-bucket estimate lets a burst slightly past `limit` at edge | Same trade-off as Upstash in production; documented in the module         |
| A writer uses a status value outside the set                   | Implementer greps first and stops; `CHECK` would otherwise 500 that write |
| Migration not applied                                          | Code works with or without it; DB just stays permissive until applied     |

## 9. Left to the builder

File-level ordering inside each task, test names, and the exact sweep batch size if 64 measures badly
(record the number). Everything else above is decided.
