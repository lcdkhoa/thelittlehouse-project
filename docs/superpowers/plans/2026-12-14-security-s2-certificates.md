# Security S2 — certificates (#84 #93 #95) — implementation plan

Owner decision 2026-12-14 (security triage, option a): S1 → **S2** → S3, one PR each. S1 = PR #150
(D-495, merged). Decision Log: **D-496**. Skills: `rbac`, `legal-compliance` (agents:
`.agents/skills/`).

## Why

Measured on `master` `36a9b17d`:

- **#84** `certConfigSchema` (`src/lib/validation.ts` ~1950) accepts any non-empty string for `logoKey`,
  `signatureKey`, `uploadKey`, with no `.max()` and no course-prefix check. `PUT
/api/courses/{id}/certificate` stores them; `POST …/certificate/preview` and `checkAndIssueCert`
  (`src/lib/cert-service.ts` ~122) fetch them from the shared R2 bucket. A course owner can therefore
  embed any object of the bucket into a PDF: another course's issued certificate
  (`certs/issued/<id>.pdf`), a student submission (with `uploadType: "pdf"`), a lesson body. The
  server-built keys are `certs/branding/<courseId>/…` (logo, signature) and
  `certs/templates/<courseId>/…` (template) (`src/utils/cert-storage.ts`). `template-url/route.ts` ~20
  already checks the template prefix — that is the precedent.
- **#93** `POST /api/courses/{id}/certificate/revoke-request` puts `cert.code`, `cert.studentName`
  (user-editable) and `reason` (user-typed) into the admin email `html` unescaped.
- **#95** the same route fans out a notification and an email to every admin with no rate limit.

Read-only check of production 2026-12-14: `course_cert_configs` has 2 rows, 1 `uploadKey`, **0** keys
outside their course prefix, longest `templateId` 7 chars ⇒ enforcing the prefix at fetch time breaks
no existing certificate.

## Scope

- **In:** the three issues; `.max()` on `templateId` and the three key fields.
- **Out:** #94 (duplicate pending requests, 500 after the row is written), #82/#83/#85–#89, #92. Do not
  touch them.

## Tasks

### Task 1 — key-prefix helpers (`src/utils/cert-storage.ts`)

- Add `export function certAssetPrefix(courseId: string, kind: "branding" | "template"): string` ⇒
  `certs/branding/${courseId}/` or `certs/templates/${courseId}/`; make `brandingKey` and
  `templateKey` build their keys from it (no behaviour change).
- Add `export function isCourseCertAssetKey(key: string, courseId: string, kind: "branding" |
"template"): boolean` ⇒ `key.startsWith(prefix)` **and** the rest after the prefix contains no `/`
  and no `..` and is non-empty (keys are `<kind>-<uuid>.<ext>`, one segment).
- Tests in `src/utils/cert-storage.test.ts`: own-course branding key ⇒ true; other course ⇒ false;
  `certs/issued/x.pdf` ⇒ false; template key checked as branding ⇒ false; `certs/branding/<id>/../../x`
  ⇒ false; `certs/branding/<id>/a/b.png` ⇒ false; prefix only ⇒ false; a courseId that is a prefix of
  another (`c1` vs `c10`) ⇒ false for `certs/branding/c10/…` checked against `c1`.
  RED first.

### Task 2 — reject foreign keys on write and preview (#84)

Files: `src/lib/validation.ts`, `src/app/api/courses/[id]/certificate/route.ts` (PUT),
`src/app/api/courses/[id]/certificate/preview/route.ts`, `src/lib/cert-config.ts`, i18n.

