# Multi-tenancy P1a — Schema + Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the `Tenant`/`TenantDomain` tables and a `tenantId` column to every tenant-scoped model, backfill all existing rows to a single "root" tenant, and re-scope the affected unique constraints — WITHOUT changing any runtime behaviour (the columns are not read by any code until P1b).

**Architecture:** Pure schema + data migration. Hand-authored SQL migration (project convention — `prisma migrate dev` refuses non-interactive destructive changes, see CLAUDE.md). No enforcement/filtering logic here (that is P1b). A verification script proves the backfill invariants.

**Tech Stack:** Prisma 7 (`@prisma/adapter-pg`), PostgreSQL (Supabase, schema `littlehouse`), TypeScript, `tsx` for scripts.

## Global Constraints

- Tables live in the `littlehouse` Postgres schema (`@@schema("littlehouse")` on every model). Verbatim.
- Migrations are **hand-authored** under `prisma/migrations/<timestamp>_<name>/migration.sql`, matching the `_init` format; applied with `npm run db:migrate:deploy`; then `npm run db:generate`. Never `prisma migrate dev` here.
- Runtime uses the pooled `DATABASE_URL` (Supabase 6543); the CLI uses `DIRECT_URL` via `prisma.config.ts`.
- **No behaviour change in P1a.** `tenantId` columns are added + backfilled but read by nothing yet.
- Author every commit as `lcdkhoa <lcdkhoa@hotmail.com>`; NO `Co-Authored-By` trailer.
- Path alias `@/*` → `src/*`.

---

## Decisions to confirm with the owner BEFORE applying (Task 5)

These affect the DB and cannot be silently chosen:

1. **Tenant→data FK `onDelete` behaviour.** This plan uses **`Restrict`** (safest: a tenant with any data cannot be deleted; the future `teardown-hocvui` script deletes child rows explicitly in order, and `root` is protected). Alternative = `Cascade` (deleting a tenant auto-wipes its 34 tables — convenient teardown, but one wrong `DELETE FROM tenants` nukes everything). Default here = **Restrict**.
2. **Applying to production DB.** There is one shared Supabase DB. Task 5 mutates it (adds columns to ~34 tables, backfills, re-scopes uniques). **Requires explicit owner authorization at execution time** and a fresh DB backup/snapshot first. The agent MUST NOT run Task 5 autonomously.

---

## Scope: which models get `tenantId`

**Tenant-scoped (34 models — GET `tenant_id`, backfilled to root):**
`users`, `categories`, `course_series`, `courses`, `course_favorites`, `lesson_notes`,
`course_invites`, `admin_audit_logs`, `course_settings`, `course_proctor_configs`,
`course_cert_configs`, `certificates`, `cert_revocation_requests`, `modules`, `lessons`,
`media_assets`, `sections`, `quizzes`, `questions`, `question_options`, `bank_questions`,
`bank_question_options`, `assignments`, `submissions`, `enrollments`, `lesson_progress`,
`quiz_attempts`, `discussion_messages`, `module_unlocks`, `notifications`,
`notification_receipts`, `notification_preferences`, `course_teachers`, `live_sessions`.

**Global (NO `tenant_id` — owner decision 2026-07-22):** `plans`, `features`, `plan_features`,
`plan_prices`, `orders`, `subscription_events`, `discounts` (billing is platform/owner-level), plus
the new `tenants`/`tenant_domains`.

**Auth-infra (NO `tenant_id` in P1a — deferred to P3):** `accounts`, `sessions`, `verifications`,
`device_login_requests`. (`users` DOES get `tenant_id` — it is the anchor. Account/Session inherit
tenant via `userId`; their tenant-scoping + Better Auth integration is a P3 concern, per North Star.)

**Unique constraints to re-scope (ONLY these 5 — all others stay as-is):**
- `users.email` → `@@unique([tenantId, email])`
- `users.username` → `@@unique([tenantId, username])`
- `categories.slug` → `@@unique([tenantId, slug])`
- `course_series.slug` → `@@unique([tenantId, slug])`
- `courses.slug` → `@@unique([tenantId, slug])`

