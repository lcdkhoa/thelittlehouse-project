# Course Completion Certificates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Ultra-tier course owners issue branded, verifiable completion certificates that learners earn automatically at 100% course completion.

**Architecture:** Keep the existing `pdf-lib` overlay core; replace the demo "one hardcoded template + env placement" layer. Config is stored per course (`CourseCertConfig`); issued certs are immutable snapshots (`Certificate`) with a public credential code, a `/verify/<code>` page, and a printed QR. A hybrid template model: 3 code-drawn built-in templates (Phase A) plus a teacher-uploaded image/PDF + anchor editor (Phase B). Revocation is admin-only via a request queue (`CertRevocationRequest`).

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 (PostgreSQL/Supabase, `littlehouse` schema), Cloudflare R2 (S3 SDK), `pdf-lib` + `pdf-fontkit`, `qrcode` (new), `pdfjs-dist` (new, Phase B), zod, Better Auth (RBAC).

## Global Constraints

- **Prisma tables live in the `littlehouse` schema** — every model needs `@@schema("littlehouse")` and `@@map(...)`. The DB is shared with another app.
- **Migrations that drop columns/tables must be hand-authored** under `prisma/migrations/<timestamp>_<name>/migration.sql` (match `_init` format: drop FKs then columns) and applied with `npm run db:migrate:deploy`. `prisma migrate dev` refuses non-interactively here.
- **Never read `user.tier` directly** outside the entitlement layer; always gate through a `FEATURES` key via an accessor in `src/lib/entitlements.ts` / `entitlements-core.ts`. `admin` role bypasses tier checks.
- **All user-facing strings use i18n** (`src/i18n/messages/vi.ts` + `en.ts`) — never hardcode copy in components. Both locales required.
- **API handlers**: set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`; wrap the body in try/catch delegating to `handleApiError(err, context)`; return `jsonOk(data)` / `jsonError(status, msg)`. Route every write through `requirePermission`/`requireAuth`/`requireAdmin` from `src/lib/auth.ts`.
- **Server-only modules** (`cert-service`, `cert-generator`, `cert-storage`, anything importing R2/prisma for server use) start with `import "server-only";`.
- **Design system "Lumen"**: pull colors/spacing from `theme.palette.*` / `tokens` (`@/styles/color`); do not hardcode hex in components. (Cert _artwork_ colors inside the PDF generator are the exception — those are document design, not app UI.)
- **No test runner exists.** "Tests" are: standalone `tsx` check scripts under `scripts/` (pattern: `scripts/check-feature-sync.ts`, run via a `package.json` script), plus `npm run lint` and `npm run build` green, plus the manual verification steps each task specifies. After schema edits run `npm run db:generate`.
- **Keep `npm run test:features`, `npm run lint`, `npm run build` green before finishing any task.**

---

# Phase A — Built-in certificates (full standalone value)

Delivers: feature gating, 3 built-in templates, generator rewrite, per-course config + teacher UI + live preview, auto-issue on completion, public verify page, learner download, admin revocation with teacher request queue.

---

### Task A1: Feature key + seed + sync guard

Adds the `course_certificate` boolean feature (Ultra only) to the registry and seed.

**Files:**

- Modify: `src/configs/features.ts` (add registry entry)
- Modify: `prisma/seed-content/plans.ts` (`SEED_FEATURES` + `SEED_MATRIX`)
- Test: `npm run test:features` (existing `scripts/check-feature-sync.ts`)

**Interfaces:**

- Produces: `FEATURES.COURSE_CERTIFICATE === "course_certificate"` (boolean feature, `FeatureCategory.Teaching`, default `false`), enabled for `ultra` in the seed matrix.

- [ ] **Step 1: Add the registry entry**

In `src/configs/features.ts`, inside `FEATURE_REGISTRY`, after the `priority_support` entry (keep it grouped near Teaching features is fine — order is display-only), add:

```ts
  // Whether a course OWNER may issue branded completion certificates for a
  // course (per-course toggle in Course Settings). Gated on the owner's tier.
  course_certificate: {
    key: "course_certificate",
    type: "boolean",
    default: false,
    category: FeatureCategory.Teaching,
  },
```

- [ ] **Step 2: Add the seed feature row**

In `prisma/seed-content/plans.ts`, append to `SEED_FEATURES` (after `customize_appearance`), and bump `order` to the next value (10):

```ts
  {
    key: "course_certificate",
    name: "Cấp chứng chỉ hoàn thành khóa học",
    category: "Giảng dạy",
    icon: "WorkspacePremiumOutlined",
    order: 10,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null,
  },
```

- [ ] **Step 3: Enable it for Ultra only in the matrix**

In `SEED_MATRIX.ultra` (same file), add:

```ts
    course_certificate: { enabled: true },
```

Do **not** add it to `free` or `premium` (fail-closed default is `false`).

- [ ] **Step 4: Run the sync guard**

Run: `npm run test:features`
Expected: `✓ feature registry ↔ seed in sync (N features).` with no errors.

- [ ] **Step 5: Apply the seed to the dev DB**

Run: `npm run db:seed`
Expected: `✓ Seeded 3 plans, N features` (the `planFeature.upsert` loop adds the Ultra cell).

- [ ] **Step 6: Commit**

```bash
git add src/configs/features.ts prisma/seed-content/plans.ts
git commit -m "feat(certs): add course_certificate feature key (ultra)"
```

---

### Task A2: Prisma models + hand-authored migration

Adds `CourseCertConfig`, `Certificate`, `CertRevocationRequest`; drops the demo `Enrollment` cert columns.

**Files:**

- Modify: `prisma/schema.prisma` (3 new models + back-relations on `User`, `Course`; remove 2 `Enrollment` columns)
- Create: `prisma/migrations/20260703000000_course_certificates/migration.sql`
- Test: `npm run db:migrate:deploy` then `npm run db:generate`

**Interfaces:**

- Produces Prisma models: `CourseCertConfig` (1:1 `Course`), `Certificate` (`code` unique, `(userId,courseId)` unique), `CertRevocationRequest`. Removes `Enrollment.certUrl` / `Enrollment.certIssuedAt`.

- [ ] **Step 1: Remove the demo columns from `Enrollment`**

In `prisma/schema.prisma`, delete these two lines from `model Enrollment` (around lines 563–565):

```prisma
  // Completion certificate: R2 URL (null = not yet earned).
  certUrl      String?
  certIssuedAt DateTime?
```

- [ ] **Step 2: Add the three models**

Add near the other course-platform models (e.g. after `model CourseSetting`):

```prisma
// Per-course certificate configuration (1:1 with Course). The `enabled` toggle
// is gated on the course OWNER's Ultra tier (feature course_certificate). See
// docs/superpowers/specs/2026-07-03-course-certificates-design.md.
model CourseCertConfig {
  id           String   @id @default(cuid())
  courseId     String   @unique
  course       Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  enabled      Boolean  @default(false)
  language     String   @default("vi") // "vi" | "en"
  mode         String   @default("builtin") // "builtin" | "custom"
  // Built-in branding
  templateId   String?
  accentColor  String?
  logoKey      String?
  signatureKey String?
  issuerName   String?
  issuerTitle  String?
  // Custom upload (Phase B)
  uploadKey    String?
  uploadType   String? // "image" | "pdf"
  anchors      Json?   // [{ field, x, y, fontSize, color, align, font }] normalized 0..1
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@map("course_cert_configs")
  @@schema("littlehouse")
}

// An issued certificate — an immutable snapshot for download + public verify.
model Certificate {
  id          String   @id @default(cuid())
  code        String   @unique // public credential code, e.g. LH-7K3D-9QX2
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  courseId    String
  course      Course   @relation(fields: [courseId], references: [id], onDelete: Cascade)
  // Snapshots frozen at issue time.
  studentName String
  courseTitle String
  issuerName  String?
  language    String   @default("vi")
  fileKey     String // R2 object key of the PDF
  issuedAt    DateTime @default(now())
  revoked     Boolean  @default(false)
  revokedAt   DateTime?
  revokedById String?
  revocationRequests CertRevocationRequest[]

  @@unique([userId, courseId])
  @@index([courseId])
  @@map("certificates")
  @@schema("littlehouse")
}

// Teacher-submitted request to revoke a certificate; resolved by an admin.
// requestedById / resolvedById are plain user ids (no relation, mirrors
// AdminAuditLog.actorId).
model CertRevocationRequest {
  id            String      @id @default(cuid())
  certificateId String
  certificate   Certificate @relation(fields: [certificateId], references: [id], onDelete: Cascade)
  requestedById String
  reason        String
  status        String      @default("pending") // "pending" | "approved" | "rejected"
  resolvedById  String?
  resolvedAt    DateTime?
  createdAt     DateTime    @default(now())

  @@index([certificateId])
  @@index([status])
  @@map("cert_revocation_requests")
  @@schema("littlehouse")
}
```

- [ ] **Step 3: Add back-relations on `User` and `Course`**

In `model User` add: `certificates   Certificate[]`
In `model Course` add: `certConfig     CourseCertConfig?` and `certificates   Certificate[]`

- [ ] **Step 4: Hand-author the migration SQL**

Create `prisma/migrations/20260703000000_course_certificates/migration.sql`:

```sql
-- Migration: course_certificates
-- Adds CourseCertConfig, Certificate, CertRevocationRequest; drops the demo
-- certificate columns from enrollments. See design spec 2026-07-03.

