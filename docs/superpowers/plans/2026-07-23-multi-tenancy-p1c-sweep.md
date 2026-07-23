# Multi-tenancy P1c — The Sweep (wire enforcement into every request path) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route every request-scoped DB access through the tenant-scoped Prisma client (`getTenantDb()`) inside an established tenant context, so the P1b enforcement core actually protects every query — and bring the branch back to `npm run build` green with behavior unchanged (single `root` tenant).

**Architecture:** Two request-boundary wrappers establish an AsyncLocalStorage tenant context per entry point — `withTenant` (a HOF for API route handlers, mirroring the existing `withFeature`) and `runRequestTenant` (for Server-Component page/layout bodies). Because the root layout does DB work *before* React renders `{children}`, ALS context does **not** propagate layout→page, so **every** entry point wraps its own body. No-Host system endpoints (cron, payment IPN, VietQR webhook) run under **platform scope** (`runAsPlatform`) because they legitimately act cross-tenant on unique-id-keyed rows. Auth infrastructure that runs outside any request context (Better Auth adapter/hooks, session cache, the tenant resolver itself) stays on the raw `prisma` client — an explicit allowlist enforced by a CI guard.

**Tech Stack:** Next.js 16 App Router (RSC + route handlers), Prisma 7 (`$extends` client extension), `node:async_hooks` AsyncLocalStorage, Vitest.

## Global Constraints

- **Behavior must not change.** After P1c the app runs exactly as one tenant (`root`). No user-visible difference. (North Star §8 P1 acceptance; P1-foundation §5.)
- **No new schema, no migration.** P1c is code-only. (P1a already shipped the schema.)
- **Better Auth keeps the RAW client**, never the `$extends`-wrapped one. (P1b spike, ledger line 58.)
- **Raw-`prisma` allowlist (the ONLY files that may `import { prisma } from "@/lib/prisma"`):** `src/lib/prisma.ts`, `src/lib/tenant/resolve.ts`, `src/lib/tenant/db.ts`, `src/lib/auth-server.ts`, `src/lib/session-cache.ts`. Everything else on a request path uses `getTenantDb()`.
- **Coverage ratchet must not drop** (D-202); every new file in `src/lib/tenant/**` and `scripts/**` needs a co-located `.test.ts`. Do not lower any threshold.
- **Tenant is resolved ONLY from Host via the DB allowlist** — never from cookie/query/body. (North Star §3.)
- **Commits authored `lcdkhoa <lcdkhoa@hotmail.com>`, NO `Co-Authored-By:` trailer.** (CLAUDE.md.)
- **`tsc`/`build` stays RED until the final task.** Per-batch gates are the batch's own typecheck + affected tests + the raw-prisma guard count going down — NOT `npm run build`. (Same regime as P1a/P1b; owner accepted.)
- Branch: `feat/multi-tenancy-foundation`. Base commit before Task 1: `e03f5cd`.

---

## Design decisions locked (rationale for reviewers)

**D-C1 — API route boundary = `withTenant` HOF.** Node route handlers bypass the Edge proxy, so the real tenant resolution is Node-side. Each handler export is wrapped: `export const GET = withTenant(async (req, ctx) => {…})`. `withTenant` resolves `getRequestTenant()` then `runWithTenant(ctx, () => handler(req, ctx))`. It does **not** swallow errors — handlers keep their own `try/catch → handleApiError`. Composes with `withFeature`: `withTenant(withFeature(KEY, handler))`.

**D-C2 — Page/layout boundary = wrap the body in `runRequestTenant`.** The root layout awaits `getCurrentUser()`/`getEntitlementSnapshot()` *before* returning `{children}`, and React renders children in a separate async context, so context set in the layout would not reach pages. Therefore each `page.tsx` default export and `layout.tsx` wraps its own body: `return runRequestTenant(async () => { …original body… })`. Loaders (`src/utils/get-*.ts`) do **not** self-wrap — they inherit the caller page's ALS context through awaits.

**D-C3 — No-Host system endpoints run under platform scope.** `cron/subscriptions`, `payments/[provider]/ipn`, `payments/vietqr/webhook` are called by Vercel/gateways with no trustworthy tenant Host and legitimately operate on rows keyed by unique id across tenants. They wrap in `runAsPlatform(() => …)` (scope `"platform"` → extension bypasses the tenant filter, exactly the super-admin path) and use `getTenantDb()`. This is safe because Order/SubscriptionEvent are **global** (not scoped) and the only scoped touch is `User` update-by-unique-id.

