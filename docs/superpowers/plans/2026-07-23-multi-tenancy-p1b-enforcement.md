# Multi-tenancy P1b — Enforcement Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Build the tenant-isolation primitives in `src/lib/tenant/` — an AsyncLocalStorage tenant context + a Prisma `$extends` query extension that auto-filters every scoped model by `tenantId` (fail-closed) — with unit tests. Wiring into request boundaries + the 254 call sites is P1c.

**Architecture:** A pure `applyTenantScope()` function (fully unit-testable) does the args rewriting; a thin Prisma extension reads the tenant context from ALS and calls it; a factory returns a singleton extended client. See design in `docs/superpowers/specs/2026-07-23-multi-tenancy-p1b-enforcement-spike.md` §5.

**Tech Stack:** Prisma 7.8 (`$extends`, `Prisma.defineExtension`), Node `AsyncLocalStorage`, Next 16, TypeScript, Vitest.

## Global Constraints
- Server-only modules import `"server-only"` at top where they touch the request/DB (context, resolve, db). `apply-tenant-scope.ts` + `scoped-models.ts` are pure (no server-only, so they unit-test freely).
- Scoped model set = the 34 P1a models (Prisma model NAMES, PascalCase). Global + auth-infra models are NOT scoped (passthrough). Auth-infra (`User` included as scoped? — NO for the extension: see note) — **User IS scoped** (has tenantId). Global (never scoped): `Plan, Feature, PlanFeature, PlanPrice, Order, SubscriptionEvent, Discount, Tenant, TenantDomain`. Auth-infra NOT scoped by the extension: `Account, Session, Verification, DeviceLoginRequest` (managed by Better Auth on the RAW client).
- Better Auth keeps the RAW `prisma` (`src/lib/auth-server.ts`) — never the extended client (spike §4).
- `findUnique`/`findUniqueOrThrow`: v1 adds `tenantId` to `args.where` relying on Prisma 7 extendedWhereUnique; the integration test (Task 6 §3.2) is the gate that confirms this behaves (returns null cross-tenant). If it fails, fall back to findFirst-rewrite (contingency documented in Task 3).
- Commit author `lcdkhoa <lcdkhoa@hotmail.com>`, NO `Co-Authored-By`. Path alias `@/*`→`src/*`.
- Branch stays tsc/build-red until P1c (accepted). P1b gates = the unit tests in `src/lib/tenant/**`, NOT `npm run build`.

---

## File Structure
- `src/lib/tenant/context.ts` — ALS + `TenantContext` type + `runWithTenant` + `getTenantContext` + `tryGetTenantContext`.
- `src/lib/tenant/scoped-models.ts` — `SCOPED_MODELS` (Set<string>) + `isScopedModel(model)`.
- `src/lib/tenant/apply-tenant-scope.ts` — pure `applyTenantScope({model, operation, args, ctx})` → new args or throws (the core logic; fully unit-tested).
- `src/lib/tenant/prisma-extension.ts` — `tenantExtension` (`Prisma.defineExtension`) reading ALS + calling `applyTenantScope`.
- `src/lib/tenant/db.ts` — `getTenantDb()` → singleton `prisma.$extends(tenantExtension)`.
- `src/lib/tenant/resolve.ts` — `getRequestTenant()` Host→tenant (cache + fallback root).
- `src/lib/tenant/tenant-isolation.integration.test.ts` — the 3 real-DB validations (gated; `describe.skip` unless `TENANT_IT_DATABASE_URL` set).

---

### Task 1: Tenant context (AsyncLocalStorage)

**Files:** Create `src/lib/tenant/context.ts`; Test `src/lib/tenant/context.test.ts`.

**Interfaces:**
- Produces: `type TenantContext = { tenantId: string; scope: "tenant" | "platform"; datasourceKey: string }`; `runWithTenant<T>(ctx: TenantContext, fn: () => T): T`; `getTenantContext(): TenantContext` (throws `TenantContextError` if none); `tryGetTenantContext(): TenantContext | undefined`.