CREATE TABLE "littlehouse"."course_cert_configs" (
  "id"           TEXT NOT NULL,
  "courseId"     TEXT NOT NULL,
  "enabled"      BOOLEAN NOT NULL DEFAULT false,
  "language"     TEXT NOT NULL DEFAULT 'vi',
  "mode"         TEXT NOT NULL DEFAULT 'builtin',
  "templateId"   TEXT,
  "accentColor"  TEXT,
  "logoKey"      TEXT,
  "signatureKey" TEXT,
  "issuerName"   TEXT,
  "issuerTitle"  TEXT,
  "uploadKey"    TEXT,
  "uploadType"   TEXT,
  "anchors"      JSONB,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ NOT NULL,
  CONSTRAINT "course_cert_configs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "course_cert_configs_courseId_key" ON "littlehouse"."course_cert_configs"("courseId");

CREATE TABLE "littlehouse"."certificates" (
  "id"          TEXT NOT NULL,
  "code"        TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "courseId"    TEXT NOT NULL,
  "studentName" TEXT NOT NULL,
  "courseTitle" TEXT NOT NULL,
  "issuerName"  TEXT,
  "language"    TEXT NOT NULL DEFAULT 'vi',
  "fileKey"     TEXT NOT NULL,
  "issuedAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "revoked"     BOOLEAN NOT NULL DEFAULT false,
  "revokedAt"   TIMESTAMPTZ,
  "revokedById" TEXT,
  CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "certificates_code_key" ON "littlehouse"."certificates"("code");
CREATE UNIQUE INDEX "certificates_userId_courseId_key" ON "littlehouse"."certificates"("userId", "courseId");
CREATE INDEX "certificates_courseId_idx" ON "littlehouse"."certificates"("courseId");

CREATE TABLE "littlehouse"."cert_revocation_requests" (
  "id"            TEXT NOT NULL,
  "certificateId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "reason"        TEXT NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'pending',
  "resolvedById"  TEXT,
  "resolvedAt"    TIMESTAMPTZ,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "cert_revocation_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "cert_revocation_requests_certificateId_idx" ON "littlehouse"."cert_revocation_requests"("certificateId");
CREATE INDEX "cert_revocation_requests_status_idx" ON "littlehouse"."cert_revocation_requests"("status");

ALTER TABLE "littlehouse"."course_cert_configs"
  ADD CONSTRAINT "course_cert_configs_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."certificates"
  ADD CONSTRAINT "certificates_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."certificates"
  ADD CONSTRAINT "certificates_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."cert_revocation_requests"
  ADD CONSTRAINT "cert_revocation_requests_certificateId_fkey"
  FOREIGN KEY ("certificateId") REFERENCES "littlehouse"."certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."enrollments" DROP COLUMN IF EXISTS "certUrl";
ALTER TABLE "littlehouse"."enrollments" DROP COLUMN IF EXISTS "certIssuedAt";
```

- [ ] **Step 5: Apply the migration and regenerate the client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration applies cleanly; Prisma client regenerates with the new models. `npx prisma validate` passes.

- [ ] **Step 6: Verify the schema compiles against callers**

Run: `npm run build`
Expected: FAIL — `src/app/api/account/certs/[courseId]/route.ts`, `src/app/api/account/courses/route.ts`, `src/lib/cert-service.ts`, `src/utils/cert-storage.ts`, and `src/components/Auth/CertificatesSection.tsx` still reference the removed `certUrl`/`certIssuedAt`. This is expected; Tasks A3, A6, A10 fix these. Note the failing files, do not fix them here.

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260703000000_course_certificates
git commit -m "feat(certs): add cert config/certificate/revocation models"
```

---

### Task A3: Cert storage rewrite (R2 keys + presigned URLs)

Rewrites `cert-storage.ts` for the new key layout (issued PDFs keyed by cert id; branding assets keyed by course).

**Files:**

- Rewrite: `src/utils/cert-storage.ts`
- Test: `npx tsc --noEmit` (via `npm run build` later) — this file has no runtime test; verified by callers in A6/A8/A10.

**Interfaces:**

- Produces:
  - `certFileKey(certId: string): string` → `certs/issued/${certId}.pdf`
  - `brandingKey(courseId, kind: "logo" | "signature", ext: string): string` → `certs/branding/${courseId}/${kind}-${cuid}.${ext}` (unique per upload)
  - `uploadCertPdf(certId: string, pdf: Buffer): Promise<string>` (returns the key)
  - `uploadCertAsset(key: string, body: Buffer, contentType: string): Promise<void>`
  - `getCertDownloadUrl(fileKey: string, downloadName: string): Promise<string | null>` (1h presigned; `NoSuchKey` → null)
  - `getCertAssetUrl(key: string): Promise<string | null>` (1h presigned, inline)
  - `deleteCertFile(fileKey: string): Promise<void>`

- [ ] **Step 1: Rewrite the module**

Replace the entire contents of `src/utils/cert-storage.ts`:

```ts
import "server-only";
import { randomUUID } from "crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { deleteObject, getR2Bucket, getR2Client } from "./cloudflare-bucket";

/**
 * R2 storage helpers for certificates. Two families of objects, both in the
 * shared bucket used for lesson bodies:
 *   - issued PDFs:     certs/issued/<certId>.pdf
 *   - branding assets: certs/branding/<courseId>/<kind>-<uuid>.<ext>
 * Access is always via short-lived presigned URLs (bucket is never public).
 */

export function certFileKey(certId: string): string {
  return `certs/issued/${certId}.pdf`;
}

export function brandingKey(courseId: string, kind: "logo" | "signature", ext: string): string {
  return `certs/branding/${courseId}/${kind}-${randomUUID()}.${ext}`;
}

/** Upload an issued cert PDF; returns the object key stored on Certificate.fileKey. */
export async function uploadCertPdf(certId: string, pdf: Buffer): Promise<string> {
  const key = certFileKey(certId);
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: pdf,
      ContentType: "application/pdf",
    }),
  );
  return key;
}

/** Upload an arbitrary cert asset (branding logo/signature, or a template file). */
export async function uploadCertAsset(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  await getR2Client().send(
    new PutObjectCommand({ Bucket: getR2Bucket(), Key: key, Body: body, ContentType: contentType }),
  );
}

/** Presigned download URL for an issued PDF (1h). Returns null when missing. */
export async function getCertDownloadUrl(
  fileKey: string,
  downloadName: string,
): Promise<string | null> {
  try {
    const command = new GetObjectCommand({
      Bucket: getR2Bucket(),
      Key: fileKey,
      ResponseContentDisposition: `attachment; filename="${downloadName}"`,
    });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}

/** Presigned inline URL for a branding/template asset (1h). */
export async function getCertAssetUrl(key: string): Promise<string | null> {
  try {
    const command = new GetObjectCommand({ Bucket: getR2Bucket(), Key: key });
    return await getSignedUrl(getR2Client(), command, { expiresIn: 3600 });
  } catch (err) {
    if (err instanceof Error && err.name === "NoSuchKey") return null;
    throw err;
  }
}

export async function deleteCertFile(fileKey: string): Promise<void> {
  await deleteObject(fileKey);
}
```

- [ ] **Step 2: Type-check the file in isolation**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep cert-storage`
Expected: no errors referencing `cert-storage.ts` (callers elsewhere may still error until A6/A8/A10 — that's fine).

- [ ] **Step 3: Commit**

```bash
git add src/utils/cert-storage.ts
git commit -m "feat(certs): rewrite R2 storage helpers for new key layout"
```

---

### Task A4: Credential code generator (pure) + check script

A collision-resistant public code and a DB-unique persistence helper.

**Files:**

- Create: `src/lib/cert-code.ts`
- Create: `scripts/check-cert-code.ts`
- Modify: `package.json` (add `"test:cert-code": "tsx scripts/check-cert-code.ts"`)
- Test: `npm run test:cert-code`

**Interfaces:**

- Produces: `generateCertCode(): string` → `LH-XXXX-XXXX` using Crockford base32 (no I, L, O, U). Deterministic format; randomness from `crypto.randomInt`.

- [ ] **Step 1: Write the pure module**

Create `src/lib/cert-code.ts`:

```ts
import { randomInt } from "crypto";

// Crockford base32 minus ambiguous glyphs (already excludes I, L, O, U).
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function block(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return s;
}

/** Public credential code, e.g. "LH-7K3D-9QX2". ~1e12 space per two blocks. */
export function generateCertCode(): string {
  return `LH-${block(4)}-${block(4)}`;
}
```

- [ ] **Step 2: Write the check script**

Create `scripts/check-cert-code.ts`:

```ts
import { generateCertCode } from "../src/lib/cert-code";

const RE = /^LH-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/;
let failed = 0;

for (let i = 0; i < 1000; i++) {
  if (!RE.test(generateCertCode())) {
    console.error(`  ✗ bad code format: ${generateCertCode()}`);
    failed++;
    break;
  }
}

const seen = new Set<string>();
let dupes = 0;
for (let i = 0; i < 100_000; i++) {
  const c = generateCertCode();
  if (seen.has(c)) dupes++;
  seen.add(c);
}
if (dupes > 5) {
  console.error(`  ✗ too many collisions in 100k samples: ${dupes}`);
  failed++;
}

if (failed) process.exit(1);
console.log(`✓ cert code format valid; ${dupes} collisions / 100k samples.`);
```

- [ ] **Step 3: Add the npm script**

In `package.json` `"scripts"`, add:

```json
    "test:cert-code": "tsx scripts/check-cert-code.ts",
```

- [ ] **Step 4: Run it**

Run: `npm run test:cert-code`
Expected: `✓ cert code format valid; 0 collisions / 100k samples.` (0–5 collisions acceptable).

- [ ] **Step 5: Commit**

```bash
git add src/lib/cert-code.ts scripts/check-cert-code.ts package.json
git commit -m "feat(certs): add credential code generator"
```

---

### Task A5: Cert generator rewrite + built-in template registry

Rewrites the generator to render a chosen built-in template with branding + QR. Ships 3 templates.

**Files:**

- Create: `src/configs/cert-templates.ts` (registry: ids, i18n label keys, draw fn refs)
- Create: `src/lib/cert-templates/classic.ts`, `modern.ts`, `elegant.ts` (draw functions)
- Rewrite: `src/lib/cert-generator.ts` (dispatch + shared helpers + `renderCertificate`)
- Create: `scripts/check-cert-generator.ts` (renders a sample PDF to scratchpad)
- Modify: `package.json` (`"test:cert-gen"`)
- Add dep: `qrcode` (+ `@types/qrcode`)
- Add fonts under `public/fonts/` (see Step 2)
- Test: `npm run test:cert-gen`

**Interfaces:**

- Consumes: `certFileKey`/`uploadCertPdf` (A3), template registry.
- Produces:
  - `CertRenderData { studentName: string; courseTitle: string; issuerName?: string | null; issuerTitle?: string | null; completionDate: Date; code: string; verifyUrl: string; language: "vi" | "en" }`
  - `CertRenderConfig { mode: "builtin" | "custom"; templateId?: string | null; accentColor?: string | null; logoBytes?: Buffer | null; signatureBytes?: Buffer | null; uploadBytes?: Buffer | null; uploadType?: "image" | "pdf" | null; anchors?: CertAnchor[] | null }`
  - `renderCertificate(config: CertRenderConfig, data: CertRenderData): Promise<Buffer>` — dispatches to builtin (A5) or custom (Task B3).
  - `CERT_TEMPLATE_IDS: readonly string[]` (from the registry) and `isValidTemplateId(id): boolean`.
  - Shared helper exports used by template draw fns and B3: `drawCenteredText`, `hexToRgb`, `loadFont`, `generateQrPng`.

- [ ] **Step 1: Install the QR dependency**

Run: `npm install qrcode && npm install -D @types/qrcode`
Expected: added to `package.json`.

- [ ] **Step 2: Add fonts**

Confirm `public/fonts/DancingScript-Bold.ttf` exists (it does — used by the demo). Add two more TTFs for body/labels if not present: a serif (e.g. `PlayfairDisplay-Bold.ttf`) and a sans (e.g. `BeVietnamPro-Regular.ttf` + `BeVietnamPro-Bold.ttf` — Be Vietnam Pro supports Vietnamese diacritics, matching the app font). Place under `public/fonts/`. If a suitable Vietnamese-capable TTF is not already in the repo, download the Be Vietnam Pro TTFs from Google Fonts and commit them. **The name line and any Vietnamese text MUST use a Vietnamese-capable font** (Dancing Script lacks full Vietnamese diacritics — use it only for Latin-safe display or fall back to Be Vietnam Pro Bold for `vi`).

- [ ] **Step 3: Write shared generator helpers + dispatch**

Rewrite `src/lib/cert-generator.ts`:

```ts
import "server-only";
import fs from "fs";
import path from "path";
import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "pdf-fontkit";
import QRCode from "qrcode";
import { drawClassic } from "./cert-templates/classic";
import { drawModern } from "./cert-templates/modern";
import { drawElegant } from "./cert-templates/elegant";

export interface CertRenderData {
  studentName: string;
  courseTitle: string;
  issuerName?: string | null;
  issuerTitle?: string | null;
  completionDate: Date;
  code: string;
  verifyUrl: string;
  language: "vi" | "en";
}

export interface CertAnchor {
  field: "studentName" | "completionDate" | "courseTitle" | "credentialId" | "qr";
  x: number; // 0..1
  y: number; // 0..1
  fontSize: number; // 0..1 (fraction of page height)
  color: string; // hex
  align: "left" | "center" | "right";
  font: "serif" | "sans" | "script";
}

export interface CertRenderConfig {
  mode: "builtin" | "custom";
  templateId?: string | null;
  accentColor?: string | null;
  logoBytes?: Buffer | null;
  signatureBytes?: Buffer | null;
  uploadBytes?: Buffer | null;
  uploadType?: "image" | "pdf" | null;
  anchors?: CertAnchor[] | null;
}

const FONT_PATHS = {
  script: path.join(process.cwd(), "public", "fonts", "DancingScript-Bold.ttf"),
  serifBold: path.join(process.cwd(), "public", "fonts", "PlayfairDisplay-Bold.ttf"),
  sans: path.join(process.cwd(), "public", "fonts", "BeVietnamPro-Regular.ttf"),
  sansBold: path.join(process.cwd(), "public", "fonts", "BeVietnamPro-Bold.ttf"),
} as const;

export type FontKey = keyof typeof FONT_PATHS;

/** Loaded, embeddable fonts for a document. */
export interface CertFonts {
  script: PDFFont;
  serifBold: PDFFont;
  sans: PDFFont;
  sansBold: PDFFont;
}

export async function embedFonts(pdf: PDFDocument): Promise<CertFonts> {
  const entries = await Promise.all(
    (Object.keys(FONT_PATHS) as FontKey[]).map(async (k) => {
      const bytes = fs.readFileSync(FONT_PATHS[k]);
      return [k, await pdf.embedFont(bytes, { subset: true })] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as CertFonts;
}

export function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const n = parseInt(
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h,
    16,
  );
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function drawCenteredText(
  page: PDFPage,
  text: string,
  opts: { cx: number; y: number; size: number; font: PDFFont; color: ReturnType<typeof rgb> },
) {
  const w = opts.font.widthOfTextAtSize(text, opts.size);
  page.drawText(text, {
    x: opts.cx - w / 2,
    y: opts.y,
    size: opts.size,
    font: opts.font,
    color: opts.color,
  });
}

/** QR PNG bytes pointing at the verify URL. */
export async function generateQrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: "png", margin: 1, width: 240, errorCorrectionLevel: "M" });
}

const BUILTIN = {
  classic: drawClassic,
  modern: drawModern,
  elegant: drawElegant,
} as const;

export const CERT_TEMPLATE_IDS = Object.keys(BUILTIN) as readonly (keyof typeof BUILTIN)[];
export function isValidTemplateId(id: string): boolean {
  return (CERT_TEMPLATE_IDS as readonly string[]).includes(id);
}

export async function renderCertificate(
  config: CertRenderConfig,
  data: CertRenderData,
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);

  if (config.mode === "custom") {
    // Implemented in Task B3.
    const { drawCustom } = await import("./cert-custom");
    const bytes = await drawCustom(pdf, config, data);
    return Buffer.from(bytes);
  }

  const templateId = (config.templateId ?? "classic") as keyof typeof BUILTIN;
  const draw = BUILTIN[templateId] ?? BUILTIN.classic;
  const fonts = await embedFonts(pdf);
  const qrPng = await generateQrPng(data.verifyUrl);
  const qrImage = await pdf.embedPng(qrPng);
  const logo = config.logoBytes ? await pdf.embedPng(await toPng(config.logoBytes)) : null;
  const signature = config.signatureBytes
    ? await pdf.embedPng(await toPng(config.signatureBytes))
    : null;

  await draw(pdf, {
    fonts,
    qrImage,
    logo,
    signature,
    accent: hexToRgb(config.accentColor || "#1e6091"),
    data,
  });

  return Buffer.from(await pdf.save());
}

// Normalize any uploaded raster (jpg/png) to PNG bytes so embedPng always works.
async function toPng(bytes: Buffer): Promise<Buffer> {
  // pdf-lib can embed jpg or png directly; to keep template draw fns simple we
  // try PNG first and fall back to re-embedding as jpg via a throwaway doc.
  return bytes; // callers pass PNG; branding upload (A8) enforces png/jpg and stores as-is
}
```

Note: the `toPng` shim keeps A5 simple — branding upload (Task A8) restricts logo/signature to PNG. If JPG support is needed, embed via `pdf.embedJpg` in the draw fn; for A-scope, PNG-only branding is acceptable and documented in the UI copy.

- [ ] **Step 4: Write the three template draw functions**

Each exports `draw<Name>(pdf, ctx)` where `ctx` is:

```ts
// shared shape (define inline in each file or a small local type)
interface DrawCtx {
  fonts: import("../cert-generator").CertFonts;
  qrImage: import("pdf-lib").PDFImage;
  logo: import("pdf-lib").PDFImage | null;
  signature: import("pdf-lib").PDFImage | null;
  accent: ReturnType<typeof import("pdf-lib").rgb>;
  data: import("../cert-generator").CertRenderData;
}
```

Create `src/lib/cert-templates/classic.ts` (landscape A4, bordered, formal). This is the reference implementation; `modern.ts` and `elegant.ts` follow the same structure with different framing/positions/accent usage:

```ts
import { PDFDocument, rgb } from "pdf-lib";
import { drawCenteredText, type CertFonts, type CertRenderData } from "../cert-generator";
import type { PDFImage } from "pdf-lib";

interface DrawCtx {
  fonts: CertFonts;
  qrImage: PDFImage;
  logo: PDFImage | null;
  signature: PDFImage | null;
  accent: ReturnType<typeof rgb>;
  data: CertRenderData;
}

const L = {
  vi: {
    heading: "CHỨNG NHẬN HOÀN THÀNH",
    intro: "Chứng nhận rằng",
    completed: "đã hoàn thành khóa học",
    on: "vào ngày",
    idLabel: "Mã chứng chỉ",
  },
  en: {
    heading: "CERTIFICATE OF COMPLETION",
    intro: "This certifies that",
    completed: "has successfully completed",
    on: "on",
    idLabel: "Credential ID",
  },
};

function formatDate(d: Date, lang: "vi" | "en"): string {
  return new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(d);
}

export async function drawClassic(pdf: PDFDocument, ctx: DrawCtx) {
  const W = 842; // A4 landscape pt
  const H = 595;
  const page = pdf.addPage([W, H]);
  const t = L[ctx.data.language];
  const ink = rgb(0.13, 0.13, 0.15);
  const muted = rgb(0.42, 0.44, 0.48);

  // Outer + inner border in accent.
  page.drawRectangle({
    x: 24,
    y: 24,
    width: W - 48,
    height: H - 48,
    borderColor: ctx.accent,
    borderWidth: 3,
  });
  page.drawRectangle({
    x: 34,
    y: 34,
    width: W - 68,
    height: H - 68,
    borderColor: ctx.accent,
    borderWidth: 1,
  });

  // Logo (top center) if provided.
  if (ctx.logo) {
    const lw = 90;
    const scale = lw / ctx.logo.width;
    page.drawImage(ctx.logo, {
      x: W / 2 - lw / 2,
      y: H - 130,
      width: lw,
      height: ctx.logo.height * scale,
    });
  }

  drawCenteredText(page, t.heading, {
    cx: W / 2,
    y: H - 175,
    size: 30,
    font: ctx.fonts.serifBold,
    color: ctx.accent,
  });
  drawCenteredText(page, t.intro, {
    cx: W / 2,
    y: H - 215,
    size: 14,
    font: ctx.fonts.sans,
    color: muted,
  });

  // Recipient name — script font, large.
  drawCenteredText(page, ctx.data.studentName, {
    cx: W / 2,
    y: H - 275,
    size: 46,
    font: ctx.fonts.script,
    color: ink,
  });

  drawCenteredText(page, t.completed, {
    cx: W / 2,
    y: H - 315,
    size: 14,
    font: ctx.fonts.sans,
    color: muted,
  });
  drawCenteredText(page, ctx.data.courseTitle, {
    cx: W / 2,
    y: H - 350,
    size: 22,
    font: ctx.fonts.sansBold,
    color: ink,
  });
  drawCenteredText(page, `${t.on} ${formatDate(ctx.data.completionDate, ctx.data.language)}`, {
    cx: W / 2,
    y: H - 385,
    size: 13,
    font: ctx.fonts.sans,
    color: muted,
  });

  // Signature block (bottom left).
  if (ctx.signature) {
    const sw = 130;
    const scale = sw / ctx.signature.width;
    page.drawImage(ctx.signature, {
      x: 90,
      y: 95,
      width: sw,
      height: ctx.signature.height * scale,
    });
  }
  page.drawLine({ start: { x: 90, y: 90 }, end: { x: 260, y: 90 }, color: muted, thickness: 1 });
  if (ctx.data.issuerName) {
    page.drawText(ctx.data.issuerName, {
      x: 90,
      y: 74,
      size: 12,
      font: ctx.fonts.sansBold,
      color: ink,
    });
  }
  if (ctx.data.issuerTitle) {
    page.drawText(ctx.data.issuerTitle, {
      x: 90,
      y: 58,
      size: 10,
      font: ctx.fonts.sans,
      color: muted,
    });
  }

  // QR + credential id (bottom right).
  const qs = 78;
  page.drawImage(ctx.qrImage, { x: W - 90 - qs, y: 60, width: qs, height: qs });
  drawCenteredText(page, `${t.idLabel}: ${ctx.data.code}`, {
    cx: W - 90 - qs / 2,
    y: 48,
    size: 8,
    font: ctx.fonts.sans,
    color: muted,
  });
}
```

Create `src/lib/cert-templates/modern.ts` and `src/lib/cert-templates/elegant.ts` with the same `DrawCtx` type and export names `drawModern` / `drawElegant`. Vary: **modern** = left accent side-bar, sans headings, name in `sansBold` (not script), QR top-right; **elegant** = thin double hairline frame, centered serif everything, gold-ish default accent, ornamental divider line under the name. Keep the same fields (heading/name/course/date/signature/QR/code) and the same `L[vi|en]` label object so both languages render.

- [ ] **Step 5: Write the render check script**

Create `scripts/check-cert-generator.ts`:

```ts
import fs from "fs";
import path from "path";
import { renderCertificate, CERT_TEMPLATE_IDS } from "../src/lib/cert-generator";

const outDir = process.env.SCRATCH || ".";
async function main() {
  for (const id of CERT_TEMPLATE_IDS) {
    const pdf = await renderCertificate(
      {
        mode: "builtin",
        templateId: id,
        accentColor: "#1e6091",
        logoBytes: null,
        signatureBytes: null,
      },
      {
        studentName: "Nguyễn Văn A",
        courseTitle: "Lập trình Web cơ bản",
        issuerName: "Little House",
        issuerTitle: "Giảng viên",
        completionDate: new Date("2026-07-03"),
        code: "LH-7K3D-9QX2",
        verifyUrl: "https://example.com/verify/LH-7K3D-9QX2",
        language: "vi",
      },
    );
    if (pdf.length < 2000) throw new Error(`${id}: PDF suspiciously small (${pdf.length} bytes)`);
    if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error(`${id}: not a PDF`);
    fs.writeFileSync(path.join(outDir, `cert-${id}.pdf`), pdf);
    console.log(`  ✓ ${id}: ${pdf.length} bytes`);
  }
  console.log("✓ all built-in templates render");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 6: Add the npm script and run it**

Add to `package.json` scripts: `"test:cert-gen": "tsx scripts/check-cert-generator.ts",`

Run: `SCRATCH="C:/Users/lcdkhoa/AppData/Local/Temp/claude/D--personal-repo-littlehouse-project/4dc86b85-575a-43a2-9708-01dd65f52534/scratchpad" npm run test:cert-gen`
Expected: `✓ classic/modern/elegant render` and 3 PDFs written to scratchpad. **Open each PDF and visually confirm** name, course, date, QR, and diacritics render correctly.

- [ ] **Step 7: Commit**

```bash
git add src/configs/cert-templates.ts src/lib/cert-generator.ts src/lib/cert-templates scripts/check-cert-generator.ts package.json package-lock.json public/fonts
git commit -m "feat(certs): rewrite generator with 3 built-in templates + QR"
```

Note: create `src/configs/cert-templates.ts` in this task as the UI-facing registry (id + i18n label key + thumbnail path) consumed by Task A9:

```ts
/** UI metadata for built-in cert templates. Draw logic lives in src/lib/cert-templates/. */
export const CERT_TEMPLATES = [
  { id: "classic", labelKey: "certs.template.classic", thumb: "/images/certs/thumb-classic.svg" },
  { id: "modern", labelKey: "certs.template.modern", thumb: "/images/certs/thumb-modern.svg" },
  { id: "elegant", labelKey: "certs.template.elegant", thumb: "/images/certs/thumb-elegant.svg" },
] as const;
export type CertTemplateId = (typeof CERT_TEMPLATES)[number]["id"];
```

Add lightweight SVG thumbnails at `public/images/certs/thumb-*.svg` (simple accent-framed rectangles with placeholder lines — representative previews, ~1KB each).

---

### Task A6: Cert service rewrite + tier-boolean accessor

Rewrites `checkAndIssueCert` to gate on config + owner Ultra, snapshot, render, persist a `Certificate`, and notify.

**Files:**

- Modify: `src/lib/entitlements.ts` (add `hasFeatureForTier`)
- Rewrite: `src/lib/cert-service.ts`
- Test: `npm run build` (callers in `progress`/`quiz/submit` routes already call `checkAndIssueCert` with the same signature) + manual completion flow (Task A-final verification)

**Interfaces:**

- Consumes: `renderCertificate`/`CertRenderData` (A5), `uploadCertPdf`/`certFileKey` (A3), `generateCertCode` (A4), `effectiveTier` (`src/lib/subscription-core`), `getCatalog`+`hasFeature` core.
- Produces:
  - `hasFeatureForTier(tier: string | null | undefined, featureKey: string): Promise<boolean>` in `entitlements.ts`.
  - `checkAndIssueCert(userId: string, courseId: string): Promise<void>` — same signature as today (callers unchanged).

- [ ] **Step 1: Add the boolean tier accessor**

In `src/lib/entitlements.ts`, after `getLimitForTier`, add:

```ts
/** Boolean value resolved from a tier string directly (no request; e.g. owner-tier gates). */
export async function hasFeatureForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<boolean> {
  const { catalog } = await getCatalog();
  return hasFeature(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
}
```

- [ ] **Step 2: Rewrite the cert service**

Replace `src/lib/cert-service.ts`:

```ts
import "server-only";
import { FEATURES } from "@/configs/features";
import { generateCertCode } from "./cert-code";
import { renderCertificate, type CertRenderData } from "./cert-generator";
import { hasFeatureForTier } from "./entitlements";
import { createTransactionalNotification } from "./notifications";
import { prisma } from "./prisma";
import { effectiveTier } from "./subscription-core";
import { getCertAssetUrl } from "@/utils/cert-storage";
import { uploadCertPdf } from "@/utils/cert-storage";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || "";

async function isCourseComplete(userId: string, courseId: string): Promise<boolean> {
  const requiredTotal = await prisma.lesson.count({
    where: { module: { courseId }, optional: false },
  });
  if (requiredTotal === 0) return false;
  const completedCount = await prisma.lessonProgress.count({
    where: { userId, status: "COMPLETED", lesson: { optional: false, module: { courseId } } },
  });
  return completedCount >= requiredTotal;
}

/** Fetch remote asset bytes (branding logo/signature) for rendering, or null. */
async function fetchAsset(key: string | null): Promise<Buffer | null> {
  if (!key) return null;
  const url = await getCertAssetUrl(key);
  if (!url) return null;
  const res = await fetch(url);
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

export async function checkAndIssueCert(userId: string, courseId: string): Promise<void> {
  try {
    // 1. Idempotent: already issued?
    const existing = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });
    if (existing) return;

    // 2. Config present + enabled?
    const config = await prisma.courseCertConfig.findUnique({ where: { courseId } });
    if (!config || !config.enabled) return;

    // 3. Owner still entitled (Ultra)?
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { title: true, owner: { select: { tier: true, tierExpiresAt: true } } },
    });
    if (!course) return;
    const ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
    if (!(await hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE))) return;

    // 4. 100% complete?
    if (!(await isCourseComplete(userId, courseId))) return;

    // 5. Snapshot data.
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true } });
    const studentName = user?.name?.trim() || "Học viên";
    const courseTitle = course.title?.trim() || "Khóa học";
    const language = config.language === "en" ? "en" : "vi";

    // 6. Unique code (retry on collision).
    let code = generateCertCode();
    for (let i = 0; i < 5; i++) {
      const clash = await prisma.certificate.findUnique({ where: { code }, select: { id: true } });
      if (!clash) break;
      code = generateCertCode();
    }

    const renderData: CertRenderData = {
      studentName,
      courseTitle,
      issuerName: config.issuerName,
      issuerTitle: config.issuerTitle,
      completionDate: new Date(),
      code,
      verifyUrl: `${APP_URL}/verify/${code}`,
      language,
    };

    const [logoBytes, signatureBytes] = await Promise.all([
      fetchAsset(config.logoKey),
      fetchAsset(config.signatureKey),
    ]);

    // 7. Render PDF.
    const pdf = await renderCertificate(
      {
        mode: config.mode === "custom" ? "custom" : "builtin",
        templateId: config.templateId,
        accentColor: config.accentColor,
        logoBytes,
        signatureBytes,
        uploadType: config.uploadType as "image" | "pdf" | null,
        anchors:
          (config.anchors as unknown as CertRenderData["language"] extends never ? never : never) ??
          null,
      },
      renderData,
    );

    // 8. Create the row first (need the id for the file key), then upload + patch.
    const cert = await prisma.certificate.create({
      data: {
        code,
        userId,
        courseId,
        studentName,
        courseTitle,
        issuerName: config.issuerName,
        language,
        fileKey: "", // set after upload
      },
      select: { id: true },
    });
    const fileKey = await uploadCertPdf(cert.id, pdf);
    await prisma.certificate.update({ where: { id: cert.id }, data: { fileKey } });

    // 9. Notify the learner.
    await createTransactionalNotification({
      userId,
      title: "🎓 Chứng chỉ của bạn đã sẵn sàng!",
      body: `Chúc mừng! Bạn đã hoàn thành khóa học "${courseTitle}". Nhấn vào đây để tải chứng chỉ.`,
      ctaUrl: `/my-learning/certificates`,
      icon: "EmojiEvents",
      data: { courseId, code },
    });
  } catch (err) {
    console.error("[cert-service] Failed to issue certificate:", err);
  }
}
```

Note: the `anchors` line above is a placeholder cast to satisfy A-scope where custom mode is unused; **replace it in Task B3** with `anchors: (config.anchors as unknown as CertAnchor[] | null)` and import `CertAnchor`. For Phase A, since no config uses `mode: "custom"`, simplify this line to `anchors: null,` and remove the confusing cast.

- [ ] **Step 3: Fix the anchors line for Phase A**

Set that field to `anchors: null,` (custom mode ships in Phase B). Also drop the `uploadBytes` field (not needed in A).

- [ ] **Step 4: Build**

Run: `npm run build`
Expected: `src/lib/cert-service.ts` compiles. `progress/route.ts` and `quiz/submit/route.ts` still compile (unchanged signature). Remaining failures should only be in `account/certs`, `account/courses`, `CertificatesSection` (fixed in A10).

- [ ] **Step 5: Commit**

```bash
git add src/lib/entitlements.ts src/lib/cert-service.ts
git commit -m "feat(certs): issue Certificate rows gated on owner Ultra tier"
```

---

### Task A7: Validation schemas

Zod schemas for the config write and the revoke request.

**Files:**

- Modify: `src/lib/validation.ts`
- Test: type-check via `npm run build` (consumed in A8/A12)

**Interfaces:**

- Produces: `certConfigSchema` (partial-friendly for PUT), `certRevokeRequestSchema`.

- [ ] **Step 1: Add the schemas**

Append to `src/lib/validation.ts`:

```ts
// ─── Certificates ─────────────────────────────────────────────────────────────
const hexColor = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "must be a hex color");

export const CERT_LANGS = ["vi", "en"] as const;
export const CERT_MODES = ["builtin", "custom"] as const;

// PUT /api/courses/[id]/certificate. All optional so the client can patch.
export const certConfigSchema = z
  .object({
    enabled: z.boolean(),
    language: z.enum(CERT_LANGS),
    mode: z.enum(CERT_MODES),
    templateId: z.string().trim().min(1).nullable(),
    accentColor: hexColor.nullable(),
    logoKey: z.string().trim().min(1).nullable(),
    signatureKey: z.string().trim().min(1).nullable(),
    issuerName: z.string().trim().max(120).nullable(),
    issuerTitle: z.string().trim().max(120).nullable(),
    // Phase B (accepted but unused until B ships):
    uploadKey: z.string().trim().min(1).nullable(),
    uploadType: z.enum(["image", "pdf"]).nullable(),
    anchors: z
      .array(
        z.object({
          field: z.enum(["studentName", "completionDate", "courseTitle", "credentialId", "qr"]),
          x: z.number().min(0).max(1),
          y: z.number().min(0).max(1),
          fontSize: z.number().min(0).max(1),
          color: hexColor,
          align: z.enum(["left", "center", "right"]),
          font: z.enum(["serif", "sans", "script"]),
        }),
      )
      .nullable(),
  })
  .partial();

export const certRevokeRequestSchema = z.object({
  certificateId: z.string().trim().min(1),
  reason: z.string().trim().min(3).max(1000),
});

export const certRevokeResolveSchema = z.object({
  action: z.enum(["approve", "reject"]),
});
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/validation.ts
git commit -m "feat(certs): add cert config + revoke validation schemas"
```

---

### Task A8: Cert config API (GET/PUT/preview/branding upload)

Teacher endpoints for reading/saving config, a preview render, and branding uploads.

**Files:**

- Create: `src/app/api/courses/[id]/certificate/route.ts` (GET, PUT)
- Create: `src/app/api/courses/[id]/certificate/preview/route.ts` (GET)
- Create: `src/app/api/courses/[id]/certificate/upload/route.ts` (POST)
- Create: `src/lib/cert-config.ts` (owner lookup + gate helper, DRY across routes)
- Test: `npm run build` + manual curl (Step 6)

**Interfaces:**

- Consumes: `certConfigSchema` (A7), `renderCertificate` (A5), storage (A3), `requireFeature`/`hasFeatureForTier`.
- Produces: `requireCertOwner(req, courseId): Promise<{ user: AuthUser; ownerId: string }>` — 404 if course missing, throws `AuthError`/`FeatureError` if not owner or not Ultra.

- [ ] **Step 1: Owner+gate helper**

Create `src/lib/cert-config.ts`:

```ts
import "server-only";
import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { AuthError, requireAuth, type AuthUser } from "./auth";
import { FeatureError } from "./entitlements-core";
import { hasFeatureForTier } from "./entitlements";
import { effectiveTier } from "./subscription-core";
import { prisma } from "./prisma";

/** Ensures the caller owns the course (or is admin) AND is Ultra-entitled. */
export async function requireCertOwner(
  req: NextRequest,
  courseId: string,
): Promise<{ user: AuthUser; ownerId: string | null }> {
  const user = await requireAuth(req);
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { ownerId: true, owner: { select: { tier: true, tierExpiresAt: true } } },
  });
  if (!course) throw new AuthError(403, "Course not found");
  const isOwner = course.ownerId === user.id;
  if (!isOwner && user.role !== "admin")
    throw new AuthError(403, "You can only modify your own content");

  if (user.role !== "admin") {
    const tier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
    if (!(await hasFeatureForTier(tier, FEATURES.COURSE_CERTIFICATE))) {
      throw new FeatureError(FEATURES.COURSE_CERTIFICATE, { key: "ultra", name: "Gói Cao Cấp" });
    }
  }
  return { user, ownerId: course.ownerId };
}
```

- [ ] **Step 2: GET/PUT config route**

Create `src/app/api/courses/[id]/certificate/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { prisma } from "@/lib/prisma";
import { certConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const config = await prisma.courseCertConfig.findUnique({ where: { courseId } });
    return jsonOk(config);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate");
  }
}

export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const data = certConfigSchema.parse(await req.json());
    const saved = await prisma.courseCertConfig.upsert({
      where: { courseId },
      update: data,
      create: { courseId, ...data },
    });
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/certificate");
  }
}
```

- [ ] **Step 3: Preview route**

Create `src/app/api/courses/[id]/certificate/preview/route.ts` — renders a sample PDF with dummy learner data using the _submitted_ config (so the teacher previews unsaved edits). Returns the PDF bytes directly (`application/pdf`, inline).

```ts
import type { NextRequest } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { renderCertificate, type CertRenderData } from "@/lib/cert-generator";
import { getCertAssetUrl } from "@/utils/cert-storage";
import { certConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function fetchAsset(key: string | null | undefined): Promise<Buffer | null> {
  if (!key) return null;
  const url = await getCertAssetUrl(key);
  if (!url) return null;
  const res = await fetch(url);
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const c = certConfigSchema.parse(await req.json());
    const language = c.language === "en" ? "en" : "vi";
    const [logoBytes, signatureBytes] = await Promise.all([
      fetchAsset(c.logoKey),
      fetchAsset(c.signatureKey),
    ]);
    const data: CertRenderData = {
      studentName: language === "en" ? "Jane Doe" : "Nguyễn Văn A",
      courseTitle: language === "en" ? "Sample Course Title" : "Tên khóa học mẫu",
      issuerName: c.issuerName ?? null,
      issuerTitle: c.issuerTitle ?? null,
      completionDate: new Date(),
      code: "LH-XXXX-XXXX",
      verifyUrl: `${process.env.NEXT_PUBLIC_APP_URL || ""}/verify/LH-XXXX-XXXX`,
      language,
    };
    const pdf = await renderCertificate(
      {
        mode: c.mode === "custom" ? "custom" : "builtin",
        templateId: c.templateId ?? "classic",
        accentColor: c.accentColor ?? "#1e6091",
        logoBytes,
        signatureBytes,
        anchors: null,
      },
      data,
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": "inline; filename=preview.pdf",
      },
    });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/preview");
  }
}
```

(Use POST so the unsaved config travels in the body. The teacher UI calls this and shows the PDF in an `<iframe>` / object URL.)

- [ ] **Step 4: Branding upload route**

Create `src/app/api/courses/[id]/certificate/upload/route.ts` — accepts a `multipart/form-data` file + a `kind` field (`logo`|`signature`), restricts to PNG (A-scope), stores under `brandingKey`, returns the key.

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { brandingKey, uploadCertAsset } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const form = await req.formData();
    const file = form.get("file");
    const kind = form.get("kind");
    if (!(file instanceof File)) return jsonError(400, "Missing file");
    if (kind !== "logo" && kind !== "signature") return jsonError(400, "Invalid kind");
    if (file.type !== "image/png") return jsonError(400, "Only PNG images are allowed");
    if (file.size > MAX_BYTES) return jsonError(400, "File too large (max 2MB)");
    const key = brandingKey(courseId, kind, "png");
    await uploadCertAsset(key, Buffer.from(await file.arrayBuffer()), "image/png");
    return jsonOk({ key });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/upload");
  }
}
```

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: all four new files compile.

- [ ] **Step 6: Manual smoke test**

With the dev server (`npm run dev`) and an Ultra teacher session, from the browser devtools or a REST client:

- `PUT /api/courses/<id>/certificate` with `{ "enabled": true, "mode": "builtin", "templateId": "classic", "language": "vi", "accentColor": "#1e6091", "issuerName": "Little House" }` → 200, returns the saved config.
- `POST /api/courses/<id>/certificate/preview` with the same body → a PDF opens.
- As a `free`/`premium` teacher → both return 403 (FeatureError).

- [ ] **Step 7: Commit**

```bash
git add src/lib/cert-config.ts src/app/api/courses/[id]/certificate
git commit -m "feat(certs): cert config API (get/put/preview/upload)"
```

---

### Task A9: Teacher Course Settings — certificate section (built-in)

A gated certificate panel inside the course editor: template picker, branding, language, live preview, enable toggle.

**Files:**

- Create: `src/app/teach/components/CertificateSettings.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx` (mount the panel; pass `courseId`)
- Modify: `src/i18n/messages/vi.ts` + `en.ts` (add `certs.*` keys)
- Test: manual in the editor (Step 5)

**Interfaces:**

- Consumes: `/api/courses/[id]/certificate` (GET/PUT), `/preview`, `/upload` (A8); `CERT_TEMPLATES` (A5); `useFeature(FEATURES.COURSE_CERTIFICATE)` from `EntitlementProvider`; `ModernPremiumFeature` (`src/components/ModernPremiumFeature/`).
- Produces: `<CertificateSettings courseId={string} />`.

- [ ] **Step 1: Add i18n keys**

Add a `certs` group to both `src/i18n/messages/vi.ts` and `en.ts`. Keys (vi shown; mirror in en):

```ts
certs: {
  sectionTitle: "Chứng chỉ hoàn thành",
  sectionDesc: "Tự động cấp chứng chỉ cho học viên khi hoàn thành 100% khóa học.",
  enable: "Cấp chứng chỉ cho khóa học này",
  language: "Ngôn ngữ chứng chỉ",
  template: { classic: "Cổ điển", modern: "Hiện đại", elegant: "Trang nhã" },
  templatePick: "Chọn mẫu",
  issuerName: "Tên đơn vị / người cấp",
  issuerTitle: "Chức danh",
  accentColor: "Màu nhấn",
  logo: "Logo (PNG)",
  signature: "Chữ ký (PNG)",
  preview: "Xem trước",
  save: "Lưu cấu hình",
  saved: "Đã lưu",
  lockedTitle: "Nâng cấp để cấp chứng chỉ",
  lockedBody: "Tính năng cấp chứng chỉ có trong gói Cao Cấp.",
  issued: "Chứng chỉ đã cấp",
  requestRevoke: "Yêu cầu thu hồi",
  revokeReason: "Lý do thu hồi",
  revoked: "Đã thu hồi",
}
```

- [ ] **Step 2: Build the panel component**

Create `src/app/teach/components/CertificateSettings.tsx` — a client component. Structure (show the wiring; MUI form controls follow existing editor patterns):

```tsx
"use client";
import { useEffect, useState } from "react";
import { Box, Button, MenuItem, Stack, Switch, TextField, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useFeature } from "@/contexts/EntitlementProvider"; // adjust import to actual provider export
import { FEATURES } from "@/configs/features";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import { CERT_TEMPLATES } from "@/configs/cert-templates";

interface CertConfig {
  enabled: boolean;
  language: "vi" | "en";
  mode: "builtin" | "custom";
  templateId: string | null;
  accentColor: string | null;
  logoKey: string | null;
  signatureKey: string | null;
  issuerName: string | null;
  issuerTitle: string | null;
}

const DEFAULTS: CertConfig = {
  enabled: false,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "#1e6091",
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
};

export default function CertificateSettings({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const canUse = useFeature(FEATURES.COURSE_CERTIFICATE);
  const [cfg, setCfg] = useState<CertConfig>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/courses/${courseId}/certificate`)
      .then((r) => r.json())
      .then((j) => {
        if (j.data) setCfg({ ...DEFAULTS, ...j.data });
      });
  }, [courseId]);

  const patch = (p: Partial<CertConfig>) => setCfg((c) => ({ ...c, ...p }));

  async function save() {
    setSaving(true);
    try {
      await fetch(`/api/courses/${courseId}/certificate`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
    } finally {
      setSaving(false);
    }
  }

  async function preview() {
    const res = await fetch(`/api/courses/${courseId}/certificate/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cfg),
    });
    const blob = await res.blob();
    setPreviewUrl(URL.createObjectURL(blob));
  }

  async function uploadAsset(kind: "logo" | "signature", file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind);
    const res = await fetch(`/api/courses/${courseId}/certificate/upload`, {
      method: "POST",
      body: fd,
    });
    const j = await res.json();
    if (j.data?.key)
      patch(kind === "logo" ? { logoKey: j.data.key } : { signatureKey: j.data.key });
  }

  if (!canUse) {
    return (
      <ModernPremiumFeature
        title={t("certs.lockedTitle")}
        description={t("certs.lockedBody")}
        requiredPlanKey="ultra"
      />
    );
  }

  return (
    <Stack spacing={2}>
      <Typography variant="h6">{t("certs.sectionTitle")}</Typography>
      <Typography variant="body2" color="text.secondary">
        {t("certs.sectionDesc")}
      </Typography>

      <Stack direction="row" alignItems="center" spacing={1}>
        <Switch checked={cfg.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
        <Typography>{t("certs.enable")}</Typography>
      </Stack>

      {/* template picker (thumbnails from CERT_TEMPLATES), language select, issuer fields,
          accent color <input type="color">, logo/signature file inputs (accept image/png). */}
      <TextField
        select
        label={t("certs.language")}
        value={cfg.language}
        onChange={(e) => patch({ language: e.target.value as "vi" | "en" })}
      >
        <MenuItem value="vi">Tiếng Việt</MenuItem>
        <MenuItem value="en">English</MenuItem>
      </TextField>

      {/* ...template thumbnails mapping CERT_TEMPLATES → clickable cards setting templateId... */}

      <Stack direction="row" spacing={2}>
        <Button variant="outlined" onClick={preview}>
          {t("certs.preview")}
        </Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {t("certs.save")}
        </Button>
      </Stack>

      {previewUrl && (
        <Box component="iframe" src={previewUrl} sx={{ width: "100%", height: 460, border: 0 }} />
      )}
    </Stack>
  );
}
```

Fill in the template picker (map `CERT_TEMPLATES` to selectable cards showing `thumb` and `t(labelKey)`), the issuer `TextField`s, the accent color input, and the logo/signature upload buttons per the handlers above. Use MUI + `sx` (no system props — MUI 9). Confirm the actual `useFeature` import path from `EntitlementProvider` and `ModernPremiumFeature`'s real prop names before wiring (read those files first).

- [ ] **Step 3: Mount it in the editor**

In `src/app/teach/components/CourseEditor.tsx`, add a "Chứng chỉ" tab/section that renders `<CertificateSettings courseId={course.id} />`. Match the editor's existing tab/section pattern (read the file first to follow it).

- [ ] **Step 4: Build + lint**

Run: `npm run lint && npm run build`
Expected: green.

- [ ] **Step 5: Manual verification**

As an Ultra teacher: open a course editor → Certificate tab → pick a template, set issuer + accent, upload a PNG logo, click Preview (PDF renders in the iframe), enable + Save. Reload → config persists. As a free/premium teacher → the panel shows the `ModernPremiumFeature` upsell.

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/CertificateSettings.tsx src/app/teach/components/CourseEditor.tsx src/i18n/messages
git commit -m "feat(certs): teacher certificate settings panel (built-in)"
```

