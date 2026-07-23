import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { getTenantDb as GetTenantDb } from "./db";
import type { runWithTenant as RunWithTenant, TenantContext } from "./context";
import type { TenantContextError as TenantContextErrorType } from "./context";

/**
 * Gated real-DB integration suite for the tenant-isolation primitives
 * (P1b spike §3 validations). This is NOT part of the normal unit run: it
 * requires a real Postgres with the P1a schema applied, pointed to by
 * `TENANT_IT_DATABASE_URL`. When that env var is unset (every normal CI/dev
 * run), the whole suite is `describe.skip`'d — vitest reports it "skipped",
 * 0 failures. We do NOT fabricate a pass by mocking Prisma here: the point
 * of this file is to validate the extension against a *real* Postgres
 * (extendedWhereUnique behaviour, transaction semantics, etc. don't exist in
 * a mock).
 *
 * IMPORTANT (import-time safety): `./db` imports `@/lib/prisma`, which throws
 * at module-eval time if `DATABASE_URL` is unset — and `describe.skip` does
 * NOT prevent module-eval imports from running during collection. So none of
 * the DB-touching modules (`@/lib/prisma`, `./db`, `./context`) are imported
 * at the top of this file; they're imported lazily via `await import(...)`
 * inside `beforeAll`, which itself only runs when `RUN` is true. Only types
 * are imported at the top level (erased at compile time, so they can't
 * throw).
 */
const RUN = !!process.env.TENANT_IT_DATABASE_URL;
const suite = RUN ? describe : describe.skip;