Kept global-unique (deliberate): `certificates.code` (public credential, `/verify/[code]` must be
globally unique), `orders.orderCode`, `discounts.code`, `sessions.token`,
`media_assets.bunnyVideoId`/`url` (external provider IDs, owner decision). Composite uniques that
already include a tenant-scoped FK (`[userId, courseId]`, `[userId, lessonId]`, `[assignmentId,
userId]`, `[moduleId, userId]`, `[notificationId, userId]`, `[courseId, userId]`, `[courseId,
email]`, and 1:1 FKs like `quizzes.lessonId`) are **left unchanged** — their components are already
within a single tenant, so they cannot collide across tenants.

**Seed:** create tenant `root` only. **Zero** `tenant_domains` rows — `root` is the
unclaimed-host fallback (the default brand `nha-nho` already has `hostnames: []`). The `hocvui.*`
hosts fall back to `root` in P1a (behaviour unchanged; brand skin still resolves via `User.brandId`).
The `hoc-vui` tenant + its domain rows are created later by the separate `migrate-hocvui` script
(North Star §8bis), not here.

---

## File Structure

- `prisma/schema.prisma` — add `Tenant` + `TenantDomain` models; add `tenantId` field + `tenant`
  relation + `@@index([tenantId])` to the 34 scoped models; re-scope the 5 uniques.
- `prisma/migrations/<ts>_multi_tenancy_p1a_foundation/migration.sql` — hand-authored SQL.
- `scripts/check-tenant-backfill.ts` — post-apply verification (invariants).
- `scripts/check-tenant-backfill.test.ts` — unit test of the check's pure assertion helpers.

---

### Task 1: Add `Tenant` + `TenantDomain` models to the schema

**Files:**
- Modify: `prisma/schema.prisma` (add two models near the top, after the header comment block, before `model User`)

**Interfaces:**
- Produces: Prisma models `Tenant` (id, slug, name, status, datasourceKey, timestamps, `domains`) and `TenantDomain` (id, tenantId, hostname, isPrimary, verifiedAt); table names `tenants` / `tenant_domains`.

- [ ] **Step 1: Add the models to `prisma/schema.prisma`**

Insert immediately before `model User {`:

```prisma
// ─── Multi-tenancy (D-230) ───────────────────────────────────────────────────
// A Tenant is an isolated institution sharing the platform core. Tenant identity
// (branding/plan/flags) is DB-owned but written ONLY by super-admin. Resolution is
// by Host against TenantDomain (see src/lib/tenant/*, P1b). `root` = the default
// tenant every existing row is backfilled to; unclaimed hosts fall back to it.
model Tenant {
  id            String         @id @default(cuid())
  slug          String         @unique
  name          String
  status        String         @default("active") // active | suspended
  // Forward-compat scale (North Star §7.1): "shared" = the shared DB. A future
  // whale tenant can point to its own datasource without touching business code.
  datasourceKey String         @default("shared") @map("datasource_key")
  createdAt     DateTime       @default(now()) @map("created_at")
  updatedAt     DateTime       @updatedAt @map("updated_at")
  domains       TenantDomain[]
  @@map("tenants")
  @@schema("littlehouse")
}

// Host → tenant map. Adding a tenant/mapping a domain is a row insert (no deploy).
model TenantDomain {
  id         String    @id @default(cuid())
  tenantId   String    @map("tenant_id")
  tenant     Tenant    @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  hostname   String    @unique // lowercase, no port
  isPrimary  Boolean   @default(false) @map("is_primary")
  verifiedAt DateTime? @map("verified_at")
  createdAt  DateTime  @default(now()) @map("created_at")
  @@index([tenantId])
  @@map("tenant_domains")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Validate the schema**

Run: `npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 3: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat(tenancy): add Tenant + TenantDomain models (P1a)"
```

---

### Task 2: Add `tenantId` to the 34 scoped models + re-scope the 5 uniques

**Files:**
- Modify: `prisma/schema.prisma` (each of the 34 models listed in Scope)

**Interfaces:**
- Consumes: `Tenant` model from Task 1.
- Produces: every scoped model has `tenantId String @map("tenant_id")`, a `tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Restrict)`, and `@@index([tenantId])`. `Tenant` gains back-relations (one per scoped model). The 5 uniques become composite.

- [ ] **Step 1: Add the field + relation + index to each scoped model**

For **each** of the 34 tables, add these three lines to the model body (place the field near the other scalar fields, the index with the other `@@index` lines):

```prisma
  tenantId String @map("tenant_id")
  tenant   Tenant @relation(fields: [tenantId], references: [id], onDelete: Restrict)
  // ...
  @@index([tenantId])