---

### Task A10: Learner download + Certificates UI (Certificate table)

Repoints the learner-facing surfaces from `Enrollment.certUrl` to the `Certificate` table; blocks revoked downloads.

**Files:**

- Rewrite: `src/app/api/account/certs/[courseId]/route.ts`
- Modify: `src/app/api/account/courses/route.ts`
- Modify: `src/components/Auth/CertificatesSection.tsx`
- Test: `npm run build` + manual (Step 4)

**Interfaces:**

- Consumes: `getCertDownloadUrl` (A3), `Certificate` model.
- Produces: `/api/account/courses` items now carry `{ code, issuedAt, revoked }` instead of `certUrl`/`certIssuedAt`; `/api/account/certs/[courseId]` returns a presigned URL from `Certificate.fileKey` (410 if revoked, 404 if none).

- [ ] **Step 1: Rewrite the download route**

Replace `src/app/api/account/certs/[courseId]/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCertDownloadUrl } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ courseId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { courseId } = await params;
    const user = await requireAuth(req);
    const cert = await prisma.certificate.findUnique({
      where: { userId_courseId: { userId: user.id, courseId } },
      select: { code: true, fileKey: true, issuedAt: true, revoked: true },
    });
    if (!cert) return jsonError(404, "Certificate not yet issued");
    if (cert.revoked) return jsonError(410, "Certificate has been revoked");
    const url = await getCertDownloadUrl(cert.fileKey, `certificate-${cert.code}.pdf`);
    if (!url) return jsonError(404, "Certificate file not found");
    return jsonOk({ url, issuedAt: cert.issuedAt, code: cert.code });
  } catch (error) {
    return handleApiError(error, "GET /api/account/certs/[courseId]");
  }
}
```

