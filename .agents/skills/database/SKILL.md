---
name: database
description: Use when touching `prisma/schema.prisma`, writing a migration, adding a model, column, index or enum, writing or changing a Prisma query, transaction, raw SQL, list pagination, a JSON column, or a script that reads or writes the database. Also use when a query is slow, a delete cascades further than expected, or a user field looks stale after a direct DB write.
---

# Database — schema, migrations, queries

Postgres on Supabase through Prisma 7 (`@prisma/adapter-pg`). **The database in `.env.local` is
production.** Every rule below exists because the schema is hard to change after rows exist.

## Hard stops

- **No command that writes the database without the owner's explicit go-ahead in this session:**
  `db:migrate:deploy`, `db:seed`, `db:reset`, `db:backfill:*`, any script that writes. An
  implementer agent never runs them; the controller does, after the owner agrees.
- `db:migrate` (`prisma migrate dev`) and `db:reset` never work here (broken shadow DB) — do not try.
- One client only: import `prisma` from `@/lib/prisma`. Never `new PrismaClient()`.

## Where the truth is

| Need                          | Source                                                          |
| ----------------------------- | --------------------------------------------------------------- |
| Model list, columns, indexes  | `prisma/schema.prisma` (every model in schema `littlehouse`)    |
| ERD per domain (generated)    | `docs/api/erd/` (`npm run docs:api`)                            |
| Migration history and format  | `prisma/migrations/<timestamp>_<name>/migration.sql`            |
| Client                        | `src/lib/prisma.ts`                                             |
| Input schemas                 | `src/lib/validation.ts` (one zod schema per entity)             |
| Error → HTTP mapping          | `handleApiError` in `src/lib/api-helpers.ts`                    |
| Serialise "count then create" | `withAdvisoryLock(key, fn)` in `src/lib/advisory-lock.ts`       |
| Session snapshot refresh      | `refreshUserSessionCache(userId)` in `src/lib/session-cache.ts` |

## Schema rules

1. **Every model carries `@@schema("littlehouse")` and `@@map("<snake_case_plural>")`.** Enums carry
   `@@schema("littlehouse")` too.
2. **Ids are `String @id @default(cuid())`.** Columns are camelCase with no `@map` (5 legacy columns
   use snake_case `@map`; do not add more).
3. **Index every foreign key.** Postgres does not create one. For each `@relation(fields: [x])` there
   must be an `@@index`, `@@unique` or `@unique` whose **first** column is `x`. A cascade delete on
   an unindexed FK scans the whole child table.
4. **Index what a list filters and sorts on**, as one composite index in that order
   (`@@index([courseId, publishAt])`). Add it in the same migration as the query that needs it.
5. **A closed set of values is a Prisma `enum`, not a `String`.** Exception: columns Better Auth
   owns (`User.role`, `User.tier` — see the `auth` skill).
6. **Choose `onDelete` on purpose and say why in a comment.** `Cascade` only when the child has no
   meaning without the parent. Learning records (attempts, submissions, progress, certificates)
   need a reason to cascade, because one delete of a user or course removes them for good.
   `MediaAsset` is the only model with soft delete (`deletedAt`).
7. **A `Json` column has a zod schema in `validation.ts`**, and every write parses through it.
   `z.unknown()` is not a schema. Keep large payloads (bodies, snapshots, files) in R2, with the DB
   row as the record that the thing exists.
8. **Every content row reaches an owner through required FKs** — `courseId` → `Course.ownerId`, or
   `ownerId` directly. No free-floating rows. This is what makes ownership checks possible today and
   a tenant column possible later (`D-455`).
9. **`createdAt` on every table; `updatedAt @updatedAt` on every mutable one.**

## Migration procedure

1. Edit `prisma/schema.prisma`.
2. Hand-write `prisma/migrations/<YYYYMMDDHHMMSS>_<snake_name>/migration.sql`. Copy the shape of the
   newest migration: a one-line header comment, then `-- CreateEnum`, `-- CreateTable`,
   `-- CreateIndex`, `-- AddForeignKey` blocks, every identifier quoted and prefixed
   `"littlehouse".`. The timestamp must sort after the newest existing folder.
3. **Additive first.** New column ⇒ nullable or with a default. Rename or drop ⇒ two releases
   (add + backfill, then remove), because the previous app version still runs during a deploy.
4. Backfill of existing rows goes in the same SQL file when it is one statement; otherwise a
   `scripts/backfill-*.ts` with a `db:backfill:*` entry in `package.json` and a sibling test.