- [ ] **Step 1: Write failing test** `context.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { runWithTenant, getTenantContext, tryGetTenantContext, TenantContextError } from "./context";

describe("tenant context", () => {
  it("exposes the context inside runWithTenant", () => {
    const ctx = { tenantId: "t1", scope: "tenant" as const, datasourceKey: "shared" };
    const seen = runWithTenant(ctx, () => getTenantContext());
    expect(seen).toEqual(ctx);
  });
  it("tryGet returns undefined outside a run", () => {
    expect(tryGetTenantContext()).toBeUndefined();
  });
  it("getTenantContext throws outside a run", () => {
    expect(() => getTenantContext()).toThrow(TenantContextError);
  });
  it("isolates nested/parallel contexts", async () => {
    const a = runWithTenant({ tenantId: "A", scope: "tenant", datasourceKey: "shared" }, async () => {
      return tryGetTenantContext()?.tenantId;
    });
    expect(await a).toBe("A");
    expect(tryGetTenantContext()).toBeUndefined();
  });
});
```
- [ ] **Step 2: Run — expect FAIL** (`npx vitest run src/lib/tenant/context.test.ts`) — module not found.
- [ ] **Step 3: Implement** `context.ts`:
```ts
import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

export type TenantScope = "tenant" | "platform";
export type TenantContext = { tenantId: string; scope: TenantScope; datasourceKey: string };

export class TenantContextError extends Error {
  constructor(message = "No tenant context in scope") {
    super(message);
    this.name = "TenantContextError";
  }
}

const storage = new AsyncLocalStorage<TenantContext>();

export function runWithTenant<T>(ctx: TenantContext, fn: () => T): T {
  return storage.run(ctx, fn);
}
export function tryGetTenantContext(): TenantContext | undefined {
  return storage.getStore();
}
export function getTenantContext(): TenantContext {
  const ctx = storage.getStore();
  if (!ctx) throw new TenantContextError();
  return ctx;
}
```
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** `feat(tenancy): tenant AsyncLocalStorage context (P1b)`.

---

### Task 2: Scoped-models allowlist

**Files:** Create `src/lib/tenant/scoped-models.ts`; Test `src/lib/tenant/scoped-models.test.ts`.

**Interfaces:** Produces `SCOPED_MODELS: ReadonlySet<string>` (34 Prisma model names) + `isScopedModel(model: string): boolean`.

- [ ] **Step 1: Failing test:**
```ts
import { describe, it, expect } from "vitest";
import { SCOPED_MODELS, isScopedModel } from "./scoped-models";
describe("scoped models", () => {
  it("has exactly 34 models", () => { expect(SCOPED_MODELS.size).toBe(34); });
  it("includes scoped models", () => {
    for (const m of ["User","Course","Enrollment","Lesson","LiveSession"]) expect(isScopedModel(m)).toBe(true);
  });
  it("excludes global + auth-infra models", () => {
    for (const m of ["Order","Discount","Plan","Account","Session","Verification","Tenant","TenantDomain"]) expect(isScopedModel(m)).toBe(false);
  });
});
```
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3: Implement** — `SCOPED_MODELS` = the 34 PascalCase names matching P1a: `User, Category, CourseSeries, Course, CourseFavorite, LessonNote, CourseInvite, AdminAuditLog, CourseSetting, CourseProctorConfig, CourseCertConfig, Certificate, CertRevocationRequest, Module, Lesson, MediaAsset, Section, Quiz, Question, QuestionOption, BankQuestion, BankQuestionOption, Assignment, Submission, Enrollment, LessonProgress, QuizAttempt, DiscussionMessage, ModuleUnlock, Notification, NotificationReceipt, NotificationPreference, CourseTeacher, LiveSession`. `isScopedModel = (m) => SCOPED_MODELS.has(m)`.
- [ ] **Step 4: Run — expect PASS** (asserts size 34).
- [ ] **Step 5: Commit** `feat(tenancy): scoped-model allowlist (P1b)`.

---