```

Add the matching back-relation to `model Tenant` for each (Prisma requires both sides). Example for the first few — repeat the pattern for all 34:

```prisma
  // inside model Tenant { ... }
  users               User[]
  categories          Category[]
  courseSeries        CourseSeries[]
  courses             Course[]
  courseFavorites     CourseFavorite[]
  lessonNotes         LessonNote[]
  courseInvites       CourseInvite[]
  adminAuditLogs      AdminAuditLog[]
  courseSettings      CourseSetting[]
  courseProctorConfigs CourseProctorConfig[]
  courseCertConfigs   CourseCertConfig[]
  certificates        Certificate[]
  certRevocationRequests CertRevocationRequest[]
  modules             Module[]
  lessons             Lesson[]
  mediaAssets         MediaAsset[]
  sections            Section[]
  quizzes             Quiz[]
  questions           Question[]
  questionOptions     QuestionOption[]
  bankQuestions       BankQuestion[]
  bankQuestionOptions BankQuestionOption[]
  assignments         Assignment[]
  submissions         Submission[]
  enrollments         Enrollment[]
  lessonProgress      LessonProgress[]
  quizAttempts        QuizAttempt[]
  discussionMessages  DiscussionMessage[]
  moduleUnlocks       ModuleUnlock[]
  notifications       Notification[]
  notificationReceipts NotificationReceipt[]
  notificationPreferences NotificationPreference[]
  courseTeachers      CourseTeacher[]
  liveSessions        LiveSession[]
```

- [ ] **Step 2: Re-scope the 5 unique constraints**

In `model User`: change `email String @unique` → `email String` and `username String? @unique` → `username String?`; add:
```prisma
  @@unique([tenantId, email], name: "tenant_email")
  @@unique([tenantId, username], name: "tenant_username")
```
In `model Category`: `slug String @unique` → `slug String`; add `@@unique([tenantId, slug], name: "tenant_slug")`.
In `model CourseSeries`: `slug String @unique` → `slug String`; add `@@unique([tenantId, slug], name: "tenant_series_slug")`.
In `model Course`: `slug String @unique` → `slug String`; add `@@unique([tenantId, slug], name: "tenant_course_slug")`.

- [ ] **Step 3: Validate**

Run: `npx prisma validate`
Expected: `valid 🚀`. (If it complains about a missing back-relation, a scoped model's `Tenant[]` line is missing from Task 2 Step 1 — add it.)

- [ ] **Step 4: Generate the client and type-check**

Run: `npm run db:generate && npx tsc --noEmit -p tsconfig.json`
Expected: generate succeeds. `tsc` MAY report new errors where existing `create({data})` calls now miss the required `tenantId` — **do not fix those here** (that is the P1c sweep). Record the count; it should match "creates on scoped models". If `tsc` reports errors in `prisma/schema`-derived types unrelated to `tenantId`, stop and investigate.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma
git commit -m "feat(tenancy): add tenantId to 34 scoped models + re-scope 5 uniques (P1a)"
```

---

### Task 3: Hand-author the migration SQL

**Files:**
- Create: `prisma/migrations/<timestamp>_multi_tenancy_p1a_foundation/migration.sql` (use a UTC timestamp like `20260722130000`, lexically after the latest existing migration — verify with `ls prisma/migrations`)

**Interfaces:**
- Consumes: schema from Tasks 1–2.
- Produces: applied DDL — the two tables, the `root` tenant row, `tenant_id` on 34 tables (backfilled + NOT NULL), FKs + indexes, re-scoped uniques, `lcdkhoa` → `super-admin`.

- [ ] **Step 1: Confirm the timestamp ordering**

Run: `ls prisma/migrations`
Expected: note the latest folder; the new folder's timestamp must sort AFTER it.