- [ ] **Step 2: Update the enrolled-courses route**

In `src/app/api/account/courses/route.ts`, replace the `certUrl`/`certIssuedAt` selection with a `Certificate` lookup. Change the query to include the user's certificates and map them:

```ts
const [enrollments, certs] = await Promise.all([
  prisma.enrollment.findMany({
    where: { userId: authUser.id },
    select: {
      enrolledAt: true,
      course: { select: { id: true, title: true, slug: true, coverImage: true, excerpt: true } },
    },
    orderBy: { enrolledAt: "desc" },
  }),
  prisma.certificate.findMany({
    where: { userId: authUser.id },
    select: { courseId: true, code: true, issuedAt: true, revoked: true },
  }),
]);
const certByCourse = new Map(certs.map((c) => [c.courseId, c]));
const courses = enrollments.map((e) => {
  const cert = certByCourse.get(e.course.id);
  return {
    ...e.course,
    enrolledAt: e.enrolledAt,
    code: cert && !cert.revoked ? cert.code : null,
    issuedAt: cert && !cert.revoked ? cert.issuedAt : null,
    revoked: cert?.revoked ?? false,
  };
});
return jsonOk(courses);
```

- [ ] **Step 3: Update `CertificatesSection`**

In `src/components/Auth/CertificatesSection.tsx`:

