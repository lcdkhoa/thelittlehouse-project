# Design Spec: Course Completion Certificates

> Status: approved for planning (2026-07-03). Supersedes the demo cert system
> (single hardcoded template + env-var placement).

## Goal

Let **Ultra**-tier course owners issue branded, verifiable completion certificates
to learners who finish a course. Learners download a PDF and share a public
verification link. The system replaces the current demo cert (one hardcoded
`sample_cert.jpg` + env-var name placement, drawing only the student name).

## Decisions (locked during brainstorming)

1. **Template strategy = Hybrid.** Platform-owned built-in templates are the
   primary path (guaranteed quality, no artwork needed by the teacher);
   teacher-uploaded templates with anchor placement are an "advanced" escape hatch.
2. **Verification = full.** Every cert has a unique public credential code, a
   public `/verify/<code>` page, and a QR code printed on the cert.
3. **Issuance = automatic** on 100% completion of required lessons. A per-course
   toggle in Course Settings enables it; the toggle itself is gated on the course
   **owner's** Ultra tier.
4. **Cert language = single**, chosen per course by the teacher (`vi` or `en`).
5. **Advanced upload = image and PDF**, sharing one anchor model.
6. **Delivery = PDF download + public `/verify` page** (with a rendered preview
   image). PNG share + "Add to LinkedIn" are explicitly deferred.
7. **Built-in templates = 3** to start; more added later via a code registry.
8. **Revocation = admin only.** Teachers cannot revoke; they submit a request
   that emails + notifies admins. Admin revokes (or rejects) and the action is
   audit-logged; revoked certs show as revoked on `/verify` and become
   non-downloadable.

## Non-goals (v1)

- PNG/social share assets and LinkedIn profile integration.
- Reusable per-teacher template library (config is per-course; the models are
  designed so this can be promoted later).
- Multi-page certificates, or multi-language on a single cert.
- Teacher-initiated revocation.

---

## Architecture

Keep the existing `pdf-lib` overlay core (it is sound). Replace the "one hardcoded
template + env placement" layer. Four units:

1. **Cert config (per course)** — what the teacher sets up.
2. **Cert generator (server)** — two strategies (`renderBuiltin`, `renderCustom`)
   over shared helpers (font embedding, text drawing, QR).
3. **Issued certificate (immutable snapshot)** — for download + verification.
4. **Public verification page** — `/verify/<code>`.

### File-level map (units, purpose, dependencies)

| Unit              | File                                   | Purpose                                                                        | Depends on                                      |
| ----------------- | -------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------- |
| Template registry | `src/configs/cert-templates.ts` (new)  | Declares the 3 built-in templates (id, label, draw fn ref, anchor slots)       | pdf-lib draw helpers                            |
| Generator core    | `src/lib/cert-generator.ts` (rewrite)  | `renderCertificate(config, data) → Buffer`; dispatches builtin/custom          | pdf-lib, fontkit, qrcode                        |
| Builtin renderers | `src/lib/cert-templates/*.ts` (new)    | One draw fn per built-in template                                              | generator core helpers                          |
| Custom renderer   | `src/lib/cert-generator.ts`            | Overlay text/QR onto uploaded image/PDF via normalized anchors                 | pdf-lib                                         |
| Cert service      | `src/lib/cert-service.ts` (rewrite)    | `checkAndIssueCert`: gate → snapshot → render → upload → persist → notify      | generator, storage, entitlements, notifications |
| Storage           | `src/utils/cert-storage.ts` (extend)   | R2 keys for issued PDFs + uploaded templates + branding assets; presigned URLs | cloudflare-bucket                               |
| Verification      | `src/app/verify/[code]/page.tsx` (new) | Public page reading `Certificate` by code                                      | prisma                                          |

---

## Data model (Prisma, `littlehouse` schema)

### `CourseCertConfig` (1:1 with `Course`) — the teacher's configuration

- `id`, `courseId` (unique), `enabled` Boolean `@default(false)` — the Ultra-gated toggle
- `language` String — `"vi" | "en"`
- `mode` String — `"builtin" | "custom"`
- Builtin fields: `templateId` String?, `accentColor` String?, `logoKey` String?,
  `signatureKey` String?, `issuerName` String?, `issuerTitle` String?