**D-C4 — Raw-prisma allowlist + CI guard.** `session-cache.ts` touches `User` (scoped) but is invoked from Better Auth session hooks that run with **no** ALS context; switching it to `getTenantDb()` would throw fail-closed, so it stays raw. Same for the Better Auth adapter/hooks in `auth-server.ts`, the resolver `resolve.ts`, and `prisma.ts`/`db.ts` themselves. A guard script (`scripts/check-tenant-db-usage.ts`) fails CI if any file **outside** the allowlist imports the raw client — this is what makes "no forgotten DB path" enforceable.

> **Non-scoped-model safety net:** `applyTenantScope` returns args unchanged for any model NOT in `SCOPED_MODELS` **before** it checks for context (`apply-tenant-scope.ts:47`). So `getTenantDb()` queries against global models (`Plan`, `Order`, `Discount`, `Feature`, …) never throw even with no context. Only scoped-model queries require context. This is why `entitlements.ts` (reads global `Plan*`) is safe under `getTenantDb()` even when called from a context-less Better Auth hook.

---

## File structure

**New files:**
- `src/lib/tenant/with-tenant.ts` — `withTenant` (route HOF), `runRequestTenant` (page/layout), `runAsPlatform` (system endpoints). One responsibility: request-boundary tenant establishment.
- `src/lib/tenant/with-tenant.test.ts` — unit tests for all three helpers.
- `scripts/check-tenant-db-usage.ts` — raw-prisma allowlist guard.
- `scripts/check-tenant-db-usage.test.ts` — unit test for the guard's pure core.

**Modified (grouped into conversion batches, 120 files total):**
- Loaders: `src/utils/get-course.ts`, `get-course-overview.ts`, `get-course-player.ts`, `get-course-readiness.ts`, `get-instructor.ts`.
- Libs (request-path): `entitlements.ts`, `subscription.ts`, `discounts.ts`, `media-assets.ts`, `media-storage.ts`, `media-usage.ts`, `course-backup-export.ts`, `course-backup-restore.ts`, `course-backup-access.ts`. **Raw (unchanged):** `session-cache.ts`.
- API routes under `src/app/api/**` (excluding auth) — see per-task file lists.
- Pages/layout under `src/app/**` — see Task 13 list.
- `package.json` (add `test:tenant-db` script), CI wiring in the final task.

---

## Task 1: Request-boundary helpers (`withTenant`, `runRequestTenant`)

**Files:**
- Create: `src/lib/tenant/with-tenant.ts`
- Test: `src/lib/tenant/with-tenant.test.ts`

**Interfaces:**
- Consumes: `getRequestTenant` from `./resolve`; `runWithTenant`, `TenantContext` from `./context`.
- Produces:
  - `withTenant<Ctx>(handler: (req: NextRequest, ctx: Ctx) => Promise<Response>): (req: NextRequest, ctx: Ctx) => Promise<Response>`
  - `runRequestTenant<T>(fn: () => Promise<T>): Promise<T>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/tenant/with-tenant.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

const resolved = { tenantId: "root", scope: "tenant" as const, datasourceKey: "shared" };
vi.mock("./resolve", () => ({ getRequestTenant: vi.fn(async () => resolved) }));

import { getRequestTenant } from "./resolve";
import { getTenantContext } from "./context";
import { withTenant, runRequestTenant } from "./with-tenant";

beforeEach(() => vi.clearAllMocks());

describe("withTenant", () => {
  it("runs the handler inside the resolved tenant context", async () => {
    let seen: string | undefined;
    const handler = vi.fn(async () => {
      seen = getTenantContext().tenantId;
      return new Response("ok");
    });
    const wrapped = withTenant(handler);
    const res = await wrapped({} as never, {} as never);
    expect(seen).toBe("root");
    expect(await res.text()).toBe("ok");
    expect(getRequestTenant).toHaveBeenCalledOnce();
  });

  it("passes req and ctx through to the handler", async () => {
    const handler = vi.fn(async () => new Response("x"));
    const req = { url: "http://t/x" } as never;
    const routeCtx = { params: Promise.resolve({ id: "1" }) } as never;
    await withTenant(handler)(req, routeCtx);
    expect(handler).toHaveBeenCalledWith(req, routeCtx);
  });

  it("does NOT swallow handler errors (handler owns its try/catch)", async () => {
    const boom = new Error("boom");
    await expect(withTenant(async () => { throw boom; })({} as never, {} as never)).rejects.toBe(boom);
  });
});

describe("runRequestTenant", () => {
  it("runs fn inside the resolved context and returns its value", async () => {
    const out = await runRequestTenant(async () => `t=${getTenantContext().tenantId}`);
    expect(out).toBe("t=root");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/lib/tenant/with-tenant.test.ts`