- Change the `EnrolledCourse` interface: replace `certUrl: string | null` / `certIssuedAt: string | null` with `code: string | null`, `issuedAt: string | null`, `revoked: boolean`.
- `earned = courses.filter((c) => c.code !== null)`; `inProgress = courses.filter((c) => c.code === null)`.
- Use `course.issuedAt` for the issued date.
- Add a "verify" link next to Download: `<Button href={`/verify/${course.code}`} target="_blank">…</Button>` (use `t("certs.verify")` — add that key).
- Keep the existing download handler (it already reads `json.data.url`).

- [ ] **Step 4: Build + manual**

Run: `npm run build` → green (all A2 breakages now resolved).
Manual: complete a cert-enabled course as a learner → notification arrives → My Learning → Certificates shows the earned cert → Download opens the PDF → the verify link opens `/verify/<code>` (A11).

- [ ] **Step 5: Commit**

```bash
git add src/app/api/account src/components/Auth/CertificatesSection.tsx src/i18n/messages
git commit -m "feat(certs): source learner certificates from Certificate table"
```

---

### Task A11: Public verification page

Public `/verify/<code>` page showing validity, recipient, course, issue date, issuer, preview, and revoked state.

**Files:**

- Create: `src/app/verify/[code]/page.tsx`
- Create: `src/app/api/verify/[code]/preview/route.ts` (public presigned preview URL) — optional; the page can also render a static "valid" card without the PDF preview to avoid leaking a downloadable file publicly.
- Modify: `src/i18n/messages/*` (`verify.*` keys)
- Test: manual (Step 3)