### Task 3: `applyTenantScope` pure core (the heart)

**Files:** Create `src/lib/tenant/apply-tenant-scope.ts`; Test `src/lib/tenant/apply-tenant-scope.test.ts`.

**Interfaces:**
- Consumes: `TenantContext` (Task 1), `isScopedModel` (Task 2).
- Produces: `applyTenantScope(input: { model: string | undefined; operation: string; args: any; ctx: TenantContext | undefined }): any` — returns the (possibly) modified args, or throws `TenantContextError` when a scoped model has no context. Rules:
  - model not scoped (or `undefined`) → return args unchanged.
  - scoped + `ctx === undefined` → **throw** (fail-closed).
  - scoped + `ctx.scope === "platform"` → return args unchanged (super-admin bypass).
  - scoped + tenant scope:
    - read ops with a filter (`findMany, findFirst, findFirstOrThrow, findUnique, findUniqueOrThrow, count, aggregate, groupBy, updateMany, deleteMany, updateManyAndReturn`) → `args.where = { ...(args.where ?? {}), tenantId: ctx.tenantId }`.
    - single-row mutations by unique (`update, delete, upsert`) → same where injection; for `upsert` also inject into `create` data.
    - `create` → `args.data = { ...(args.data ?? {}), tenantId: ctx.tenantId }`.
    - `createMany`/`createManyAndReturn` → map `args.data` array, add `tenantId` to each.
    - unknown/other operation on a scoped model → inject where if `args.where` exists AND data if `args.data` exists (defensive default).

- [ ] **Step 1: Failing test** — cover every branch. Representative cases (write the full set):
```ts
import { describe, it, expect } from "vitest";
import { applyTenantScope } from "./apply-tenant-scope";
import { TenantContextError } from "./context";
const t = { tenantId: "T1", scope: "tenant" as const, datasourceKey: "shared" };
const p = { tenantId: "T1", scope: "platform" as const, datasourceKey: "shared" };

describe("applyTenantScope", () => {
  it("passes through a non-scoped model untouched", () => {
    const args = { where: { id: "o1" } };
    expect(applyTenantScope({ model: "Order", operation: "findMany", args, ctx: t })).toBe(args);
  });
  it("throws fail-closed on a scoped model with no context", () => {
    expect(() => applyTenantScope({ model: "Course", operation: "findMany", args: {}, ctx: undefined })).toThrow(TenantContextError);
  });
  it("platform scope bypasses filtering", () => {
    const args = { where: { id: "c1" } };
    expect(applyTenantScope({ model: "Course", operation: "findMany", args, ctx: p })).toBe(args);
  });
  it("injects tenantId into findMany where", () => {
    const out = applyTenantScope({ model: "Course", operation: "findMany", args: { where: { slug: "x" } }, ctx: t });
    expect(out.where).toEqual({ slug: "x", tenantId: "T1" });
  });
  it("injects tenantId into findUnique where (extendedWhereUnique)", () => {
    const out = applyTenantScope({ model: "Course", operation: "findUnique", args: { where: { id: "c1" } }, ctx: t });
    expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
  });
  it("injects tenantId into create data", () => {
    const out = applyTenantScope({ model: "Course", operation: "create", args: { data: { slug: "x" } }, ctx: t });
    expect(out.data).toEqual({ slug: "x", tenantId: "T1" });
  });
  it("injects tenantId into each createMany element", () => {
    const out = applyTenantScope({ model: "Course", operation: "createMany", args: { data: [{ slug: "a" }, { slug: "b" }] }, ctx: t });
    expect(out.data).toEqual([{ slug: "a", tenantId: "T1" }, { slug: "b", tenantId: "T1" }]);
  });
  it("upsert injects where + create data", () => {
    const out = applyTenantScope({ model: "Course", operation: "upsert", args: { where: { id: "c1" }, create: { slug: "x" }, update: { slug: "y" } }, ctx: t });
    expect(out.where).toEqual({ id: "c1", tenantId: "T1" });
    expect(out.create).toEqual({ slug: "x", tenantId: "T1" });
  });
});
```
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3: Implement** the pure function per the Interfaces rules. Do NOT mutate the input args object for the non-scoped/platform passthrough (return the same reference); for injection, return a shallow-cloned args with a merged `where`/`data` so the original isn't mutated. **Contingency note (do NOT implement unless Task 6 §3.2 fails):** if extendedWhereUnique proves not to filter findUnique at runtime, the extension (Task 4), not this pure fn, will remap `findUnique`→`findFirst`; keep this function's job to inject where/data only.
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** `feat(tenancy): applyTenantScope pure core (P1b)`.