- [ ] **Step 2: Write `migration.sql`**

```sql
-- Multi-tenancy P1a: Tenant/TenantDomain + tenant_id on 34 scoped models, backfill to root.
-- Behaviour-neutral: columns are added + backfilled but read by nothing until P1b.

-- 1. New tables ------------------------------------------------------------
CREATE TABLE "littlehouse"."tenants" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "datasource_key" TEXT NOT NULL DEFAULT 'shared',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenants_slug_key" ON "littlehouse"."tenants"("slug");

CREATE TABLE "littlehouse"."tenant_domains" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "hostname" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tenant_domains_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenant_domains_hostname_key" ON "littlehouse"."tenant_domains"("hostname");
CREATE INDEX "tenant_domains_tenant_id_idx" ON "littlehouse"."tenant_domains"("tenant_id");
ALTER TABLE "littlehouse"."tenant_domains"
  ADD CONSTRAINT "tenant_domains_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Seed the root tenant (no domain rows — root is the fallback) -----------
INSERT INTO "littlehouse"."tenants" ("id","slug","name","status","datasource_key","created_at","updated_at")
VALUES ('root','root','Ngôi Nhà Nhỏ','active','shared',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

-- 3. Add nullable tenant_id to every scoped table --------------------------
ALTER TABLE "littlehouse"."users" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."categories" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_series" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."courses" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_favorites" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lesson_notes" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_invites" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."admin_audit_logs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_settings" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_proctor_configs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_cert_configs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."certificates" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."cert_revocation_requests" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."modules" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."sections" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."quizzes" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."questions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."question_options" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."bank_questions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."bank_question_options" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."assignments" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."submissions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lesson_progress" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."discussion_messages" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."module_unlocks" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notifications" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notification_receipts" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notification_preferences" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_teachers" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."live_sessions" ADD COLUMN "tenant_id" TEXT;

-- 4. Backfill every scoped table to root ----------------------------------
UPDATE "littlehouse"."users" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."categories" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_series" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."courses" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_favorites" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lesson_notes" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_invites" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."admin_audit_logs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_settings" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_proctor_configs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_cert_configs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."certificates" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."cert_revocation_requests" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."modules" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lessons" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."media_assets" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."sections" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."quizzes" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."questions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."question_options" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."bank_questions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."bank_question_options" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."assignments" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."submissions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."enrollments" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lesson_progress" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."quiz_attempts" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."discussion_messages" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."module_unlocks" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notifications" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notification_receipts" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notification_preferences" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_teachers" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."live_sessions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;

-- 5. Enforce NOT NULL + FK (Restrict) + index on every scoped table --------
-- Pattern per table (repeat for all 34, substituting <t>):
--   ALTER TABLE "littlehouse"."<t>" ALTER COLUMN "tenant_id" SET NOT NULL;
--   ALTER TABLE "littlehouse"."<t>" ADD CONSTRAINT "<t>_tenant_id_fkey"
--     FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id")
--     ON DELETE RESTRICT ON UPDATE CASCADE;
--   CREATE INDEX "<t>_tenant_id_idx" ON "littlehouse"."<t>"("tenant_id");
-- The implementer MUST expand this for all 34 table names listed in section 3
-- above (users, categories, ... , live_sessions). Written out in full below:
ALTER TABLE "littlehouse"."users" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "users_tenant_id_idx" ON "littlehouse"."users"("tenant_id");
-- ... (repeat the three statements above for each of the remaining 33 tables,
--      using the exact table names + a "<table>_tenant_id_fkey" /
--      "<table>_tenant_id_idx" naming convention) ...
ALTER TABLE "littlehouse"."live_sessions" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."live_sessions" ADD CONSTRAINT "live_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "live_sessions_tenant_id_idx" ON "littlehouse"."live_sessions"("tenant_id");

-- 6. Re-scope the 5 unique constraints ------------------------------------
DROP INDEX "littlehouse"."users_email_key";
DROP INDEX "littlehouse"."users_username_key";
CREATE UNIQUE INDEX "users_tenant_id_email_key" ON "littlehouse"."users"("tenant_id","email");
CREATE UNIQUE INDEX "users_tenant_id_username_key" ON "littlehouse"."users"("tenant_id","username");
DROP INDEX "littlehouse"."categories_slug_key";
CREATE UNIQUE INDEX "categories_tenant_id_slug_key" ON "littlehouse"."categories"("tenant_id","slug");
DROP INDEX "littlehouse"."course_series_slug_key";
CREATE UNIQUE INDEX "course_series_tenant_id_slug_key" ON "littlehouse"."course_series"("tenant_id","slug");
DROP INDEX "littlehouse"."courses_slug_key";
CREATE UNIQUE INDEX "courses_tenant_id_slug_key" ON "littlehouse"."courses"("tenant_id","slug");

-- 7. Promote the owner to super-admin -------------------------------------
UPDATE "littlehouse"."users" SET "role" = 'super-admin' WHERE "email" = 'lcdkhoa@hotmail.com';
```