**Interfaces:**

- Consumes: `Certificate` model (public read).
- Produces: a server-rendered public page. Reads by `code`; shows `revoked` prominently. Does **not** require auth.

Design decision: to avoid exposing a public download of the PDF, the verify page shows the **metadata card** (name, course, date, issuer, status) — the authoritative proof — not the downloadable file. This is standard (Credly-style). No preview route is needed; skip the optional API file.

- [ ] **Step 1: Build the page**

Create `src/app/verify/[code]/page.tsx`:

```tsx
import type { Metadata } from "next";
import { Box, Chip, Container, Paper, Stack, Typography } from "@mui/material";
import VerifiedOutlinedIcon from "@mui/icons-material/VerifiedOutlined";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  return { title: `Xác thực chứng chỉ ${code}` };
}

export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const cert = await prisma.certificate.findUnique({
    where: { code },
    select: {
      studentName: true,
      courseTitle: true,
      issuerName: true,
      issuedAt: true,
      revoked: true,
      language: true,
    },
  });

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <Paper
        elevation={0}
        sx={{ p: 4, borderRadius: "16px", border: "1px solid", borderColor: "divider" }}
      >
        {!cert ? (
          <Stack alignItems="center" spacing={1}>
            <BlockOutlinedIcon color="error" sx={{ fontSize: 48 }} />
            <Typography variant="h6">Không tìm thấy chứng chỉ</Typography>
            <Typography variant="body2" color="text.secondary">
              Mã: {code}
            </Typography>
          </Stack>
        ) : cert.revoked ? (
          <Stack alignItems="center" spacing={1}>
            <BlockOutlinedIcon color="error" sx={{ fontSize: 48 }} />
            <Chip color="error" label="Đã thu hồi" />
            <Typography variant="h6">{cert.studentName}</Typography>
            <Typography color="text.secondary">{cert.courseTitle}</Typography>
          </Stack>
        ) : (
          <Stack alignItems="center" spacing={1.5}>
            <VerifiedOutlinedIcon color="success" sx={{ fontSize: 48 }} />
            <Chip color="success" label="Hợp lệ" />
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              {cert.studentName}
            </Typography>
            <Typography>{cert.courseTitle}</Typography>
            <Box sx={{ textAlign: "center" }}>
              <Typography variant="body2" color="text.secondary">
                Cấp ngày{" "}
                {new Intl.DateTimeFormat("vi-VN", { dateStyle: "long" }).format(cert.issuedAt)}
              </Typography>
              {cert.issuerName && (
                <Typography variant="body2" color="text.secondary">
                  Bởi {cert.issuerName}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary">
                Mã: {code}
              </Typography>
            </Box>
          </Stack>
        )}
      </Paper>
    </Container>
  );
}
```

Move the hardcoded Vietnamese strings above into `verify.*` i18n keys and resolve them with the locale (this page is a server component — use the server locale default; if the app resolves locale only client-side, wrap the labels in a small `"use client"` presentational child that uses `useTranslation`, mirroring how other public pages localize). Confirm the app's server-side localization approach before finalizing.

- [ ] **Step 2: Build**

Run: `npm run build`
Expected: green; `/verify/[code]` is in the route list.

- [ ] **Step 3: Manual verification**

Visit `/verify/<code>` for an issued cert → "Hợp lệ" card with name/course/date. Visit a bogus code → "Không tìm thấy". (Revoked state verified in A12.)

- [ ] **Step 4: Commit**

```bash
git add src/app/verify src/i18n/messages
git commit -m "feat(certs): public certificate verification page"
```

---

### Task A12: Revocation — teacher request + admin resolve

Teacher requests revocation (email + notify admins + queue row); admin approves/rejects with audit logging.

**Files:**