- Schema: `templateId` `.max(64)`; `logoKey`, `signatureKey`, `uploadKey` `.max(300)`.
- New `export function assertCertKeysForCourse(courseId, cfg: { logoKey?, signatureKey?, uploadKey? })`
  in `src/lib/cert-config.ts`: each non-null, defined key must pass `isCourseCertAssetKey` with kind
  `branding` (logo, signature) or `template` (upload); otherwise `throw new DomainError(
"CERT_ASSET_KEY_INVALID", 400, "<fieldName>")`. `null`/`undefined` always pass (clearing stays open).
- PUT and preview call it right after `certConfigSchema.parse`, before any DB write or R2 fetch.
- i18n `CERT_ASSET_KEY_INVALID` in **both** `vi.ts` and `en.ts`, next to the other domain error codes
  (en: "This file does not belong to this course's certificate. Upload it again." vi: "Tệp này không
  thuộc chứng chỉ của khoá học. Hãy tải lên lại.").
- Tests: `cert-config.test.ts` for the helper (each field, null, undefined, field name in the error);
  route tests for PUT and preview: owner sends another course's branding key ⇒ 400
  `CERT_ASSET_KEY_INVALID` with `field` and **no** upsert / **no** R2 fetch; `certs/issued/…` as
  `uploadKey` ⇒ 400; own keys ⇒ 200; `null` keys ⇒ 200; a 301-char key ⇒ 400. Keep the existing role
  tests (D-213: owner, co-teacher, other teacher, student, admin, signed out) green. RED first.

### Task 3 — defence at fetch time (#84)

Files: `src/lib/cert-service.ts`, `src/app/api/courses/[id]/certificate/preview/route.ts`.

- `fetchAsset` takes the expected `courseId` and `kind`; a key that fails `isCourseCertAssetKey`
  returns `null` without calling R2 (and logs nothing that contains the key). Rows saved before this
  change are covered (production has none today, see Why).
- Tests in `cert-service.test.ts`: a stored config with a foreign `logoKey` ⇒ the certificate is still
  issued, rendered with `logoBytes = null`, and no presigned URL is requested for that key; own keys
  still fetched. RED first.

### Task 4 — escaped revoke email from a template (#93)

Files: `src/lib/email/templates.ts`, `src/app/api/courses/[id]/certificate/revoke-request/route.ts`.

- Add `export function certRevokeRequestEmail({ code, studentName, reason, appUrl })` returning `{
subject, html, text }`, shaped like `adminOrderNotificationEmail` (admin emails use the default
  brand). Every interpolated value in `html` goes through the file's `escapeHtml`; `text` stays plain.
  Keep the Vietnamese wording the route uses today.
- The route calls `sendEmail({ to, ...certRevokeRequestEmail(...) })`. The in-app notification body is
  plain text (rendered without HTML) — leave it.
- Tests: `templates.test.ts` — `studentName = '<img src=x onerror=alert(1)>'`, `reason =
'<script>x</script> & "q"'` ⇒ `html` contains the escaped forms and no raw `<script` / `<img`;
  `text` contains the raw strings. Route test: the email `html` passed to `sendEmail` is escaped.
  RED first.

### Task 5 — rate limit (#95)

File: `src/app/api/courses/[id]/certificate/revoke-request/route.ts`.

- After `requireCertOwner` and before the zod parse / any DB call:
  `await enforceRateLimit(user.id, { name: "cert-revoke-request", limit: 10, windowSec: 3600 })`
  (same helper and pattern as `src/app/api/classes/[id]/invites/route.ts` ~50).
- Test: the 11th request in the window ⇒ 429 and no `certRevocationRequest` row, no notification, no
  email (mock the limiter the way existing route tests do — read one first). RED first.

## Gates (implementer runs, controller re-runs)

`npx vitest run <changed test files>`, `npx tsc --noEmit`, `npm run lint`, `npm run test:i18n`,
`npm run test:new-files`, `npx prettier --write <changed files>` only. Controller: mutation per new
test, full vitest, `npm run build`, `npm run docs:check` (regenerate `docs/api` with
`npm run docs:api` if the schema change moves `openapi.json`; specs F-035 and F-038: close OQ-035-3,
OQ-038-1, OQ-038-3).