Expected: FAIL — `Cannot find module './with-tenant'`.

- [ ] **Step 3: Write the implementation**

```ts
// src/lib/tenant/with-tenant.ts
import "server-only";
import type { NextRequest } from "next/server";
import { runWithTenant } from "./context";
import { getRequestTenant } from "./resolve";

/**
 * withTenant: HOF for API route handlers. Resolves the request's tenant from
 * Host and runs the handler inside that AsyncLocalStorage context so every
 * `getTenantDb()` query is auto-scoped. Mirrors `withFeature`. Does NOT catch
 * errors — handlers keep their own try/catch → handleApiError. Compose with
 * withFeature: `withTenant(withFeature(KEY, handler))`.
 */
export function withTenant<Ctx>(
  handler: (req: NextRequest, ctx: Ctx) => Promise<Response>,
): (req: NextRequest, ctx: Ctx) => Promise<Response> {
  return async (req, ctx) => {
    const tenant = await getRequestTenant();
    return runWithTenant(tenant, () => handler(req, ctx));
  };
}

/**
 * runRequestTenant: establishes the request's tenant context around a Server
 * Component page/layout body. Wrap the WHOLE body: the root layout resolves DB
 * before returning children and React renders children in a separate async
 * context, so context set in the layout does not reach pages — each entry
 * point wraps its own body.
 */
export async function runRequestTenant<T>(fn: () => Promise<T>): Promise<T> {
  const tenant = await getRequestTenant();
  return runWithTenant(tenant, fn);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/lib/tenant/with-tenant.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/tenant/with-tenant.ts src/lib/tenant/with-tenant.test.ts
git commit -m "feat(tenancy): withTenant + runRequestTenant request-boundary helpers (P1c)"
```

---

## Task 2: Platform-scope helper + convert the 3 no-Host system endpoints

**Files:**
- Modify: `src/lib/tenant/with-tenant.ts` (add `runAsPlatform`)
- Modify: `src/lib/tenant/with-tenant.test.ts` (add `runAsPlatform` test)
- Modify: `src/lib/subscription.ts` (`prisma` → `getTenantDb()`; it is called from both platform endpoints and request paths)
- Modify: `src/app/api/cron/subscriptions/route.ts`
- Modify: `src/app/api/payments/[provider]/ipn/route.ts`
- Modify: `src/app/api/payments/vietqr/webhook/route.ts`
- Test: any existing `.test.ts` for the above (update mocks from `@/lib/prisma` to `@/lib/tenant/db`)

**Interfaces:**
- Consumes: `runWithTenant` from `./context`.
- Produces: `runAsPlatform<T>(fn: () => Promise<T>): Promise<T>` — runs `fn` under `{ tenantId: "platform", scope: "platform", datasourceKey: "shared" }`.

- [ ] **Step 1: Write the failing test** (append to `with-tenant.test.ts`)

```ts
import { runAsPlatform } from "./with-tenant";
import { getTenantContext } from "./context";

describe("runAsPlatform", () => {
  it("runs fn under platform scope (filter-bypass)", async () => {
    const scope = await runAsPlatform(async () => getTenantContext().scope);
    expect(scope).toBe("platform");
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/lib/tenant/with-tenant.test.ts`
Expected: FAIL — `runAsPlatform is not a function`.

- [ ] **Step 3: Add `runAsPlatform`**

```ts
// append to src/lib/tenant/with-tenant.ts
import { runWithTenant } from "./context";

const PLATFORM_CONTEXT = { tenantId: "platform", scope: "platform" as const, datasourceKey: "shared" };

/**
 * runAsPlatform: runs `fn` under platform scope, where the tenant extension
 * bypasses the tenantId filter. ONLY for system endpoints with no trustworthy
 * tenant Host that legitimately act cross-tenant on unique-id-keyed rows: the
 * subscription cron and the payment IPN/webhook callbacks (D-C3).
 */
export async function runAsPlatform<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(PLATFORM_CONTEXT, fn);
}
```