- Create: `src/app/api/courses/[id]/certificate/revoke-request/route.ts` (POST)
- Create: `src/app/api/admin/certificates/[code]/revoke/route.ts` (PATCH)
- Create: `src/app/api/courses/[id]/certificate/issued/route.ts` (GET — list issued certs for the teacher's course)
- Create: `src/app/admin/certificates/page.tsx` + a client list component (pending queue)
- Modify: `src/app/teach/components/CertificateSettings.tsx` (issued list + request button)
- Modify: `src/i18n/messages/*`
- Test: `npm run build` + manual (Step 6)

**Interfaces:**

- Consumes: `sendEmail` (`src/lib/email`), `createTransactionalNotification`, `requireAdmin`, `requireCertOwner`, `certRevokeRequestSchema`/`certRevokeResolveSchema` (A7), `AdminAuditLog`.
- Produces: teacher can create `CertRevocationRequest`; admin flips `Certificate.revoked` and resolves the request.

- [ ] **Step 1: Issued-list route (teacher)**

Create `src/app/api/courses/[id]/certificate/issued/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const certs = await prisma.certificate.findMany({
      where: { courseId },
      orderBy: { issuedAt: "desc" },
      select: {
        id: true,
        code: true,
        studentName: true,
        issuedAt: true,
        revoked: true,
        revocationRequests: { where: { status: "pending" }, select: { id: true } },
      },
    });
    return jsonOk(
      certs.map((c) => ({
        id: c.id,
        code: c.code,
        studentName: c.studentName,
        issuedAt: c.issuedAt,
        revoked: c.revoked,
        requestPending: c.revocationRequests.length > 0,
      })),
    );
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate/issued");
  }
}
```

- [ ] **Step 2: Revoke-request route (teacher)**

Create `src/app/api/courses/[id]/certificate/revoke-request/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { createTransactionalNotification } from "@/lib/notifications";
import { sendEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { certRevokeRequestSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user } = await requireCertOwner(req, courseId);
    const { certificateId, reason } = certRevokeRequestSchema.parse(await req.json());

    const cert = await prisma.certificate.findUnique({
      where: { id: certificateId },
      select: { id: true, courseId: true, code: true, studentName: true, revoked: true },
    });
    if (!cert || cert.courseId !== courseId) return jsonError(404, "Certificate not found");
    if (cert.revoked) return jsonError(409, "Certificate already revoked");

    const request = await prisma.certRevocationRequest.create({
      data: { certificateId: cert.id, requestedById: user.id, reason },
      select: { id: true },
    });

    // Notify all admins (in-app + email).
    const admins = await prisma.user.findMany({
      where: { role: "admin" },
      select: { id: true, email: true },
    });
    await Promise.all(
      admins.map((a) =>
        createTransactionalNotification({
          userId: a.id,
          title: "Yêu cầu thu hồi chứng chỉ",
          body: `Giáo viên yêu cầu thu hồi chứng chỉ ${cert.code} (${cert.studentName}). Lý do: ${reason}`,
          ctaUrl: "/admin/certificates",
          icon: "GppMaybe",
          data: { code: cert.code, requestId: request.id },
        }),
      ),
    );
    await Promise.all(
      admins.map((a) =>
        sendEmail({
          to: a.email,
          subject: `[Little House] Yêu cầu thu hồi chứng chỉ ${cert.code}`,
          html: `<p>Giáo viên yêu cầu thu hồi chứng chỉ <b>${cert.code}</b> của học viên <b>${cert.studentName}</b>.</p><p>Lý do: ${reason}</p><p><a href="${process.env.NEXT_PUBLIC_APP_URL || ""}/admin/certificates">Xử lý tại trang quản trị</a></p>`,
          text: `Yêu cầu thu hồi chứng chỉ ${cert.code} (${cert.studentName}). Lý do: ${reason}`,
        }),
      ),
    );

    return jsonOk({ id: request.id });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/revoke-request");
  }
}
```

- [ ] **Step 3: Admin resolve route**

Create `src/app/api/admin/certificates/[code]/revoke/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { createTransactionalNotification } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { certRevokeResolveSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Params = { params: Promise<{ code: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { code } = await params;
    const admin = await requireAdmin(req);
    const { action } = certRevokeResolveSchema.parse(await req.json());

    const cert = await prisma.certificate.findUnique({
      where: { code },
      select: {
        id: true,
        userId: true,
        courseId: true,
        code: true,
        courseTitle: true,
        revoked: true,
      },
    });
    if (!cert) return jsonError(404, "Certificate not found");

    if (action === "approve") {
      await prisma.$transaction([
        prisma.certificate.update({
          where: { id: cert.id },
          data: { revoked: true, revokedAt: new Date(), revokedById: admin.id },
        }),
        prisma.certRevocationRequest.updateMany({
          where: { certificateId: cert.id, status: "pending" },
          data: { status: "approved", resolvedById: admin.id, resolvedAt: new Date() },
        }),
        prisma.adminAuditLog.create({
          data: {
            actorId: admin.id,
            actorEmail: admin.email,
            action: "cert.revoke",
            detail: { code: cert.code, courseId: cert.courseId },
          },
        }),
      ]);
      await createTransactionalNotification({
        userId: cert.userId,
        title: "Chứng chỉ đã bị thu hồi",
        body: `Chứng chỉ khóa học "${cert.courseTitle}" đã bị thu hồi.`,
        icon: "GppBad",
        data: { code: cert.code },
      });
    } else {
      await prisma.$transaction([
        prisma.certRevocationRequest.updateMany({
          where: { certificateId: cert.id, status: "pending" },
          data: { status: "rejected", resolvedById: admin.id, resolvedAt: new Date() },
        }),
        prisma.adminAuditLog.create({
          data: {
            actorId: admin.id,
            actorEmail: admin.email,
            action: "cert.revoke.reject",
            detail: { code: cert.code },
          },
        }),
      ]);
    }
    return jsonOk({ code: cert.code, action });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/certificates/[code]/revoke");
  }
}
```

- [ ] **Step 4: Admin queue page**

Create `src/app/admin/certificates/page.tsx` (server component that lists pending `CertRevocationRequest` joined to their certificate) + a client component with Approve/Reject buttons calling `PATCH /api/admin/certificates/<code>/revoke`. Follow the existing `/admin` page/layout patterns (read an existing `src/app/admin/*/page.tsx` first). Guard the page with `getCurrentUser()` + `role === "admin"` → `notFound()` otherwise.

Query for the queue:

```ts
const requests = await prisma.certRevocationRequest.findMany({
  where: { status: "pending" },
  orderBy: { createdAt: "asc" },
  select: {
    id: true,
    reason: true,
    createdAt: true,
    requestedById: true,
    certificate: { select: { code: true, studentName: true, courseTitle: true } },
  },
});
```

- [ ] **Step 5: Wire the teacher UI**

In `CertificateSettings.tsx`, add an "Issued certificates" list that fetches `/api/courses/<id>/certificate/issued`. Each row shows student name, code (linking to `/verify/<code>`), issued date, and a "Request revocation" button that opens a small dialog (reason `TextField`) → `POST .../revoke-request`. Disable the button when `revoked` or `requestPending`. Use `certs.*` i18n keys (add `requestRevoke`, `revokeReason`, `revoked`, `requestPending`).

- [ ] **Step 6: Build + manual**

Run: `npm run lint && npm run build` → green.
Manual: as an Ultra teacher, request revocation on an issued cert → admin receives an in-app notification (and a console/email log) → `/admin/certificates` lists it → Approve → `/verify/<code>` now shows "Đã thu hồi" → learner download returns 410 → learner gets a notification. Reject path leaves the cert valid and clears the pending flag.

- [ ] **Step 7: Commit**

```bash
git add src/app/api/courses/[id]/certificate/revoke-request src/app/api/courses/[id]/certificate/issued src/app/api/admin/certificates src/app/admin/certificates src/app/teach/components/CertificateSettings.tsx src/i18n/messages
git commit -m "feat(certs): admin revocation with teacher request queue"
```

---

### Task A13: Phase A cleanup + docs

Removes the dead demo asset/env and records the decision.

**Files:**

- Delete: `public/images/certs/sample_cert.jpg` (demo template, no longer referenced)
- Modify: `docs/learning-platform-redesign.md` (Decision Log entry)
- Test: `grep` for stale references; `npm run build`

- [ ] **Step 1: Confirm the demo asset is unreferenced**

Run: `grep -rn "sample_cert\|CERT_NAME_X\|CERT_NAME_Y\|CERT_NAME_SIZE\|CERT_FONT_PATH" src/ docs/`
Expected: no hits in `src/` (only possibly old docs). Delete `public/images/certs/sample_cert.jpg`.

- [ ] **Step 2: Add a Decision Log entry**

In `docs/learning-platform-redesign.md` Decision Log, add a dated entry: certificates rebuilt as a hybrid, Ultra-gated, verifiable system (link the spec). One paragraph.

- [ ] **Step 3: Build + commit**

```bash
npm run build
git add public/images/certs docs/learning-platform-redesign.md
git commit -m "chore(certs): remove demo cert asset; log decision"
```

---

# Phase B — Custom uploaded templates + anchor editor

Delivers the "advanced" path: a teacher uploads an image or PDF and places field anchors visually; the generator overlays text/QR onto the uploaded file.

---

### Task B1: Custom template upload + storage

Extend the upload route to accept a full template file (image or PDF) and persist `uploadKey`/`uploadType`.

**Files:**

- Modify: `src/app/api/courses/[id]/certificate/upload/route.ts` (accept `kind: "template"` with png/jpg/pdf)
- Modify: `src/utils/cert-storage.ts` (add `templateKey(courseId, ext)`)
- Test: `npm run build` + manual upload

**Interfaces:**

- Produces: `templateKey(courseId: string, ext: string): string` → `certs/templates/${courseId}/template-${uuid}.${ext}`; upload returns `{ key, type }` where `type ∈ "image" | "pdf"`.

- [ ] **Step 1: Add the storage key helper**

In `src/utils/cert-storage.ts`, add:

```ts
export function templateKey(courseId: string, ext: string): string {
  return `certs/templates/${courseId}/template-${randomUUID()}.${ext}`;
}
```

- [ ] **Step 2: Extend the upload route**

In the upload route, allow `kind === "template"`: accept `image/png`, `image/jpeg`, `application/pdf` (max 10MB); pick ext + `uploadType` from the mime; store via `templateKey`; return `{ key, type }`.

```ts
if (kind === "template") {
  const map: Record<string, { ext: string; type: "image" | "pdf" }> = {
    "image/png": { ext: "png", type: "image" },
    "image/jpeg": { ext: "jpg", type: "image" },
    "application/pdf": { ext: "pdf", type: "pdf" },
  };
  const meta = map[file.type];
  if (!meta) return jsonError(400, "Only PNG, JPG, or PDF templates are allowed");
  if (file.size > 10 * 1024 * 1024) return jsonError(400, "File too large (max 10MB)");
  const key = templateKey(courseId, meta.ext);
  await uploadCertAsset(key, Buffer.from(await file.arrayBuffer()), file.type);
  return jsonOk({ key, type: meta.type });
}
```

- [ ] **Step 3: Build + commit**

```bash
npm run build
git add src/app/api/courses/[id]/certificate/upload/route.ts src/utils/cert-storage.ts
git commit -m "feat(certs): upload custom template files (image/pdf)"
```

---

### Task B2: Anchor editor (client, pdfjs-dist)

A visual editor to render the uploaded template and drag field anchors; saves normalized anchors via the config PUT.

**Files:**

- Create: `src/app/teach/components/CertAnchorEditor.tsx`
- Modify: `src/app/teach/components/CertificateSettings.tsx` (an "Advanced" mode switch that mounts the editor when `mode === "custom"`)
- Modify: `next.config.ts` if needed for `pdfjs-dist` worker (see Step 2)
- Add dep: `pdfjs-dist`
- Modify: `src/i18n/messages/*`
- Test: manual (Step 5)

**Interfaces:**

- Consumes: `getCertAssetUrl` presigned template URL (via a small GET route or reuse the config GET to return a presigned `uploadUrl`); `/certificate/upload` (B1); config PUT with `anchors`.
- Produces: `<CertAnchorEditor courseId uploadKey uploadType anchors onChange />` emitting normalized `CertAnchor[]`.

- [ ] **Step 1: Install pdfjs-dist**

Run: `npm install pdfjs-dist`

- [ ] **Step 2: Configure the worker**

Import the worker via `pdfjs-dist/build/pdf.worker.min.mjs` as a URL, or set `GlobalWorkerOptions.workerSrc` to a bundled asset. In a Next 16 client component:

```ts
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"; // if unsupported, copy the worker to /public and point workerSrc there
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
```

If `?url` imports are not supported by the build, copy `pdf.worker.min.mjs` into `public/` (e.g. `public/pdf.worker.min.mjs`) and set `workerSrc = "/pdf.worker.min.mjs"`. Verify which works with `npm run build`.

- [ ] **Step 3: Build the editor**

Create `src/app/teach/components/CertAnchorEditor.tsx`:

- Fetch the presigned template URL (add `uploadUrl` to the config GET response, or a dedicated `GET /api/courses/[id]/certificate/template-url`).
- Render the background into a sized container: for images, an `<img>`; for PDFs, render page 1 to a `<canvas>` via pdfjs at a fixed display width.
- Overlay draggable chips for each `CertAnchor.field`. Dragging updates `x`/`y` as fractions of the rendered box (`clientX - boxLeft) / boxWidth`, clamped 0..1). A side panel edits `fontSize` (slider, 0..1 as fraction of height), `color`, `align`, `font`, and toggles each field on/off (absent field = not drawn).
- Call `onChange(anchors)` on every edit; the parent includes `anchors` in the config PUT.

Show the coordinate math explicitly:

```ts
function toNormalized(e: PointerEvent, box: DOMRect) {
  return {
    x: Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
    y: Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)),
  };
}
```

- [ ] **Step 4: Wire into settings**

In `CertificateSettings.tsx`, when the teacher selects "Advanced (upload your own)", set `mode: "custom"`, show a template upload button (accept png/jpg/pdf, `kind=template`) that stores `uploadKey`/`uploadType`, then mount `<CertAnchorEditor>`. Preview uses the same `/preview` route (now exercising the custom renderer from B3).

- [ ] **Step 5: Build + manual**

Run: `npm run lint && npm run build` → green.
Manual: switch to Advanced, upload a PDF template → page 1 renders → drag the name/date/QR anchors → Preview shows text overlaid at those spots → Save persists anchors. Repeat with a PNG.

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/CertAnchorEditor.tsx src/app/teach/components/CertificateSettings.tsx next.config.ts package.json package-lock.json src/i18n/messages public/pdf.worker.min.mjs
git commit -m "feat(certs): anchor editor for custom templates"
```

---

### Task B3: Custom renderer

Implements `drawCustom` — overlay text + QR onto the uploaded image/PDF using normalized anchors.

**Files:**

- Create: `src/lib/cert-custom.ts`
- Modify: `src/lib/cert-generator.ts` (already imports `./cert-custom` in `renderCertificate`)
- Modify: `src/lib/cert-service.ts` (restore real `anchors` passthrough from config)
- Modify: `scripts/check-cert-generator.ts` (add a custom-mode case with a bundled sample)
- Test: `npm run test:cert-gen` + manual preview

**Interfaces:**

- Consumes: `CertRenderConfig` (with `uploadBytes`, `uploadType`, `anchors`), `CertRenderData`, shared helpers (`embedFonts`, `hexToRgb`, `drawCenteredText`, `generateQrPng`) from `cert-generator`.
- Produces: `drawCustom(pdf: PDFDocument, config: CertRenderConfig, data: CertRenderData): Promise<Uint8Array>`.

- [ ] **Step 1: Add `uploadBytes` fetch to the service + preview**

The generator needs the template bytes. In `cert-service.ts` and the preview route, when `mode === "custom"`, fetch `config.uploadKey` bytes (reuse the `fetchAsset` helper) and pass as `uploadBytes`; pass `config.anchors` as `anchors` (import `CertAnchor` type; cast the Prisma `Json`). Also pass `uploadType`.

- [ ] **Step 2: Implement `drawCustom`**

Create `src/lib/cert-custom.ts`:

```ts
import "server-only";
import { PDFDocument } from "pdf-lib";
import {
  drawCenteredText,
  embedFonts,
  generateQrPng,
  hexToRgb,
  type CertAnchor,
  type CertRenderConfig,
  type CertRenderData,
} from "./cert-generator";

function fieldText(field: CertAnchor["field"], data: CertRenderData): string {
  switch (field) {
    case "studentName":
      return data.studentName;
    case "courseTitle":
      return data.courseTitle;
    case "completionDate":
      return new Intl.DateTimeFormat(data.language === "vi" ? "vi-VN" : "en-US", {
        dateStyle: "long",
      }).format(data.completionDate);
    case "credentialId":
      return data.code;
    case "qr":
      return "";
  }
}

export async function drawCustom(
  pdf: PDFDocument,
  config: CertRenderConfig,
  data: CertRenderData,
): Promise<Uint8Array> {
  if (!config.uploadBytes) throw new Error("custom mode requires uploadBytes");
  const fonts = await embedFonts(pdf);

  let page;
  let W: number, H: number;
  if (config.uploadType === "pdf") {
    const [embedded] = await pdf.embedPdf(config.uploadBytes, [0]);
    W = embedded.width;
    H = embedded.height;
    page = pdf.addPage([W, H]);
    page.drawPage(embedded, { x: 0, y: 0, width: W, height: H });
  } else {
    const img =
      config.uploadBytes[0] === 0x89
        ? await pdf.embedPng(config.uploadBytes)
        : await pdf.embedJpg(config.uploadBytes);
    W = img.width;
    H = img.height;
    page = pdf.addPage([W, H]);
    page.drawImage(img, { x: 0, y: 0, width: W, height: H });
  }

  const fontMap = { serif: fonts.serifBold, sans: fonts.sans, script: fonts.script };
  for (const a of config.anchors ?? []) {
    const px = a.x * W;
    const py = H - a.y * H; // normalized y is top-down; pdf is bottom-up
    if (a.field === "qr") {
      const qr = await pdf.embedPng(await generateQrPng(data.verifyUrl));
      const size = a.fontSize * H; // reuse fontSize as QR box size
      page.drawImage(qr, { x: px - size / 2, y: py - size / 2, width: size, height: size });
      continue;
    }
    const text = fieldText(a.field, data);
    const size = a.fontSize * H;
    const font = fontMap[a.font];
    const color = hexToRgb(a.color);
    if (a.align === "center") {
      drawCenteredText(page, text, { cx: px, y: py, size, font, color });
    } else {
      const w = font.widthOfTextAtSize(text, size);
      page.drawText(text, { x: a.align === "right" ? px - w : px, y: py, size, font, color });
    }
  }

  return pdf.save();
}
```

- [ ] **Step 3: Extend the check script**

Add a custom case to `scripts/check-cert-generator.ts` using a small bundled sample image (reuse any PNG in `public/`), with two anchors (studentName center, qr). Assert a valid PDF.

- [ ] **Step 4: Run + manual**

Run: `npm run test:cert-gen` → all templates + custom render.
Manual: in the editor, save a custom template with anchors, complete the course as a learner, download → the PDF shows the name/date/QR at the placed positions.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cert-custom.ts src/lib/cert-service.ts src/app/api/courses/[id]/certificate/preview/route.ts scripts/check-cert-generator.ts
git commit -m "feat(certs): custom template renderer (image/pdf + anchors)"
```

---

### Task B4: Phase B docs + blueprint check

**Files:**

- Modify: `docs/learning-platform-redesign.md` (Decision Log: custom path shipped)
- Consider: blueprint docs (`docs/md/05-*`, `docs/html/05-*` editor topic) — only if certificates warrant a new blueprint section per the CLAUDE.md update policy (a whole new gated capability class does qualify; a new blueprint topic `09-chung-chi` may be added). Decide with the user before writing both files.
- Test: none (docs)

- [ ] **Step 1: Update the Decision Log** with the custom-template completion.
- [ ] **Step 2: Ask the user** whether to author a new blueprint topic (`09-chung-chi.md` + `.html`) for certificates. If yes, write both files with real `file:line` refs matching the shipped code; if no, skip.
- [ ] **Step 3: Commit** the docs.

---

## Self-Review

**1. Spec coverage** (spec §1–8 + decisions):

- Hybrid templates → A5 (built-in) + B1–B3 (custom). ✓
- Full verification (code + `/verify` + QR) → A4 (code), A5 (QR in generator), A11 (page). ✓
- Auto-issue, toggle in Course Settings, Ultra owner gate → A6 (issue+gate), A9 (toggle), A1 (feature). ✓
- Single language per course → A2 (`language` col), A5 (`L[vi|en]`), A9 (selector). ✓
- Advanced image+PDF → B1–B3. ✓
- Delivery PDF + verify page (no PNG/LinkedIn) → A10 (download), A11 (verify). ✓
- 3 built-in templates → A5. ✓
- Admin-only revoke, teacher requests, email+notify admins → A12. ✓
- Data model (3 models, drop demo cols) → A2. ✓
- Migration hand-authored → A2. ✓
- Feature gating 3 places (client/config-write/issuance) → A9 (client), A8 (`requireCertOwner` on write), A6 (issuance). ✓
- Libraries `qrcode`, `pdfjs-dist` → A5, B2. ✓
- Error handling (try/catch in service, 410 on revoked, code collision retry, zod) → A6, A10, A7. ✓
- i18n → A9, A10, A11, A12. ✓

**2. Placeholder scan:** The A6 `anchors` cast is explicitly flagged and resolved to `anchors: null` in A6 Step 3, then restored properly in B3 Step 1 — not a lingering placeholder. UI tasks (A9, A12, B2) intentionally give representative component code plus explicit wiring instructions and "read the existing file first" notes, because they must match existing editor/admin patterns not knowable without reading those files at execution time; every API/lib/generator task carries complete code.

**3. Type consistency:** `CertRenderData`, `CertRenderConfig`, `CertAnchor` defined in A5 and reused verbatim in A6/A8/B3. `renderCertificate` signature stable across A5/A6/A8/B3. `checkAndIssueCert(userId, courseId)` unchanged from the existing callers. Storage fns (`certFileKey`, `uploadCertPdf`, `getCertDownloadUrl`, `getCertAssetUrl`, `brandingKey`, `templateKey`, `uploadCertAsset`) named consistently across A3/A6/A8/A10/B1. `hasFeatureForTier` defined A6, used A6/A8. Validation schema names (`certConfigSchema`, `certRevokeRequestSchema`, `certRevokeResolveSchema`) consistent A7/A8/A12.

**Open items to confirm at execution time (flagged in-task, not blockers):**

- Exact export name/path of `useFeature` and `ModernPremiumFeature` props (A9).
- The app's server-side vs client-side locale resolution for the public verify page (A11).
- `pdfjs-dist` worker wiring under Next 16 build (B2).
- Presence of a Vietnamese-capable TTF in `public/fonts` (A5 Step 2).