- Custom fields: `uploadKey` String?, `uploadType` String? (`"image" | "pdf"`),
  `anchors` Json? — array of `{ field, x, y, fontSize, color, align, font }`
  - `field` ∈ `studentName | completionDate | courseTitle | credentialId | qr`
  - `x`/`y`/`fontSize` are **normalized 0..1** relative to template dimensions so
    generation scales to any size (fixes the demo's hardcoded 1030×722 reference).
- `createdAt`, `updatedAt`
- `@@map("course_cert_configs")`, `@@schema("littlehouse")`

### `Certificate` (issued instance) — replaces `Enrollment.certUrl`

- `id`, `code` String `@unique` — public credential code (e.g. `LH-7K3D-9QX2`,
  Crockford base32, collision-checked on insert)
- `userId`, `courseId`; `@@unique([userId, courseId])`
- **Snapshots** (frozen at issue time so later config edits don't alter issued
  certs): `studentName`, `courseTitle`, `issuerName` String?, `language`
- `fileKey` String — R2 key of the PDF
- `issuedAt` DateTime `@default(now())`
- `revoked` Boolean `@default(false)`, `revokedAt` DateTime?, `revokedById` String?
- Relations to `User`, `Course`
- `@@map("certificates")`, `@@schema("littlehouse")`

### `CertRevocationRequest` — admin revocation queue

- `id`, `certificateId`, `requestedById`, `reason` String
- `status` String `@default("pending")` — `"pending" | "approved" | "rejected"`
- `resolvedById` String?, `resolvedAt` DateTime?, `createdAt`
- `@@map("cert_revocation_requests")`, `@@schema("littlehouse")`

### Migration

Add the three models; **drop `Enrollment.certUrl` and `Enrollment.certIssuedAt`**
(current data is demo/disposable). Dropping columns is destructive, so per the
CLAUDE.md migrations note, **hand-author** `prisma/migrations/<ts>_course_certificates/migration.sql`
(drop FKs/columns, create tables) and apply with `npm run db:migrate:deploy`.

---

## Built-in templates (primary path — quality guarantee)

3 templates rendered **entirely in code** (pdf-lib: border, title, recipient line,
course line, date, signature block, QR box). The platform owns layout + typography;
the teacher customizes **branding only**: logo image, signature image, accent color,
issuer name + title. Fonts are embedded from `public/fonts` (no network at render
time). This is the answer to "teachers have no template / AI art looks bad" — most
teachers never supply a file.

- Registry `src/configs/cert-templates.ts` declares each template's id, i18n label
  key, thumbnail, and its draw function. Adding a 4th template later = one registry
  entry + one draw fn; no schema/generator change.
- Fonts: reuse the shipped `DancingScript-Bold.ttf` for the name line; add one
  clean serif + one sans for body/labels under `public/fonts` (embedded, subset).

## Custom template (advanced path)

- Teacher uploads image (PNG/JPG) or PDF → R2. Anchor editor (client): render the
  background on a canvas (image directly; PDF page 1 via **`pdfjs-dist`**), teacher
  drags anchor tokens for each field, adjusting size/color/alignment/font from an
  allowed set. Coordinates stored **normalized**.
- Generation: **image** → embed image + `drawText` per anchor (as today);
  **PDF** → `embedPdf` the original first page (preserves vector quality) + overlay
  text and QR.
- The QR field is an anchor like any other; if omitted, no QR is drawn.

---

## Entitlements / gating

- New feature key **`course_certificate`** in `FEATURE_REGISTRY`
  (`src/configs/features.ts`): `type: "boolean"`, `default: false`,
  `category: FeatureCategory.Teaching`. Seed: enabled for `ultra` only.
  Update `scripts/check-feature-sync.ts` fixtures/seed accordingly.
- Enforced in **three** places:
  1. **Client** — the Course Settings certificate section is wrapped so free/premium
     owners see a `ModernPremiumFeature` upsell lock (`useFeature(FEATURES.COURSE_CERTIFICATE)`).
  2. **Server (config write)** — `PUT /api/courses/[id]/certificate` runs
     `requireFeature` (via the owner's context) + ownership through `requirePermission`.
  3. **Server (issuance)** — `checkAndIssueCert` resolves the **course owner's**
     `effectiveTier` (like `enroll/route.ts:51`), then evaluates the boolean
     `course_certificate` for that tier via the pure resolver in
     `src/lib/entitlements-core.ts` (`hasFeature` against the owner's effective
     tier — not `getLimitForTier`, which is numeric). If the owner is no longer
     Ultra, **no new certs are issued** but previously issued certs remain valid.
- Rule respected: never read `user.tier` directly; always go through the
  entitlement accessors with the `FEATURES.COURSE_CERTIFICATE` key.

## Issuance flow (trigger unchanged, internals upgraded)

`checkAndIssueCert(userId, courseId)` remains the hook called from
`src/app/api/lessons/[id]/progress/route.ts` and `.../quiz/submit/route.ts`.
New guards, in order:

1. `Certificate` for `(userId, courseId)` already exists → return (idempotent).
2. `CourseCertConfig.enabled` is true → else return.
3. Course owner's effective tier grants `course_certificate` → else return.
4. Learner has completed 100% of required (`optional: false`) lessons
   (existing server-side count in `isCourseComplete`).

On pass: snapshot `studentName` / `courseTitle` / `issuerName` / `language` →
generate unique `code` → `renderCertificate(config, data)` → upload PDF to R2 →
insert `Certificate` row → send the learner a transactional notification
(existing `createTransactionalNotification`). Whole body wrapped in try/catch so it
never breaks the completion response (as today).

---

## API routes

All under the existing helpers (`jsonOk`/`jsonError`/`handleApiError`,
`requirePermission`, `runtime="nodejs"`, `dynamic="force-dynamic"`).

| Route                                          | Method      | Purpose                                                                                                      | Auth/gate                    |
| ---------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| `/api/courses/[id]/certificate`                | `GET`/`PUT` | Read/save cert config                                                                                        | owner + `course_certificate` |
| `/api/courses/[id]/certificate/upload`         | `POST`      | Upload custom template / branding assets to R2                                                               | owner + gate                 |
| `/api/courses/[id]/certificate/preview`        | `GET`       | Render a sample cert (dummy name) for the editor preview                                                     | owner + gate                 |
| `/api/courses/[id]/certificate/revoke-request` | `POST`      | Teacher submits revocation request (certId + reason) → email + notify admins, create `CertRevocationRequest` | owner                        |
| `/api/account/certs/[courseId]`                | `GET`       | Learner download (presigned R2 URL); now sourced from `Certificate`; 410 if revoked                          | learner (enrolled)           |
| `/api/admin/certificates/[code]/revoke`        | `PATCH`     | Admin approve/reject a request → set `revoked`, `AdminAuditLog`, notify teacher + learner                    | admin                        |
| `/verify/[code]` (page, not API)               | `GET`       | Public verification page                                                                                     | none (public)                |

---

## UI

- **Teacher — Course Settings → "Certificate" section** (gated): built-in template
  picker (thumbnails), branding form (logo/signature upload, accent color, issuer
  name/title), language select, **live preview** (calls the preview route), enable
  toggle. **Advanced tab**: upload + anchor editor. Also lists issued certs for the
  course with a "Request revocation" action.
- **Learner — My Learning → Certificates**: reuse `CertificatesSection`
  (`src/components/Auth/CertificatesSection.tsx`), re-sourced from `Certificate`;
  add a "View / verify" link to `/verify/<code>`.
- **Public — `/verify/[code]`**: shows validity, recipient, course, issue date,
  issuer, and a rendered preview; shows a clear **"Revoked"** state when applicable.
- **Admin**: a revocation-requests queue (list pending `CertRevocationRequest`,
  approve/reject).
- **i18n**: every user-facing string added to `src/i18n/messages/{vi,en}.ts`
  (hard project rule — no hardcoded copy).

## Libraries

- New: `qrcode` (server QR generation), `pdfjs-dist` (client-side PDF render in the
  anchor editor). Existing: `pdf-lib`, `pdf-fontkit`, `@aws-sdk/*`.

## Error handling

- Generation failures are caught in `checkAndIssueCert` and logged; the completion
  response still succeeds (cert can be retried on the next completion write or via a
  future admin re-issue). Missing font/template files throw inside the generator and
  are caught there.
- `code` generation retries on unique-collision (`P2002`).
- Download route returns 404 when no cert, **410** when revoked.
- Config write validates via a new zod schema in `src/lib/validation.ts`
  (template id ∈ registry; anchors well-formed; color/hex; language ∈ {vi,en}).

## Testing / verification

No test runner in the repo. Verify manually: seed an Ultra owner + a course,
enable each built-in template, complete the course as a learner, confirm the PDF
renders (name/date/course/QR), the `/verify/<code>` page resolves, the QR points to
it, a non-Ultra owner sees the upsell lock and cannot save config nor auto-issue,
and the admin revoke flow flips `/verify` to "Revoked" and blocks download. Run
`npm run test:features`, `npm run lint`, `npm run build` green before finishing.

## Implementation phasing

- **Phase A** (full standalone value): models + migration, feature key + seed, 3
  built-in templates + generator rewrite, cert config API + Course Settings UI
  (built-in only) + preview, auto-issue with Ultra gate, `/verify` page, learner
  download, admin revoke + teacher revoke-request.
- **Phase B**: custom upload (image + PDF) + anchor editor (`pdfjs-dist`).

The implementation plan will split along these phases.