> ⚠️ **Implementer note:** section 5 MUST be written out in full for all 34 tables — the `...` is a
> reading aid, not valid SQL. Before writing, confirm each exact index/constraint name Prisma expects
> by running `npx prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datasource prisma.config.ts --script` (dry, no DB) and reconciling the generated DDL with this file so `prisma migrate status` stays consistent afterward.

- [ ] **Step 3: Sanity-check the SQL parses (no DB)**

Run: `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script > /tmp/expected.sql` (scratchpad path on Windows) and eyeball that the generated column/index/constraint names match those in your hand-authored file. Reconcile any mismatch.
Expected: names align; no scoped table missing a `tenant_id`.

- [ ] **Step 4: Commit (migration file only — NOT applied yet)**

```bash
git add prisma/migrations
git commit -m "feat(tenancy): hand-authored P1a migration (tenant_id + backfill to root)"
```

---

### Task 4: Write the backfill verification script (+ its unit test)

**Files:**
- Create: `scripts/check-tenant-backfill.ts`
- Test: `scripts/check-tenant-backfill.test.ts`

**Interfaces:**
- Produces: `SCOPED_TABLES: string[]` (the 34 names), pure `summarize(rows: {table:string; nullCount:number}[]): { ok: boolean; offenders: string[] }`, and a `main()` that queries `information_schema` + each table's null-`tenant_id` count and exits non-zero on any offender.

- [ ] **Step 1: Write the failing test**

```ts
// scripts/check-tenant-backfill.test.ts
import { describe, it, expect } from "vitest";
import { SCOPED_TABLES, summarize } from "./check-tenant-backfill";

describe("check-tenant-backfill", () => {
  it("lists all 34 scoped tables", () => {
    expect(SCOPED_TABLES).toHaveLength(34);
    expect(SCOPED_TABLES).toContain("users");
    expect(SCOPED_TABLES).toContain("live_sessions");
    expect(SCOPED_TABLES).not.toContain("orders"); // global
  });

  it("passes when no table has null tenant_id", () => {
    const rows = SCOPED_TABLES.map((table) => ({ table, nullCount: 0 }));
    expect(summarize(rows)).toEqual({ ok: true, offenders: [] });
  });

  it("fails and names offenders when a table has null tenant_id rows", () => {
    const rows = [
      { table: "courses", nullCount: 3 },
      { table: "users", nullCount: 0 },
    ];
    expect(summarize(rows)).toEqual({ ok: false, offenders: ["courses"] });
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/check-tenant-backfill.test.ts`
Expected: FAIL — `Cannot find module './check-tenant-backfill'`.

- [ ] **Step 3: Write the script**