- [ ] **Step 4: Convert `subscription.ts`**

Replace `import { prisma } from "@/lib/prisma";` with `import { getTenantDb } from "@/lib/tenant/db";`. Add `const prisma = getTenantDb();` at the top of each exported function that uses it (or once at module load — but prefer per-call `getTenantDb()` so the singleton is resolved lazily). Simplest mechanical rule: replace the import, then add `const db = getTenantDb();` and replace `prisma.` → `db.` within each function. `$transaction` stays: `db.$transaction(...)`.

- [ ] **Step 5: Wrap the 3 endpoints in `runAsPlatform` and swap to `getTenantDb()`**

For `cron/subscriptions/route.ts`, `payments/[provider]/ipn/route.ts`, `payments/vietqr/webhook/route.ts`: replace the raw-prisma import with `import { getTenantDb } from "@/lib/tenant/db";`, add `const db = getTenantDb();` where needed, `prisma.` → `db.`, and wrap the handler body:

```ts
// cron example
import { runAsPlatform } from "@/lib/tenant/with-tenant";
export async function GET(req: NextRequest) {
  return runAsPlatform(async () => {
    // …original body, using db = getTenantDb()…
  });
}
```

For the IPN/webhook, wrap inside the existing `processIpn`/handler entry so the whole flow (including `applySubscriptionForOrder`) runs under platform scope.

- [ ] **Step 6: Update affected route tests**

Any `.test.ts` for these three routes / for subscription that does `vi.mock("@/lib/prisma", …)` must now `vi.mock("@/lib/tenant/db", () => ({ getTenantDb: () => mockDb }))`. Keep the same mock DB shape.

- [ ] **Step 7: Run tests + typecheck the touched files**

Run: `npx vitest run src/lib/tenant/with-tenant.test.ts src/lib/subscription.test.ts src/app/api/payments src/app/api/cron`
Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "subscription|cron|ipn|vietqr|with-tenant" || echo "no new errors in touched files"`
Expected: touched-file tests PASS; no NEW tsc errors originating in the touched files (repo-wide tsc still red by design).

- [ ] **Step 8: Commit**

```bash
git add src/lib/tenant/with-tenant.ts src/lib/tenant/with-tenant.test.ts src/lib/subscription.ts src/app/api/cron src/app/api/payments/[provider] src/app/api/payments/vietqr
git commit -m "feat(tenancy): runAsPlatform + wire cron/IPN/webhook under platform scope (P1c)"
```

---

## Task 3: Raw-prisma allowlist CI guard

**Files:**
- Create: `scripts/check-tenant-db-usage.ts`
- Test: `scripts/check-tenant-db-usage.test.ts`
- Modify: `package.json` (add `"test:tenant-db": "tsx scripts/check-tenant-db-usage.ts"`)

**Interfaces:**
- Produces: `findRawPrismaViolations(files: { path: string; content: string }[]): string[]` (pure core — returns paths outside the allowlist that import the raw client) and a `main()` that globs `src/**` and exits non-zero listing violations.

- [ ] **Step 1: Write the failing test**

```ts
// scripts/check-tenant-db-usage.test.ts
import { describe, it, expect } from "vitest";
import { findRawPrismaViolations, ALLOWLIST } from "./check-tenant-db-usage";

describe("findRawPrismaViolations", () => {
  it("flags a non-allowlisted file importing the raw client", () => {
    const v = findRawPrismaViolations([
      { path: "src/app/api/courses/route.ts", content: `import { prisma } from "@/lib/prisma";` },
    ]);
    expect(v).toEqual(["src/app/api/courses/route.ts"]);
  });
  it("allows every allowlisted file", () => {
    const files = ALLOWLIST.map((p) => ({ path: p, content: `import { prisma } from "@/lib/prisma";` }));
    expect(findRawPrismaViolations(files)).toEqual([]);
  });
  it("ignores files that don't import the raw client", () => {
    expect(findRawPrismaViolations([
      { path: "src/app/api/x/route.ts", content: `import { getTenantDb } from "@/lib/tenant/db";` },
    ])).toEqual([]);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/check-tenant-db-usage.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the guard**

```ts
// scripts/check-tenant-db-usage.ts
import { globSync } from "glob";
import { readFileSync } from "node:fs";

/** Files permitted to import the raw `@/lib/prisma` client (D-C4). */
export const ALLOWLIST = [
  "src/lib/prisma.ts",
  "src/lib/tenant/resolve.ts",
  "src/lib/tenant/db.ts",
  "src/lib/auth-server.ts",
  "src/lib/session-cache.ts",
];