---

### Task 4: Prisma extension + tenant-db factory

**Files:** Create `src/lib/tenant/prisma-extension.ts`, `src/lib/tenant/db.ts`; Test `src/lib/tenant/prisma-extension.test.ts`.

**Interfaces:**
- Consumes: `applyTenantScope` (Task 3), `tryGetTenantContext` (Task 1), `prisma` (`@/lib/prisma`).
- Produces: `tenantExtension` (result of `Prisma.defineExtension`); `getTenantDb()` returns the singleton extended client (cached on `globalThis` like `prisma`). The extension's `$allModels.$allOperations` calls `applyTenantScope({ model, operation, args, ctx: tryGetTenantContext() })` then `query(modifiedArgs)`.

- [ ] **Step 1: Failing test** — verify the extension's operation callback delegates to `applyTenantScope` and runs the query with the modified args, using a fake `query` spy and a `runWithTenant` wrapper. Example:
```ts
import { describe, it, expect, vi } from "vitest";
import { tenantOperationHandler } from "./prisma-extension";
import { runWithTenant } from "./context";

describe("tenant extension operation handler", () => {
  it("injects tenantId then calls query with modified args", async () => {
    const query = vi.fn(async (a) => a);
    const out = await runWithTenant({ tenantId: "T1", scope: "tenant", datasourceKey: "shared" }, () =>
      tenantOperationHandler({ model: "Course", operation: "findMany", args: { where: { slug: "x" } }, query }),
    );
    expect(query).toHaveBeenCalledWith({ where: { slug: "x", tenantId: "T1" } });
    expect(out).toEqual({ where: { slug: "x", tenantId: "T1" } });
  });
  it("fail-closed: scoped model with no context throws before query", async () => {
    const query = vi.fn();
    await expect(
      tenantOperationHandler({ model: "Course", operation: "findMany", args: {}, query }),
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
```
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3: Implement.** Extract `tenantOperationHandler({ model, operation, args, query })` = `query(applyTenantScope({ model, operation, args, ctx: tryGetTenantContext() }))` so it is unit-testable. `prisma-extension.ts`:
```ts
import "server-only";
import { Prisma } from "@prisma/client";
import { applyTenantScope } from "./apply-tenant-scope";
import { tryGetTenantContext } from "./context";

export async function tenantOperationHandler({ model, operation, args, query }:
  { model: string | undefined; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }) {
  return query(applyTenantScope({ model, operation, args, ctx: tryGetTenantContext() }));
}

export const tenantExtension = Prisma.defineExtension({
  name: "tenant-isolation",
  query: { $allModels: { $allOperations: ({ model, operation, args, query }) =>
    tenantOperationHandler({ model, operation, args, query }) } },
});
```
`db.ts`:
```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { tenantExtension } from "./prisma-extension";
const g = globalThis as unknown as { tenantDb?: ReturnType<typeof build> };
function build() { return prisma.$extends(tenantExtension); }
export function getTenantDb() { return (g.tenantDb ??= build()); }
```
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** `feat(tenancy): tenant Prisma extension + getTenantDb factory (P1b)`.

---

### Task 5: `getRequestTenant` (Host → tenant, cached, fallback root)

**Files:** Create `src/lib/tenant/resolve.ts`; Test `src/lib/tenant/resolve.test.ts`.