```ts
// scripts/check-tenant-backfill.ts
import { prisma } from "@/lib/prisma";

/** The 34 tenant-scoped tables that must have every row backfilled (P1a). */
export const SCOPED_TABLES = [
  "users", "categories", "course_series", "courses", "course_favorites",
  "lesson_notes", "course_invites", "admin_audit_logs", "course_settings",
  "course_proctor_configs", "course_cert_configs", "certificates",
  "cert_revocation_requests", "modules", "lessons", "media_assets", "sections",
  "quizzes", "questions", "question_options", "bank_questions",
  "bank_question_options", "assignments", "submissions", "enrollments",
  "lesson_progress", "quiz_attempts", "discussion_messages", "module_unlocks",
  "notifications", "notification_receipts", "notification_preferences",
  "course_teachers", "live_sessions",
] as const;

export function summarize(
  rows: { table: string; nullCount: number }[],
): { ok: boolean; offenders: string[] } {
  const offenders = rows.filter((r) => r.nullCount > 0).map((r) => r.table);
  return { ok: offenders.length === 0, offenders };
}

async function main() {
  const rows: { table: string; nullCount: number }[] = [];
  for (const table of SCOPED_TABLES) {
    const res = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
      `SELECT COUNT(*)::bigint AS count FROM "littlehouse"."${table}" WHERE "tenant_id" IS NULL`,
    );
    rows.push({ table, nullCount: Number(res[0]?.count ?? 0) });
  }
  const { ok, offenders } = summarize(rows);
  const root = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM "littlehouse"."tenants" WHERE id = 'root'`,
  );
  const superAdmin = await prisma.$queryRawUnsafe<{ count: bigint }[]>(
    `SELECT COUNT(*)::bigint AS count FROM "littlehouse"."users" WHERE role = 'super-admin'`,
  );
  console.log(JSON.stringify({ ok, offenders, rootExists: root.length === 1, superAdmins: Number(superAdmin[0]?.count ?? 0) }, null, 2));
  if (!ok || root.length !== 1) process.exit(1);
}