5. `npm run db:generate` (client types are stale until then).
6. Apply with `npm run db:migrate:deploy` — **owner's go-ahead required**.
7. A new column on a course-tree model ⇒ add it to `src/lib/course-backup-export.ts` and
   `course-backup-restore.ts`. Both list columns explicitly; a missed column is silently lost on
   restore.

## Query rules

1. **`select` the columns the caller uses.** `findMany` on `QuizAttempt`, `Submission`,
   `Notification` or `Course` without `select` pulls JSON blobs for every row.
2. **Every list a user can grow is paginated on the server and driven by the URL** (D-87):
   `take`/`skip` plus a total, rendered with `ModernTable` + `ModernPagination`. Filters go through
   `apiFilterParams` (`src/lib/filter-params.ts`).
3. **No query inside a loop over rows.** Load related rows with one `findMany({ where: { id: { in } } })`
   or a relation `select`.
4. **Raw SQL is tagged-template only** (`prisma.$queryRaw\`…${value}\``). `$queryRawUnsafe`and`$executeRawUnsafe` are banned; the repo has zero uses.
5. **`orderBy` is a list when there is a tiebreaker**: `orderBy: [{ sortOrder: "asc" }, { id: "asc" }]`.
   A second object key overrides nothing and a second `orderBy` replaces the first.
6. **Read a search param once, the same way on both sides**: `searchParams.getAll(key).at(-1)`.

## Write rules

1. **Two or more writes that must agree ⇒ `prisma.$transaction`.** No network call (R2, email,
   Redis) inside the transaction; do it after commit.
2. **"Count, then create" or "check duplicate, then create" ⇒ `withAdvisoryLock(key, fn)`**, or a DB
   `@@unique` plus handling `P2002`. A plain read-then-write races under two parallel requests.
3. **Let Prisma errors map themselves.** Wrap the handler body in `try/catch` →
   `handleApiError`: `P2025` → 404, `P2002` → 409. Do not pre-check existence only to return 404.
   A field-level `P2002` error needs `meta.target`, which the Prisma 7 driver adapter may not send
   (#49): prove the field routing with a test before relying on it.
4. **Business rule violated ⇒ `throw new DomainError("<i18n.key>", status, field?)`**, never a bare
   `Error`.
5. **PATCH schemas come from `withoutDefaults(shape)` then `.partial()`.** Plain `.partial()` keeps
   `.default()`, so an omitted field is written back as its default.
6. **A direct Prisma write to a session-visible `User` field** (`role`, `roleChosenAt`, `tier`,
   `tierExpiresAt`, `themePreset`, `patternIntensity`) **⇒ `await refreshUserSessionCache(userId)`
   after the commit.** Without it every open session keeps the old value for up to 7 days.

## Scripts

A script that imports from `src/lib` runs with
`tsx --conditions=react-server --env-file=.env.local scripts/<name>.ts`, gets a `package.json`
entry, defaults to dry-run with an `--apply` flag when it writes, and has a sibling `.test.ts`.

## Before you finish

- [ ] Every new FK has an index whose first column is that FK.
- [ ] Every new list query has `select`, `take`, and an index that matches its `where` + `orderBy`.
- [ ] Migration is additive, quoted, `"littlehouse".`-prefixed, and sorts last.
- [ ] `npm run db:generate` ran; `npm run build` is green.
- [ ] Backup export/restore updated for new course-tree columns.
- [ ] Session cache refreshed after direct writes to session-visible `User` fields.
- [ ] Structural change to the model ⇒ Decision Log entry.

## Existing debt is not precedent

Measured 2026-11-16 (`D-455`). Do not copy these; fix one only when the task covers it.

- Closed sets stored as `String` + a DB `CHECK` (allowed values in `src/lib/status-values.ts`):
  `Order.status`, `Discount.kind`, `Discount.type`, `SubscriptionEvent.type`,
  `CertRevocationRequest.status`, `DeviceLoginRequest.status`. A new closed set is an enum.
- `npm run test:fk-indexes` enforces the FK-index rule (the D-455 gaps were fixed by migration
  `20261116120000_fk_indexes`).
- `lessonContentSchema` checks only the doc root (`type: "doc"`); nodes are not validated and
  there is no size cap.
- `User` holds profile, subscription, demo and ban state in one 64-field model.
- There is no tenant model. `User.brandId` has no index and no FK, and no query filters by it.