suite("tenant isolation (integration)", () => {
  let prisma: PrismaClient;
  let getTenantDb: typeof GetTenantDb;
  let runWithTenant: typeof RunWithTenant;
  let TenantContextError: typeof TenantContextErrorType;

  let tenantAId: string;
  let tenantBId: string;
  let courseAId: string;
  let courseBId: string;

  let ctxA: TenantContext;
  let ctxB: TenantContext;

  const runId = Date.now();
  const slugA = `tenant-it-a-${runId}`;
  const slugB = `tenant-it-b-${runId}`;

  beforeAll(async () => {
    // `TENANT_IT_DATABASE_URL` points at a real Postgres with the P1a schema
    // (2 tenants + a Course row each are seeded below, cleaned up in
    // afterAll). `@/lib/prisma` reads `DATABASE_URL` at import time, so it
    // must be set before that lazy import runs.
    process.env.DATABASE_URL = process.env.TENANT_IT_DATABASE_URL;

    ({ prisma } = await import("@/lib/prisma"));
    ({ getTenantDb } = await import("./db"));
    ({ runWithTenant, TenantContextError } = await import("./context"));

    const tenantA = await prisma.tenant.create({
      data: { slug: slugA, name: "Tenant IT A" },
    });
    const tenantB = await prisma.tenant.create({
      data: { slug: slugB, name: "Tenant IT B" },
    });
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    const courseA = await prisma.course.create({
      data: {
        tenantId: tenantAId,
        slug: "course-a",
        title: "Course A",
        excerpt: "excerpt A",
      },
    });
    const courseB = await prisma.course.create({
      data: {
        tenantId: tenantBId,
        slug: "course-b",
        title: "Course B",
        excerpt: "excerpt B",
      },
    });
    courseAId = courseA.id;
    courseBId = courseB.id;

    ctxA = { tenantId: tenantAId, scope: "tenant", datasourceKey: "shared" };
    ctxB = { tenantId: tenantBId, scope: "tenant", datasourceKey: "shared" };
  });

  afterAll(async () => {
    // Only clean up what this suite created — scoped by the two tenant ids,
    // not a blanket delete. Order matters: Course FKs to Tenant with
    // onDelete: Restrict, so children must go first.
    if (prisma && (courseAId || courseBId)) {
      await prisma.course.deleteMany({
        where: { id: { in: [courseAId, courseBId].filter(Boolean) } },
      });
    }
    if (prisma && (tenantAId || tenantBId)) {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantAId, tenantBId].filter(Boolean) } },
      });
    }
    await prisma?.$disconnect();
  });

  // Spike §3.1 — isolation: findMany/count only see the current tenant's
  // rows, and bulk writes (updateMany/deleteMany) never reach across.
  it("isolation: findMany/count scoped to the current tenant only", async () => {
    const db = getTenantDb();

    const seenByA = await runWithTenant(ctxA, () => db.course.findMany());
    expect(seenByA.map((c) => c.id)).toEqual([courseAId]);
    expect(seenByA.map((c) => c.id)).not.toContain(courseBId);

    const countA = await runWithTenant(ctxA, () => db.course.count());
    expect(countA).toBe(1);

    const seenByB = await runWithTenant(ctxB, () => db.course.findMany());
    expect(seenByB.map((c) => c.id)).toEqual([courseBId]);
  });

  it("isolation: updateMany/deleteMany from tenant A never touch tenant B's rows", async () => {
    const db = getTenantDb();

    // A broad, unscoped-looking updateMany (empty where) run inside A's
    // context must still only ever hit A's own row(s) once tenantId is
    // injected — B's title must be untouched.
    const updateResult = await runWithTenant(ctxA, () =>
      db.course.updateMany({ where: {}, data: { title: "Course A (updated)" } })
    );
    expect(updateResult.count).toBe(1);

    const courseBAfter = await prisma.course.findUniqueOrThrow({ where: { id: courseBId } });
    expect(courseBAfter.title).toBe("Course B");

    const courseAAfter = await prisma.course.findUniqueOrThrow({ where: { id: courseAId } });
    expect(courseAAfter.title).toBe("Course A (updated)");

    // A broad deleteMany from A's context must not delete B's row either.
    const deleteResult = await runWithTenant(ctxA, () => db.course.deleteMany({ where: {} }));
    expect(deleteResult.count).toBe(1);

    const courseBStillThere = await prisma.course.findUnique({ where: { id: courseBId } });
    expect(courseBStillThere).not.toBeNull();

    // Recreate course A for the remaining tests in this file (this test
    // deleted it above).
    const recreated = await prisma.course.create({
      data: { tenantId: tenantAId, slug: "course-a", title: "Course A", excerpt: "excerpt A" },
    });
    courseAId = recreated.id;
  });

  // Spike §3.2 — findUnique by a cross-tenant id must return null, not the
  // other tenant's row. This validates Prisma 7's extendedWhereUnique
  // actually merges tenantId into a findUnique `where` the way
  // applyTenantScope assumes. If this assertion ever fails at runtime, the
  // findFirst-rewrite contingency (spike §2.1 / P1b plan Task 3/4 note) must
  // be implemented: findUnique would need to be rewritten to findFirst so a
  // non-unique compound where (id + tenantId) can be used for filtering.
  it("findUnique with tenant A's context + tenant B's id returns null", async () => {
    const db = getTenantDb();

    const result = await runWithTenant(ctxA, () => db.course.findUnique({ where: { id: courseBId } }));
    expect(result).toBeNull();

    // Sanity check: the same id resolves fine under B's own context.
    const resultUnderB = await runWithTenant(ctxB, () => db.course.findUnique({ where: { id: courseBId } }));
    expect(resultUnderB?.id).toBe(courseBId);
  });

  // Spike §3.3 — transaction + fail-closed.
  it("$transaction still tenant-filters, and a scoped op outside any runWithTenant throws (fail-closed)", async () => {
    const db = getTenantDb();

    // Inside A's context, a $transaction batch must still only see A's row —
    // it must not leak B's row even though transactions batch queries.
    const [countInTxn, rowsInTxn] = await runWithTenant(ctxA, () =>
      db.$transaction([db.course.count(), db.course.findMany()])
    );
    expect(countInTxn).toBe(1);
    expect(rowsInTxn.map((c) => c.id)).toEqual([courseAId]);
    expect(rowsInTxn.map((c) => c.id)).not.toContain(courseBId);

    // Outside any runWithTenant call, a scoped-model query must throw
    // (fail-closed) rather than silently returning unfiltered cross-tenant
    // rows.
    await expect(db.course.findMany()).rejects.toThrow(TenantContextError);
  });
});