if (process.argv[1]?.includes("check-tenant-backfill")) {
  main().finally(() => prisma.$disconnect());
}
```

- [ ] **Step 4: Run the unit test to verify it passes**

Run: `npx vitest run scripts/check-tenant-backfill.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/check-tenant-backfill.ts scripts/check-tenant-backfill.test.ts
git commit -m "test(tenancy): backfill verification script for P1a"
```

---

### Task 5a: Validate the migration on a THROWAWAY CLONE (owner decision 2026-07-23)

**Rationale:** applying a 34-table ALTER + backfill straight to the live `littlehouse` schema is the
risky step. Owner chose to prove the migration green on a disposable clone of the DB FIRST; the
production apply (Task 5b) only happens after this passes. The app + `littlehouse` are untouched by
Task 5a.

**Files:** none (runs against a clone DB only).

- [ ] **Step 1: Stand up a throwaway clone of the DB**

Owner-provided, one of:
- a **Supabase branch** of the project (preview branch → its own connection string), or
- a `pg_dump` of production (`DIRECT_URL`) restored into a **scratch Postgres** (local or a spare
  Supabase project): `pg_dump "$DIRECT_URL" -n littlehouse -Fc -f clone.dump` then
  `pg_restore -d "$CLONE_DIRECT_URL" clone.dump`.

The clone MUST contain the `littlehouse` schema with real (or realistic) row counts so the backfill is
exercised. The agent does NOT create infra — the owner supplies the clone's `DATABASE_URL` +
`DIRECT_URL`.

- [ ] **Step 2: Point env at the clone and apply**

Temporarily set `DATABASE_URL`/`DIRECT_URL` (in a throwaway `.env.local` override — do NOT commit) to
the clone, then: `npm run db:migrate:deploy`.
Expected: the `20260723000000_multi_tenancy_p1a_foundation` migration applies with no error;
`prisma migrate status` shows it applied.

- [ ] **Step 3: Regenerate + verify backfill on the clone**

Run: `npm run db:generate` then `npx tsx scripts/check-tenant-backfill.ts` (against the clone).
Expected: `"ok": true`, `"offenders": []`, `"rootExists": true`, `"superAdmins": >= 1`.
Also spot-check: `SELECT COUNT(*) FROM littlehouse.courses` before vs after = unchanged (backfill adds
a column, deletes nothing).

- [ ] **Step 4: Tear down the clone + restore local env**

Restore your real `.env.local`; drop/delete the scratch DB or Supabase branch. Report the clone result
(applied cleanly? verify green? row counts preserved?) to the owner before Task 5b.

---

### Task 5b: Apply to production `littlehouse` (OWNER-GATED — not autonomous)

**Files:** none (DB mutation + generated client).

**Interfaces:** consumes Tasks 1–4 + a green Task 5a.

> ⚠️ **Finding from Task 5a (2026-07-23):** an accidental prod hit (halted harmlessly by a pre-flight
> check, nothing applied) revealed prod returns **`P3005 "database schema is not empty"`** to
> `prisma migrate deploy`. This means prod's Prisma migration baseline (`_prisma_migrations`) is NOT
> in the clean state `migrate deploy` expects — so applying P1a to prod via `migrate deploy` will
> likely fail the same way. **Before Task 5b:** read-only inspect prod (`prisma migrate status` /
> `SELECT migration_name FROM <schema>._prisma_migrations`). Then choose the prod-apply mechanism:
> (a) `prisma migrate resolve`/baseline so the history matches, then `migrate deploy`; or (b) apply
> the P1a `migration.sql` **manually via psql/pg** (matches how this repo hand-authors migrations) and
> record it in `_prisma_migrations`. Decide with the owner; do not `migrate deploy` blindly against prod.

- [ ] **Step 1: Get explicit owner authorization + a fresh DB snapshot**

STOP. Do not proceed without: (a) Task 5a passed on the clone, (b) the owner's explicit go-ahead to
mutate production, (c) a fresh Supabase snapshot taken, (d) the FK `onDelete` choice confirmed
(Decisions §1). This is the point the owner's production read/write permission is requested.

- [ ] **Step 2: Apply the migration**

Run: `npm run db:migrate:deploy`
Expected: the `20260723000000_multi_tenancy_p1a_foundation` migration applies with no error; `prisma migrate status` shows it as applied.

- [ ] **Step 3: Regenerate the client**

Run: `npm run db:generate`
Expected: success.

- [ ] **Step 4: Run the backfill verification against the DB**

Run: `npx tsx scripts/check-tenant-backfill.ts`
Expected output includes: `"ok": true`, `"offenders": []`, `"rootExists": true`, `"superAdmins": >= 1`.

- [ ] **Step 5: Confirm no behaviour change**

Run: `npm run build`
Expected: build succeeds. (Any `tsc` errors about missing `tenantId` in `create()` calls surface here — they are handled in **P1c**, not P1a; if the build must stay green before P1c, coordinate sequencing with the owner. Note: P1a intentionally leaves the app not-yet-updated for the new required column; if a green build is required at this checkpoint, apply P1a + P1c together before deploying.)

- [ ] **Step 6: Commit any regenerated artifacts + close out**

```bash
git add -A
git commit -m "chore(tenancy): apply P1a migration + regenerate client"
```
Then update Decision Log (`docs/changelogs.html`, note P1a applied) + MEMORY.md pointer.

---

## Self-Review

**Spec coverage (against `2026-07-22-multi-tenancy-p1-foundation.md` §2.1–2.3):**
- Tenant/TenantDomain tables → Task 1. ✅
- `tenantId` on scoped models + composite index → Task 2. ✅
- Re-scope uniques → Task 2 Step 2. ✅
- Hand-authored migration, backfill all-to-root, `lcdkhoa`→super-admin → Task 3. ✅
- Verification → Task 4 + Task 5 Step 4. ✅
- Datasource-resolver factory, Prisma extension, AsyncLocalStorage, `getRequestTenant`, the 254-file sweep → **out of P1a scope** (P1b/P1c); flagged, not silently dropped. ✅
- Auth-infra tenant-scoping (Account/Session/Verification uniques) → deferred to P3 per North Star; explicitly stated in Scope. ✅

**Placeholder scan:** the only `...` is in Task 3 §5, explicitly labelled a reading aid with a written-out first+last table and an instruction to expand all 34. No "TBD/TODO/handle errors". ✅

**Type consistency:** `SCOPED_TABLES` (34) + `summarize` signature match between Task 4's test and script; `tenant_id` column name consistent across schema (`@map("tenant_id")`), SQL, and script. ✅

**Known adaptation:** classic red-green TDD does not map onto a DDL migration; the TDD cycle here lives in the verification script (Task 4), while the migration itself is gated by `prisma migrate diff` reconciliation (Task 3 Step 3) + the post-apply check (Task 5 Step 4).
