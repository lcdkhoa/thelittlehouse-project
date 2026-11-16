# Hardening wave 1 — design

> Status: approved for implementation 2026-11-16 (owner: "lên plan, spec fix/update các finding…
> rồi giao cho orca/agy fix"). Source of the findings: Decision Log D-455 and `docs/auth.md` §9.
> Plan: `docs/superpowers/plans/2026-11-16-hardening-wave-1.md`.
> Skills that govern this work: `rbac`, `database`, `auth`, `component-reuse`.

## 1. Goal

Close the security gaps and the database-index gaps that the 2026-11-16 audit found, with no
change in behaviour for legitimate users. Every fix is small, local, and testable in vitest.

## 2. Scope

| #   | Finding (D-455)                                                      | Fix                                                                  |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------- |
| F1  | Stored XSS: GROUP `stimulus` rendered with `dangerouslySetInnerHTML` | Render as text through `MathText`, after a safe HTML→text conversion |
| F2  | Link mark `href` rendered without a scheme check                     | Scheme allowlist in `renderDoc`                                      |
| F3  | `lessonContentSchema.content` is `z.unknown()`                       | Require a ProseMirror doc root                                       |
| F4  | Three routes read the first `X-Forwarded-For` entry                  | Use `clientIp(req)`                                                  |
| F5  | VietQR webhook logs raw body, headers and signature diagnostics      | Remove the debug logs                                                |
| F6  | Cron secret compared with `!==` in six routes                        | One constant-time helper                                             |
| F7  | `requirePermission` passes ownership when no scope or a `null` owner | Fail closed for `update`/`delete`                                    |
| F8  | The app sets no HSTS / `nosniff` / `Referrer-Policy`                 | Add three headers next to the CSP                                    |
| F9  | Eight FKs with no leading index; no index on `Course.visibility`     | Additive migration (written, **not applied**)                        |
| F10 | FK-index rule exists only as prose                                   | A check script that fails on an unindexed FK                         |

## 3. Out of scope (wave 2 or later)

- CSP `script-src` with nonces — needs Next.js and Emotion nonce plumbing (`src/lib/csp.ts` header
  explains why it breaks the app today).
- Migrating the 80 raw `@mui/material` imports; colour literals; the three editor files over 2400
  lines.
- Converting `String` status columns to enums; splitting `User`; soft delete for learning records.
- Rate limiting without Upstash (already reported by `src/lib/env-requirements.ts`).
- Anything for the white-label platform direction (North Star §7.2) — not decided.

## 4. Design per finding

### F1 — GROUP stimulus becomes text

Facts: the teacher types the stimulus in a plain `ModernTextField` and previews it with
`MathPreview` — as text with `$…$` math (`QuizEditor.tsx` around line 2160–2190). The learner view
(`GroupField.tsx:71`) injects the same string as HTML. Zod only bounds the length
(`validation.ts:811`). So the learner sees something different from the preview, and any
`<img onerror>` the string contains runs in every learner's, guest's and admin's browser.

Design:

- New pure module `src/lib/stimulus-text.ts`, export `stimulusToText(input: string): string`:
  1. `<br>`, `<br/>`, `<br />` (any case) → `\n`.
  2. Closing `</p>`, `</div>`, `</li>`, `</h1>`…`</h6>`, `</tr>` → `\n`.
  3. Remove `<script>…</script>` and `<style>…</style>` **with their content**, and HTML comments.
     Then remove opening and closing tags **only when the tag name is a known HTML element**
     (amended after review of Task 1: a generic `<[a-z][^>]*>` pattern ate plain-text inequalities —
     `"Khi x<y và y>z thì"` became `"Khi xz thì"`, and `$x<y$` math broke the same way). The name list:
     `a abbr address article aside audio b bdi bdo big blockquote body br button canvas caption center
     cite code col colgroup dd del details dfn dialog div dl dt em embed fieldset figcaption figure font
     footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input ins kbd label legend li link
     main mark meta nav noscript object ol optgroup option output p param picture pre q s samp section
     select small source span strike strong sub summary sup svg table tbody td template textarea tfoot
     th thead time title tr track tt u ul var video wbr math`. Match the name case-insensitively and
     only when it is followed by whitespace, `/` or `>` (so `<bold>` and `<y và` are left alone).
     Anything left is shown as text, which is safe: the output is never parsed as HTML.
  4. Decode `&amp;` `&lt;` `&gt;` `&quot;` `&#39;` `&nbsp;` — decode `&amp;` **last**, so
     `&amp;lt;` becomes the text `&lt;`, not `<`.
  5. Collapse three or more consecutive `\n` to two; trim.
     The result is plain text. It is never injected as HTML.
- `GroupField.tsx` renders the stimulus box with `<MathText text={stimulusToText(stimulus)} />`
  and no `dangerouslySetInnerHTML`. The box keeps its current `sx`; `white-space` handling comes
  from `MathText` (it turns `\n` into `<br/>`).
- No server-side change: the stored string stays as authored; the fix is at the only render site.
- Why not sanitise HTML: the authoring surface is plain text, so keeping HTML would keep a capability
  no teacher can use from the editor. Legacy rows that contain HTML (JSON import, old data) degrade
  to readable text.

Open check for the owner (the controller could not run it): count GROUP questions whose stimulus
contains a tag. A non-zero count only means those passages lose bold/italic styling.

### F2 — safe link `href`

- New pure module `src/utils/safe-href.ts`, export `safeHref(value: unknown): string`.
  Returns the trimmed value when it is a string and either (a) starts with `/` but not `//`, or
  `#`, or (b) parses with `new URL(value)` to protocol `http:`, `https:` or `mailto:`. Otherwise
  returns `"#"`. Strip ASCII control characters and whitespace before the scheme test, so
  `" javascript:…"` and `"java\tscript:…"` fail.
- `renderDoc.tsx` link case: `href={safeHref(mark.attrs?.href)}`.

### F3 — lesson body root

- `lessonContentSchema` becomes
  `z.object({ content: z.object({ type: z.literal("doc"), content: z.array(z.unknown()).optional() }).passthrough() })`.
- Effect: a non-doc payload returns 400 (ZodError via `handleApiError`). The editor always sends a
  doc, so legitimate saves are unchanged. No size cap in this wave.

### F4 — caller IP

- `src/app/api/device-link/route.ts`: both reads (rate-limit key and stored `ipAddress`) use
  `clientIp(req)`. Store `null` when `clientIp` returns `"anonymous"`.
- `src/app/api/payments/checkout/route.ts`: the IP passed to the gateway uses `clientIp(req)`;
  when it returns `"anonymous"`, pass `"127.0.0.1"` (the current fallback — gateways require a
  value).
- `src/app/api/payments/vietqr/webhook/route.ts`: the rate-limit key uses `clientIp(req)`.

### F5 — webhook logs

- Delete every `console.log("[vietqr-webhook][debug] …")` in the webhook route, including the ones
  inside `verifySignature`. Keep the existing `logEvent("warn", "payment", …)` calls. Do not add a
  log that contains the body, a header value, or the signature.

### F6 — cron secret

- New module `src/lib/cron/cron-auth.ts`, export `isCronAuthorized(req: Request): boolean`.
  Returns `false` when `process.env.CRON_SECRET` is empty or unset. Otherwise compares
  `Authorization` with `Bearer <secret>` in constant time: SHA-256 both strings, then
  `crypto.timingSafeEqual` on the two digests (equal length by construction).
- The six routes under `src/app/api/cron/*` call it and keep their **current** 401 response shape
  (four return `jsonError(401, "Unauthorized")`, `subscriptions` and `demo-accounts` return
  `new NextResponse("Unauthorized", { status: 401 })`).

### F7 — ownership fails closed

Current code (`src/lib/auth.ts`, end of `requirePermission`):
`const ownsRow = opts.ownerId == null || opts.ownerId === ctx.user.id;`. A caller that passes no
scope, or passes the `ownerId` of a course whose `ownerId` column is `null`, lets any teacher
update or delete the row.

New rule, applied after the admin bypass and after the `courseId` branch (both unchanged):

- `action === "create"`: unchanged (no options, or `ownerId: user.id`).
- `action === "update" | "delete"`:
  - options carry neither `courseId` nor an `ownerId` key ⇒ `AuthError(403, "Ownership scope required")`;
  - `ownerId` is `null` or `undefined` ⇒ `AuthError(403, "You can only modify your own content")`;
  - `ownerId !== ctx.user.id` ⇒ same 403 as today.
- Admin keeps its bypass, so rows without an owner remain editable by admins only.

Call sites known to be affected only in the `null`-owner case: `courses/[id]` DELETE,
`courses/[id]/invites` GET/POST, `courses/[id]/invites/[inviteId]` DELETE (all pass
`ownerId: <course>.ownerId`). Today every `update`/`delete` call passes a scope; the implementer
re-greps and lists every call site in the ledger to prove it.

### F8 — security headers

- New module `src/lib/security-headers.ts`, export `buildSecurityHeaders(): { key: string; value: string }[]`
  returning, in this order:
  - `Content-Security-Policy`: `buildContentSecurityPolicy()` (unchanged);
  - `Strict-Transport-Security`: `max-age=31536000` (no `includeSubDomains`, no `preload` — a
    subdomain of a brand domain may not serve HTTPS);
  - `X-Content-Type-Options`: `nosniff`;
  - `Referrer-Policy`: `strict-origin-when-cross-origin`.
- `next.config.ts` `headers()` uses it. The import is a **relative** path (`./src/lib/…`), and
  `security-headers.ts` imports `csp.ts` relatively too — Next transpiles the config without the
  `@/` alias (see the comment at the top of `src/lib/csp.ts`).
- No `Permissions-Policy` in this wave (proctoring and media features were not audited for it).

### F9 — indexes

Add to `prisma/schema.prisma`, one `@@index` each, and one hand-written migration
`prisma/migrations/20261116120000_fk_indexes/migration.sql` containing only `CREATE INDEX`:

| Model               | Index            | Table                 |
| ------------------- | ---------------- | --------------------- |
| `QuizAttempt`       | `[lessonId]`     | `quiz_attempts`       |
| `DiscussionMessage` | `[userId]`       | `discussion_messages` |
| `LessonNote`        | `[courseId]`     | `lesson_notes`        |
| `Order`             | `[discountId]`   | `orders`              |
| `LessonAttachment`  | `[uploadedById]` | `lesson_attachments`  |
| `MediaAsset`        | `[uploadedById]` | `media_assets`        |
| `CourseTeacher`     | `[invitedById]`  | `course_teachers`     |
| `LiveSession`       | `[createdById]`  | `live_sessions`       |
| `Course`            | `[visibility]`   | `courses`             |

Index names follow Prisma's default `<table>_<column>_idx`; identifiers are quoted and prefixed
`"littlehouse".`, matching `20261113120000_system_health`. Before writing each line, confirm the
column name in the model (no `@map` on these columns today). **The migration is not applied in this
wave.** Applying it (`npm run db:migrate:deploy`) is the owner's call.

### F10 — FK-index check

- New script `scripts/check-fk-indexes.ts` with sibling `scripts/check-fk-indexes.test.ts`, and
  `"test:fk-indexes": "tsx scripts/check-fk-indexes.ts"` in `package.json`.
- It parses `prisma/schema.prisma` (text, no Prisma internals): for every `@relation(fields: [...])`
  in a model, it requires an `@@index`, `@@unique` or `@@id` whose leading columns equal those
  fields in order, or a single-field `@id` / `@unique` on that column. It prints each violation as
  `Model.field` and exits 1 when any exist, 0 otherwise.
- The parsing function is exported and unit-tested on inline schema strings: indexed FK passes;
  unindexed FK fails; composite index with the FK second does **not** count; `@unique` on the FK
  counts; composite FK matched in order.
- After F9 the real schema must report 0 violations.

## 5. Acceptance

- Every finding has a test that was **red before the fix** (bug fixes) or that fails when the fix is
  reverted (mutation check by the controller).
- Role coverage (D-213) for F7: student, teacher not on the course, co-teacher `ACCEPTED`, owner,
  admin, signed-out — for `update` and `delete`, with scope via `courseId`, via `ownerId`, with a
  `null` owner, and with no scope.
- Gates green: `npm run lint`, `npx tsc --noEmit` (after deleting `.next/dev/types`), `npm test`,
  `npm run test:new-files`, `npm run test:style-literals`, `npm run test:fk-indexes`, `npm run build`.
- No layout-bearing file (`scripts/check-layout-guard.ts`) is touched, so `test:layout` is not
  required.

## 6. Risks

| Risk                                                                | Handling                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Existing stimulus with HTML loses formatting                        | Accepted; text stays readable. Owner may count affected rows (§4 F1).         |
| A course with `ownerId = null` becomes admin-only for update/delete | Intended. Such a row has no owner to authorise.                               |
| HSTS pins HTTPS for a year on the apex                              | Production is HTTPS-only behind Cloudflare; no `includeSubDomains`.           |
| Index creation locks the table briefly when applied                 | Tables are small; owner applies at a quiet time. Not applied in this wave.    |
| `lessonContentSchema` rejects a payload the editor sends            | The editor always sends `{ type: "doc", … }`; route test proves a doc passes. |