**Interfaces:**
- Consumes: `prisma` (`@/lib/prisma`) for `TenantDomain` lookup; `next/headers`.
- Produces: `resolveTenantByHost(host: string | null | undefined, lookup: (hostname: string) => Promise<{ tenantId: string; datasourceKey: string } | null>): Promise<TenantContext>` (pure-ish, injectable lookup for testing) → returns `{ tenantId, scope: "tenant", datasourceKey }`, falling back to `{ tenantId: "root", scope: "tenant", datasourceKey: "shared" }` for null/unknown host. Plus `getRequestTenant(): Promise<TenantContext>` that reads `headers()` (`x-forwarded-host` ?? `host`), lowercases/strips port, and calls `resolveTenantByHost` with a 60s in-memory cached DB lookup on `TenantDomain`.

- [ ] **Step 1: Failing test** (`resolve.test.ts`) covers: known host → its tenant; unknown host → root; null host → root; port stripped + lowercased before lookup. Use an injected `lookup` stub (no real DB).
- [ ] **Step 2: Run — expect FAIL.**
- [ ] **Step 3: Implement** `resolveTenantByHost` (pure, injected lookup) + `getRequestTenant` (reads headers, 60s Map cache keyed by hostname → `prisma.tenantDomain.findUnique({ where: { hostname }, select: { tenantId, tenant: { select: { datasourceKey } } } })`). NOTE: `getRequestTenant` uses the RAW `prisma` (resolving tenant is itself a cross-tenant/platform lookup — it must not be tenant-filtered; `TenantDomain` is a global model anyway).
- [ ] **Step 4: Run — expect PASS.**
- [ ] **Step 5: Commit** `feat(tenancy): getRequestTenant Host resolution (P1b)`.

---

### Task 6: Integration test scaffold (gated on a real DB)

**Files:** Create `src/lib/tenant/tenant-isolation.integration.test.ts`.

**Interfaces:** Consumes `getTenantDb`, `runWithTenant`. Gated: the whole suite is `describe.skip` unless `process.env.TENANT_IT_DATABASE_URL` is set (a real Postgres with the P1a schema). It does NOT run in normal CI/unit runs and MUST NOT be marked passing without a real DB.

- [ ] **Step 1: Write the gated suite** with the 3 spike §3 validations, each a real test body (create 2 tenants + rows via a raw client, then assert through `getTenantDb` + `runWithTenant`):
  - isolation: tenant A sees only A's rows (`findMany`, `count`); `updateMany`/`deleteMany` never touch B.
  - `findUnique` by B's row id inside A's context → `null` (validates extendedWhereUnique; if this fails, implement the findFirst-rewrite contingency from Task 3/4).
  - `$transaction` still filters; scoped op with no context throws (fail-closed).
  Wrap in `const RUN = !!process.env.TENANT_IT_DATABASE_URL; (RUN ? describe : describe.skip)("tenant isolation (integration)", () => {...})`.
- [ ] **Step 2: Run** `npx vitest run src/lib/tenant/tenant-isolation.integration.test.ts` — expect it reports **skipped** (0 failures) when the env var is unset. That is the acceptance for P1b (the real run is an owner-gated step, like P1a Task 5, needing a real Postgres).
- [ ] **Step 3: Commit** `test(tenancy): gated tenant-isolation integration suite (P1b)`.

---

## Self-Review
- Spike §5 files all covered (context, scoped-models, apply-tenant-scope, prisma-extension, db, resolve) → Tasks 1–5. ✅
- Spike §3 runtime validations → Task 6 (gated). ✅
- findUnique handling: extendedWhereUnique path (Task 3) + integration gate + documented findFirst contingency. ✅
- Better Auth raw-client caveat: stated in Global Constraints + Task 5 note (getRequestTenant uses raw prisma). Actual auth-server wiring is verified in P1c. ✅
- No placeholders; every code step has full code or exact rules.
- Wiring `runWithTenant` into request boundaries + the 254-call-site sweep + Better-Auth-stays-raw enforcement = **P1c**, intentionally out of P1b scope.