const RAW_IMPORT = /from\s+["']@\/lib\/prisma["']/;

export function findRawPrismaViolations(files: { path: string; content: string }[]): string[] {
  const allow = new Set(ALLOWLIST.map((p) => p.replace(/\\/g, "/")));
  return files
    .filter((f) => RAW_IMPORT.test(f.content) && !allow.has(f.path.replace(/\\/g, "/")))
    .map((f) => f.path.replace(/\\/g, "/"))
    .sort();
}

function main() {
  const paths = globSync("src/**/*.{ts,tsx}", { ignore: ["**/*.test.ts", "**/*.test.tsx"] });
  const files = paths.map((p) => ({ path: p, content: readFileSync(p, "utf8") }));
  const violations = findRawPrismaViolations(files);
  if (violations.length) {
    console.error(`Raw @/lib/prisma import outside allowlist (${violations.length}):`);
    for (const v of violations) console.error(`  ${v}`);
    process.exit(1);
  }
  console.log("tenant-db guard: OK (no raw prisma imports outside allowlist)");
}

if (process.argv[1]?.endsWith("check-tenant-db-usage.ts")) main();
```

- [ ] **Step 4: Run test (green) + run the guard (expected RED, tracks burn-down)**

Run: `npx vitest run scripts/check-tenant-db-usage.test.ts` → PASS (3 tests).
Run: `npx tsx scripts/check-tenant-db-usage.ts; echo "exit=$?"` → exits 1, lists ~114 current violations. **This count is the burn-down tracker for Tasks 4–13.**

- [ ] **Step 5: Add npm script + commit**

Add to `package.json` scripts: `"test:tenant-db": "tsx scripts/check-tenant-db-usage.ts"`.

```bash
git add scripts/check-tenant-db-usage.ts scripts/check-tenant-db-usage.test.ts package.json
git commit -m "feat(tenancy): raw-prisma allowlist guard (burn-down tracker for P1c) (P1c)"
```

---

## Conversion batches (Tasks 4–13) — shared transformation rules

Each batch applies the **same mechanical transformation** to its file list, then verifies. Do NOT reproduce every diff; apply the rule:

**Rule R1 — loaders & libs (no self-wrap):** replace `import { prisma } from "@/lib/prisma";` with `import { getTenantDb } from "@/lib/tenant/db";`. At the top of each function that used `prisma`, add `const db = getTenantDb();` and replace `prisma.` → `db.`. (These inherit context from their caller.)

**Rule R2 — API routes:** apply R1, then wrap each exported handler: `export const GET = withTenant(async (req, ctx) => { …original… });` (convert `export async function GET(...)` to a `const` HOF form). If the route already uses `withFeature`, nest: `withTenant(withFeature(KEY, handler))`. Import `withTenant` from `@/lib/tenant/with-tenant`.

**Rule R3 — pages/layout:** apply R1 for any inline `prisma.` use, then wrap the whole body:
```ts
export default async function Page(props: Props) {
  return runRequestTenant(async () => {
    // …original body, returning JSX…
  });
}
```
Import `runRequestTenant` from `@/lib/tenant/with-tenant`. `generateMetadata`/`generateStaticParams` that hit the DB wrap the same way.

**Rule R4 — tests:** any batch file's `.test.ts(x)` that mocks `@/lib/prisma` switches to mocking `@/lib/tenant/db` (`vi.mock("@/lib/tenant/db", () => ({ getTenantDb: () => mockDb }))`) with the same mock shape. Route tests that call the handler directly still work because `withTenant` resolves `getRequestTenant()` — mock it: `vi.mock("@/lib/tenant/resolve", () => ({ getRequestTenant: async () => ({ tenantId: "root", scope: "tenant", datasourceKey: "shared" }) }))`, or mock `@/lib/tenant/with-tenant` to pass-through.

**Per-batch verification (every batch):**
- [ ] Run the batch's affected tests: `npx vitest run <batch test globs>` → PASS.
- [ ] Typecheck touched files: `npx tsc --noEmit 2>&1 | grep <batch dir>` → no NEW errors from the batch.
- [ ] Guard burn-down: `npx tsx scripts/check-tenant-db-usage.ts` → violation count dropped by exactly the batch's file count.
- [ ] Commit: `git add <batch files> && git commit -m "refactor(tenancy): route <batch> through getTenantDb (P1c)"`.

---

## Task 4: Loaders — `src/utils/get-*.ts` (Rule R1)

**Files:** `src/utils/get-course.ts`, `src/utils/get-course-overview.ts`, `src/utils/get-course-player.ts`, `src/utils/get-course-readiness.ts`, `src/utils/get-instructor.ts` (+ their `.test.ts` per R4).

Apply R1. Verify per the shared block. Commit.

## Task 5: Request-path libs (Rule R1)

**Files:** `src/lib/entitlements.ts`, `src/lib/discounts.ts`, `src/lib/media-assets.ts`, `src/lib/media-storage.ts`, `src/lib/media-usage.ts`, `src/lib/course-backup-export.ts`, `src/lib/course-backup-restore.ts`, `src/lib/course-backup-access.ts` (+ `.test.ts` per R4). **`subscription.ts` already done in Task 2. `session-cache.ts` stays RAW (allowlist) — do not touch.**

Apply R1. Note: `entitlements.ts` is imported by the layout and by Better Auth hooks — it only queries global `Plan*` models, which the extension passes through with no context (safety net above), so `getTenantDb()` is safe there. Verify per the shared block. Commit.

## Task 6: `src/app/api/courses/**` routes (Rule R2)

**Files:** `courses/route.ts`, `courses/[id]/route.ts`, `courses/[id]/modules/route.ts`, `courses/[id]/enroll/route.ts`, `courses/[id]/favorite/route.ts`, `courses/[id]/settings/route.ts`, `courses/[id]/proctor/route.ts`, `courses/[id]/notes/route.ts`, `courses/[id]/announcements/route.ts`, `courses/[id]/sessions/route.ts`, `courses/[id]/teachers/route.ts`, `courses/[id]/teachers/[userId]/route.ts`, `courses/[id]/invites/route.ts`, `courses/[id]/invites/[inviteId]/route.ts`, `courses/[id]/certificate/route.ts`, `courses/[id]/certificate/issued/route.ts`, `courses/[id]/certificate/revoke-request/route.ts` (+ tests per R4). Apply R2. Verify. Commit.

## Task 7: `src/app/api/lessons/**` routes (Rule R2)

**Files:** `lessons/[id]/route.ts`, `lessons/[id]/progress/route.ts`, `lessons/[id]/resume/route.ts`, `lessons/[id]/notes/route.ts`, `lessons/[id]/discussion/route.ts`, `lessons/[id]/assignment/route.ts`, `lessons/[id]/submissions/route.ts`, `lessons/[id]/submissions/upload/route.ts`, `lessons/[id]/quiz/route.ts`, `lessons/[id]/quiz/start/route.ts`, `lessons/[id]/quiz/submit/route.ts`, `lessons/[id]/quiz/check/route.ts` (+ tests per R4). Apply R2. Verify. Commit.

## Task 8: `src/app/api/modules/**` + `sections/**` routes (Rule R2)

**Files:** `modules/[id]/route.ts`, `modules/[id]/lessons/route.ts`, `modules/[id]/sections/route.ts`, `modules/[id]/unlock/route.ts`, `sections/[id]/route.ts` (+ tests per R4). Apply R2. Verify. Commit.

## Task 9: `src/app/api/media/**` routes (Rule R2)

**Files:** `media/assets/route.ts`, `media/assets/[id]/route.ts`, `media/assets/[id]/replace/route.ts`, `media/audio-upload-url/route.ts`, `media/video/create/route.ts`, `media/video/[id]/status/route.ts`. **Update `media/video/create/route.test.ts` and `media/audio-upload-url/route.test.ts` per R4** (they currently mock `@/lib/prisma`). Apply R2. Verify. Commit.

## Task 10: `src/app/api/admin/**` routes (Rule R2)

**Files:** `admin/audit/route.ts`, `admin/audit-logs/route.ts`, `admin/certificates/[code]/revoke/route.ts`, `admin/courses/[id]/reset-progress/route.ts`, `admin/discounts/route.ts`, `admin/discounts/[id]/route.ts`, `admin/features/route.ts`, `admin/features/[id]/route.ts`, `admin/orders/route.ts`, `admin/orders/[orderCode]/status/route.ts`, `admin/plan-features/route.ts`, `admin/plans/route.ts`, `admin/plans/[id]/route.ts`, `admin/users/[id]/route.ts`, `admin/users/[id]/ban/route.ts`, `admin/users/[id]/reset-password/route.ts`, `admin/users/[id]/role/route.ts`, `admin/users/[id]/sessions/revoke/route.ts`, `admin/users/[id]/tier/route.ts` (+ tests per R4). Apply R2 — admins operate within their (root) tenant; `requirePermission` already grants admin cross-row bypass, and tenant scope stays `"tenant"` (admin-in-tenant per North Star §4/#4). Verify. Commit.

## Task 11: Remaining API routes (Rule R2)

**Files:** `account/certs/[courseId]/route.ts`, `account/courses/route.ts`, `account/profile/route.ts`, `account/role/route.ts`, `bank/questions/route.ts`, `bank/questions/[id]/route.ts`, `bank/questions/import-docx/route.ts`, `notes/[id]/route.ts`, `notifications/route.ts`, `discussion/[id]/route.ts`, `series/route.ts`, `sessions/[id]/route.ts`, `submissions/[id]/route.ts`, `teacher-invites/[id]/respond/route.ts`, `device-link/route.ts`, `device-link/[requestId]/route.ts`, `device-link/[requestId]/approve/route.ts` (+ tests per R4). Apply R2. Verify. Commit.

## Task 12: Payment request routes (Rule R2)

**Files:** `payments/checkout/route.ts`, `payments/orders/[orderCode]/status/route.ts`, `payments/orders/by-id/[orderId]/route.ts`, `payments/discounts/validate/route.ts` (+ tests per R4). **NOT** the IPN/webhook (Task 2, platform scope). Apply R2 — these are user-facing with a Host. Verify. Commit.

## Task 13: Pages, layout & remaining app files (Rule R3 + R1)

**Files (wrap body per R3, or R1 for non-page modules):**
- Pages: `src/app/page.tsx`, `src/app/pricing/page.tsx`, `src/app/upgrade/page.tsx`, `src/app/verify/[code]/page.tsx`, `src/app/account/subscription/page.tsx`, `src/app/my-learning/notes/page.tsx`, `src/app/courses/page.tsx`, `src/app/courses/[slug]/page.tsx`, `src/app/courses/[slug]/learn/page.tsx`, `src/app/teach/page.tsx`, `src/app/teach/students/page.tsx`, `src/app/teach/courses/[id]/page.tsx`, `src/app/teach/courses/[id]/gradebook/page.tsx`, `src/app/teach/lessons/[id]/page.tsx`, `src/app/teach/lessons/[id]/submissions/page.tsx`, `src/app/admin/courses/page.tsx`, `src/app/admin/courses/[id]/page.tsx`, `src/app/admin/users/page.tsx`, `src/app/admin/users/[id]/page.tsx`, `src/app/admin/plans/page.tsx`, `src/app/admin/discounts/page.tsx`, `src/app/admin/certificates/page.tsx`, `src/app/admin/notifications/page.tsx`.
- Layout: `src/app/layout.tsx` — wrap the body (`getRequestBrand`/`getCurrentUser`/`getEntitlementSnapshot`/`getThemePreference`) in `runRequestTenant` so the layout's own scoped reads (via those helpers) have context. `generateMetadata` reads only brand (global) — leave unwrapped unless it hits a scoped model.
- Non-page modules (R1): `src/app/my-learning/data.ts`, `src/app/courses/components/player-chrome.ts`, `src/app/sitemap.ts` (sitemap has no request context/headers → if `getRequestTenant` throws off-request, use `runAsPlatform` for the sitemap build instead).

(+ page `.test.tsx` per R4.) Verify per the shared block. Commit.

> **Sitemap note:** `sitemap.ts` runs at build/revalidate time without request headers. `getRequestTenant()` falls back to `root` when there's no Host (`resolve.ts:26`), so R3 is safe; but if `headers()` throws outside a request, wrap in `runAsPlatform` and list only `root`/PUBLIC content. Pick whichever the test proves works; document the choice in the commit.

---

## Task 14: Full green + guard + docs (Definition of Done)

**Files:** CI config (`.github/workflows/*` if present) to add `npm run test:tenant-db`; `.superpowers/sdd/progress.md`; `docs/changelogs.html` (D-232); MEMORY pointer.

- [ ] **Step 1: Guard passes (zero violations)**

Run: `npx tsx scripts/check-tenant-db-usage.ts` → prints `tenant-db guard: OK`. If any remain, they were missed — convert them (they belong to a batch) or justify adding to `ALLOWLIST` with a written reason.

- [ ] **Step 2: Full typecheck + build green**

Run: `rm -rf .next && npm run build`
Expected: build SUCCEEDS (the ~136 P1a/P1b-deferred tsc errors are now resolved because every `create()`/query goes through the extended client and tenantId is injected, not hand-passed). Fix any residual type errors (e.g. a `create` that still needs no explicit `tenantId` because the extension injects it — confirm the Prisma types accept the omission, since the extension adds it at runtime; if the generated types still require `tenantId` on `create`, that is a real gap — see risk note).

- [ ] **Step 3: Full test suite + coverage ratchet**

Run: `npm test` then `npm run test:coverage:ratchet`
Expected: all green; coverage not below `coverage-baseline.json`. Add tests for any new uncovered branches in `with-tenant.ts` / the guard.

- [ ] **Step 4: Wire the guard into CI + package `test` aggregation** (mirror how `test:features`/`test:new-files` are wired). Commit config.

- [ ] **Step 5: Update the ledger** (`.superpowers/sdd/progress.md`): add a `## P1c COMPLETE` section — every request path routed through `getTenantDb`, boundary wrappers in place, guard green, build green, behavior unchanged (single root tenant). Note remaining Phase-1 items: P1a Task 5b (prod apply after P3005 fix) + real integration run (`TENANT_IT_DATABASE_URL`).

- [ ] **Step 6: Decision Log D-232** — append to `docs/changelogs.html` `DECISIONS[]`: P1c shipped (the sweep), the four wiring decisions (D-C1..D-C4), raw-prisma allowlist + guard. Reference D-230/D-231.

- [ ] **Step 7: MEMORY pointer** — update `multi-tenancy-epic.md`: P1c BUILT (branch build-green again), guard enforces the chokepoint; NEXT = P1a Task 5b (prod) + integration run, then P2.

- [ ] **Step 8: Final commit**

```bash
git add -A
git commit -m "chore(tenancy): P1c done — build green, tenant-db guard in CI, ledger+D-232 (P1c)"
```

---

## Risks & mitigations

- **Prisma generated types may still require `tenantId` on `create`/`connect`** even though the extension injects it at runtime. If so, `create({ data: {…} })` won't typecheck without `tenantId`. Mitigation: confirm during Task 6 (first route batch with a `create`). If types demand it, the cleanest fix is a small typed helper or `satisfies`-cast at create sites, OR mark `tenantId` optional-with-default in the schema relation — decide then and apply uniformly (this would be a finding to surface, not silently cast everywhere).
- **ALS context not propagating into an awaited RSC loader.** Mitigation: Task 4 loaders have tests; add one integration-style assertion that a page-wrapped call sees context. If propagation fails in Next 16 RSC, fall back to self-wrapping loaders (R1→R3) — but the standard `runWithTenant(ctx, () => asyncFn())` propagates through awaits, so this is low-risk.
- **A missed DB path leaks cross-tenant.** Mitigation: the Task 3 guard is exhaustive over `src/**`; build-green + guard-green is the gate. Anything added to `ALLOWLIST` needs a written reason.
- **Route tests calling handlers directly** now go through `withTenant` → `getRequestTenant` → `headers()`/DB. Mitigation: R4 mocks `getRequestTenant` (or `next/headers`). Establish the mock pattern once in Task 6 and reuse.
- **Full-parallel vitest + v8 flakes** on the giant editors (known, see MEMORY). Mitigation: verify a flaky suite green in isolation; the number is still real.

## Self-review

- **Spec coverage:** P1-foundation §1 items 3 (context+extension — wired here), 4 (datasource factory `getTenantDb` — used everywhere here), 5 (`getRequestTenant` — consumed by both wrappers), the "no `import { prisma }` on request path" acceptance (§5, Task 3 guard + Task 14) — all covered. Migration/backfill (item 6) is P1a; isolation tests (item 7) are the gated suite (owner-gated real DB) + Task 1/loader unit tests here.
- **Placeholder scan:** transformation rules R1–R4 are concrete; file lists are exact and exhaustive (120 files = the inventory). No "add error handling"/"similar to"/TBD.
- **Type consistency:** `withTenant`, `runRequestTenant`, `runAsPlatform`, `getTenantDb`, `getRequestTenant`, `runWithTenant`, `findRawPrismaViolations`, `ALLOWLIST` used consistently across tasks.
