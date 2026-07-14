# Subscription Detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/account/subscription` shows the plan's start date, expiry date, days remaining and full benefit list — and an admin-granted tier gets a real expiry instead of silently becoming perpetual.

**Architecture:** Three layers, bottom-up. (1) A new nullable `User.tierStartedAt` column, written at every tier transition. (2) A new admin grant chokepoint `grantTierByAdmin` that reuses the existing pure proration math (`computeGrant`, extended with an optional `termDays` override) behind a new `PATCH /api/admin/users/[id]/tier` route, while `tier` is removed from the generic profile PATCH so no path can grant a paid tier without an expiry. (3) Two new client components — `SubscriptionStatusCard` (dates + progress meter) and `PlanBenefits` (feature matrix column for the user's plan) — rendered by the existing `PaymentSection`.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 / PostgreSQL, zod, Vitest (`unit` = node, `dom` = jsdom + Testing Library).

## Global Constraints

- **Spec:** `docs/superpowers/specs/2026-07-13-subscription-detail-design.md`. Read it before starting.
- **i18n is mandatory.** Every user-facing string goes in **both** `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` and is read via `t("…")`. Never hardcode display text in a component.
- **No hardcoded colors/sizes.** Pull from `theme.palette.*` / `theme.typography.*` / `tokens` (`src/styles/color.ts`). The app is light-only — never add `theme.applyStyles("dark", …)`.
- **Never show subscription provenance to the user.** The account page must not reveal whether a tier came from a payment or an admin grant.
- **Reuse shared components.** `ModernButton`, `ModernChip`, `ModernTextField`, `PlanIcon`, `ModernTable` already exist — do not fork near-duplicates.
- **Migrations:** `prisma migrate dev` refuses to run non-interactively here. Hand-author SQL under `prisma/migrations/<timestamp>_<name>/migration.sql` and apply with `npm run db:migrate:deploy`.
- **Definition of done for every task:** `npm run lint` and the task's tests are green. `npm run build` must be green before the final commit.
- **Commit style:** conventional commits, one commit per task.

---

### Task 1: `User.tierStartedAt` column + migration

**Files:**

- Modify: `prisma/schema.prisma` (the `User` model, next to `tierExpiresAt`)
- Create: `prisma/migrations/20260713100000_add_user_tier_started_at/migration.sql`

**Interfaces:**

- Produces: `User.tierStartedAt: Date | null` on the Prisma client — every later task reads or writes it.

- [ ] **Step 1: Add the field to the schema**

In `prisma/schema.prisma`, inside `model User`, directly below the existing `tierExpiresAt` line:

```prisma
  tierExpiresAt     DateTime?   // when the paid tier expires; null = free / never
  tierStartedAt     DateTime?   // start of the CURRENT paid period; null = free. Powers the account progress meter and traces upgrade/downgrade history.
  expiryReminderFor DateTime?   // expiry date a 7-day reminder was already sent for (dedupe)
```

- [ ] **Step 2: Hand-author the migration**

Create `prisma/migrations/20260713100000_add_user_tier_started_at/migration.sql`:

```sql
-- Start of the current paid subscription period. Written at every tier
-- transition (purchase, renewal, upgrade, downgrade, admin grant); nulled on
-- expiry back to free.
ALTER TABLE "littlehouse"."users" ADD COLUMN "tierStartedAt" TIMESTAMP(3);

-- Backfill existing paid users. Best source: the most recent SubscriptionEvent
-- that moved the user ONTO their current tier — exact for anyone who checked out.
UPDATE "littlehouse"."users" u
SET "tierStartedAt" = e."createdAt"
FROM (
  SELECT DISTINCT ON ("userId") "userId", "toTier", "createdAt"
  FROM "littlehouse"."subscription_events"
  ORDER BY "userId", "createdAt" DESC
) e
WHERE e."userId" = u."id"
  AND e."toTier" = u."tier"
  AND u."tier" <> 'free'
  AND u."tierExpiresAt" IS NOT NULL;

-- Fallback for paid users with an expiry but no matching event (legacy rows):
-- assume the canonical 30-day term. Only affects the width of a progress bar,
-- never an entitlement.
UPDATE "littlehouse"."users"
SET "tierStartedAt" = "tierExpiresAt" - INTERVAL '30 days'
WHERE "tier" <> 'free'
  AND "tierExpiresAt" IS NOT NULL
  AND "tierStartedAt" IS NULL;
```

- [ ] **Step 3: Apply the migration and regenerate the client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: the migration applies without prompting, then `Generated Prisma Client`.

- [ ] **Step 4: Verify the client sees the field**

Run: `npm run typecheck`
Expected: exit 0 (no type errors — the field is additive and nothing reads it yet).

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260713100000_add_user_tier_started_at
git commit -m "feat(db): add User.tierStartedAt with backfill from subscription events"
```

---

### Task 2: `termDays` override in the pure grant math

**Files:**

- Modify: `src/lib/subscription-core.ts:11-20` (`GrantInput`), `:75-109` (`computeGrant`)
- Test: `src/lib/subscription-core.test.ts`

**Interfaces:**

- Produces: `GrantInput.termDays?: number` — when set, it replaces `TERM_DAYS[interval]` as the purchased term length. Task 3's `grantTierByAdmin` passes `termDays = months * 30` with `interval: "MONTH"`.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/subscription-core.test.ts`:

```ts
describe("computeGrant with a termDays override (admin grant)", () => {
  const ranks = { free: 0, premium: 1, ultra: 2 };
  const now = new Date("2026-07-13T00:00:00Z");

  it("grants termDays instead of the interval's term to a free user", () => {
    const r = computeGrant({
      now,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "ultra",
      purchasedMonthly: 199000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    expect(r.eventType).toBe("GRANT");
    expect(r.tier).toBe("ultra");
    expect(r.expiresAt).toEqual(new Date("2026-10-11T00:00:00Z")); // now + 90d
  });

  it("extends from the existing expiry when granting the same tier (RENEW)", () => {
    const r = computeGrant({
      now,
      currentTier: "premium",
      currentExpiresAt: new Date("2026-08-12T00:00:00Z"), // 30d left
      currentMonthly: 99000,
      purchasedTier: "premium",
      purchasedMonthly: 99000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    expect(r.eventType).toBe("RENEW");
    expect(r.expiresAt).toEqual(new Date("2026-11-10T00:00:00Z")); // old expiry + 90d
  });

  it("converts leftover value to bonus days when granting a higher tier (UPGRADE)", () => {
    const r = computeGrant({
      now,
      currentTier: "premium",
      currentExpiresAt: new Date("2026-08-12T00:00:00Z"), // 30d left
      currentMonthly: 99000,
      purchasedTier: "ultra",
      purchasedMonthly: 199000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    // bonus = floor(30 * 99000 / 199000) = 14 → now + 90 + 14 = 104d
    expect(r.eventType).toBe("UPGRADE");
    expect(r.expiresAt).toEqual(new Date("2026-10-25T00:00:00Z"));
  });

  it("falls back to the interval term when termDays is omitted", () => {
    const r = computeGrant({
      now,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "premium",
      purchasedMonthly: 99000,
      interval: "MONTH",
      ranks,
    });
    expect(r.expiresAt).toEqual(new Date("2026-08-12T00:00:00Z")); // now + 30d
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run --project unit src/lib/subscription-core.test.ts`
Expected: FAIL — TypeScript rejects `termDays` (it is not on `GrantInput`).

- [ ] **Step 3: Implement the override**

In `src/lib/subscription-core.ts`, add the field to `GrantInput` (after `interval`):

```ts
  interval: string; // "MONTH" | "YEAR"
  /**
   * Override the purchased term length in days. Used by admin grants, which are
   * priced in whole months (1/3/6/12) rather than the two purchasable intervals.
   * When omitted, the term comes from TERM_DAYS[interval] as before.
   */
  termDays?: number;
  ranks: Record<string, number>; // tier → rank
```

Then in `computeGrant`, replace the first two lines of the body:

```ts
export function computeGrant(input: GrantInput): GrantResult {
  const purchasedDays = input.termDays ?? TERM_DAYS[input.interval];
  if (!purchasedDays) throw new Error(`Unknown interval: ${input.interval}`);
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run --project unit src/lib/subscription-core.test.ts`
Expected: PASS — all tests, old and new.

- [ ] **Step 5: Commit**

```bash
git add src/lib/subscription-core.ts src/lib/subscription-core.test.ts
git commit -m "feat(subscription): allow a termDays override in computeGrant"
```

---

### Task 3: Write `tierStartedAt` everywhere + `grantTierByAdmin`

**Files:**

- Modify: `src/lib/subscription.ts` (`applySubscriptionForOrder`, `downgradeByCredit`, `expireDueSubscriptions`; add `grantTierByAdmin`)
- Test: `src/lib/subscription.test.ts`

**Interfaces:**

- Consumes: `GrantInput.termDays` (Task 2), `User.tierStartedAt` (Task 1).
- Produces: `grantTierByAdmin(userId: string, planKey: string, months?: number): Promise<{ tier: string; tierExpiresAt: Date | null; tierStartedAt: Date | null }>` — called by Task 4's route. Throws `DomainError("ADMIN_GRANT_MONTHS_REQUIRED")` when `planKey !== "free"` and `months` is missing.

**Rule for `tierStartedAt` (applies to every write below):** a `RENEW` keeps the existing start (the period continues, so the meter spans the whole accumulated term); every other transition stamps `now`; expiring to free nulls it.

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/subscription.test.ts`:

```ts
describe("grantTierByAdmin", () => {
  it("grants a paid tier with an expiry and a start date, and logs an ADMIN event", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
      tierStartedAt: null,
    });

    const res = await grantTierByAdmin("u1", "ultra", 3);

    expect(res.tier).toBe("ultra");
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "u1" },
        data: expect.objectContaining({
          tier: "ultra",
          tierStartedAt: expect.any(Date),
          tierExpiresAt: expect.any(Date),
          expiryReminderFor: null,
        }),
      }),
    );
    // 3 months = 90 days from now.
    const { tierExpiresAt, tierStartedAt } = prismaMock.user.update.mock.calls[0][0].data;
    expect(Math.round((tierExpiresAt - tierStartedAt) / 86_400_000)).toBe(90);

    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: "ADMIN", toTier: "ultra" }) }),
    );
    expect(invalidateEntitlements).toHaveBeenCalled();
    expect(refreshUserSessionCache).toHaveBeenCalledWith("u1");
  });

  it("keeps the original start date when re-granting the same live tier (RENEW)", async () => {
    const started = new Date(Date.now() - 10 * 86_400_000);
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "premium",
      tierExpiresAt: future,
      tierStartedAt: started,
    });

    await grantTierByAdmin("u1", "premium", 1);

    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toEqual(started);
  });

  it("resets to free by nulling both dates", async () => {
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "ultra",
      tierExpiresAt: future,
      tierStartedAt: new Date(),
    });

    const res = await grantTierByAdmin("u1", "free");

    expect(res).toEqual({ tier: "free", tierExpiresAt: null, tierStartedAt: null });
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { tier: "free", tierExpiresAt: null, tierStartedAt: null, expiryReminderFor: null },
      }),
    );
    expect(prismaMock.subscriptionEvent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: "ADMIN", toTier: "free" }) }),
    );
  });

  it("rejects a paid grant with no duration", async () => {
    await expect(grantTierByAdmin("u1", "premium")).rejects.toThrow("ADMIN_GRANT_MONTHS_REQUIRED");
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});

describe("tierStartedAt bookkeeping", () => {
  it("stamps a start date when an order grants a tier", async () => {
    prismaMock.order.findUniqueOrThrow.mockResolvedValue({
      id: "o1",
      status: "PAID",
      appliedAt: null,
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      discountId: null,
    });
    prismaMock.user.findUniqueOrThrow.mockResolvedValue({
      id: "u1",
      tier: "free",
      tierExpiresAt: null,
      tierStartedAt: null,
    });

    await applySubscriptionForOrder("o1", prismaMock);

    expect(prismaMock.user.update.mock.calls[0][0].data.tierStartedAt).toBeInstanceOf(Date);
  });

  it("clears the start date when a subscription expires", async () => {
    prismaMock.user.findMany.mockResolvedValue([
      { id: "u1", tier: "premium", tierExpiresAt: new Date(0) },
    ]);
    prismaMock.user.updateMany.mockResolvedValue({ count: 1 });

    await expireDueSubscriptions(new Date());

    expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { tier: "free", tierExpiresAt: null, tierStartedAt: null, expiryReminderFor: null },
      }),
    );
  });
});
```

Extend the existing import at the top of the file:

```ts
import {
  applySubscriptionForOrder,
  downgradeByCredit,
  expireDueSubscriptions,
  grantTierByAdmin,
} from "./subscription";
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run --project unit src/lib/subscription.test.ts`
Expected: FAIL — `grantTierByAdmin` is not exported from `./subscription`.

- [ ] **Step 3: Implement the writes and the new grant path**

In `src/lib/subscription.ts`:

(a) In `applySubscriptionForOrder`, widen the user select and stamp the start date. Replace the `tx.user.findUniqueOrThrow` select and the `tx.user.update` call:

```ts
  const user = await tx.user.findUniqueOrThrow({
    where: { id: order.userId },
    select: { id: true, tier: true, tierExpiresAt: true, tierStartedAt: true },
  });
```

```ts
  await tx.user.update({
    where: { id: user.id },
    data: {
      tier: result.tier,
      tierExpiresAt: result.expiresAt,
      // A RENEW continues the current period, so its start is preserved; a GRANT
      // or UPGRADE begins a new one.
      tierStartedAt: result.eventType === "RENEW" ? (user.tierStartedAt ?? now) : now,
      expiryReminderFor: null,
    },
  });
```

(b) In `downgradeByCredit`, the target plan is a brand-new period — add `tierStartedAt: now` to its `tx.user.update` data:

```ts
    await tx.user.update({
      where: { id: user.id },
      data: {
        tier: result.tier,
        tierExpiresAt: result.expiresAt,
        tierStartedAt: now,
        expiryReminderFor: null,
      },
    });
```

(c) In `expireDueSubscriptions`, add `tierStartedAt: null` to the `tx.user.updateMany` data:

```ts
        const { count } = await tx.user.updateMany({
          where: { id: u.id, tier: { not: "free" }, tierExpiresAt: { lt: now } },
          data: {
            tier: "free",
            tierExpiresAt: null,
            tierStartedAt: null,
            expiryReminderFor: null,
          },
        });
```

(d) Append the new grant chokepoint, after `downgradeByCredit`:

```ts
/** Whole months an admin may grant. A month is the canonical 30 days (see subscription-core). */
export const ADMIN_GRANT_MONTHS = [1, 3, 6, 12] as const;

/**
 * Grant (or reset) a tier from the admin console. This is the ONLY way a user
 * may reach a paid tier without an order — and it always sets an expiry, so an
 * admin grant behaves like any other subscription: it expires, the daily cron
 * warns at 7 days, and `effectiveTier` drops it to free on time. Reuses
 * `computeGrant`, so granting on top of a live subscription renews/prorates
 * exactly as a purchase would.
 *
 * `planKey === "free"` is the reset path: clears the tier and both dates.
 */
export async function grantTierByAdmin(
  userId: string,
  planKey: string,
  months?: number,
): Promise<{ tier: string; tierExpiresAt: Date | null; tierStartedAt: Date | null }> {
  if (planKey !== "free" && !months) throw new DomainError("ADMIN_GRANT_MONTHS_REQUIRED");

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, tier: true, tierExpiresAt: true, tierStartedAt: true },
    });
    const now = new Date();

    let next: { tier: string; tierExpiresAt: Date | null; tierStartedAt: Date | null };
    if (planKey === "free") {
      next = { tier: "free", tierExpiresAt: null, tierStartedAt: null };
    } else {
      const { ranks, monthly } = await getPlanContext(tx);
      const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
      const grant = computeGrant({
        now,
        currentTier: curTier,
        currentExpiresAt: curTier === "free" ? null : user.tierExpiresAt,
        currentMonthly: curTier === "free" ? null : (monthly[curTier] ?? 0),
        purchasedTier: planKey,
        purchasedMonthly: monthly[planKey] ?? 0,
        interval: "MONTH",
        termDays: (months as number) * 30,
        ranks,
      });
      next = {
        tier: grant.tier,
        tierExpiresAt: grant.expiresAt,
        tierStartedAt: grant.eventType === "RENEW" ? (user.tierStartedAt ?? now) : now,
      };
    }

    await tx.user.update({
      where: { id: user.id },
      data: { ...next, expiryReminderFor: null },
    });
    await tx.subscriptionEvent.create({
      data: {
        userId: user.id,
        type: "ADMIN",
        fromTier: user.tier ?? "free",
        toTier: next.tier,
        fromExpiresAt: user.tierExpiresAt,
        toExpiresAt: next.tierExpiresAt,
      },
    });
    invalidateEntitlements();
    return next;
  });

  // Better Auth caches the tier in the session snapshot — without this the user
  // keeps their old entitlements until the session refreshes on its own.
  await refreshUserSessionCache(userId);
  return result;
}
```

Add `computeGrant` to the existing `subscription-core` import at the top of the file:

```ts
import { computeDowngrade, computeGrant, effectiveTier } from "@/lib/subscription-core";
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run --project unit src/lib/subscription.test.ts`
Expected: PASS — including the pre-existing tests (widening a `select` and adding a `data` key does not break the `objectContaining` assertions).

- [ ] **Step 5: Commit**

```bash
git add src/lib/subscription.ts src/lib/subscription.test.ts
git commit -m "feat(subscription): track tierStartedAt and add grantTierByAdmin"
```

---

### Task 4: `PATCH /api/admin/users/[id]/tier` + close the perpetual-grant hole

**Files:**

- Create: `src/app/api/admin/users/[id]/tier/route.ts`
- Create: `src/app/api/admin/users/[id]/tier/route.test.ts`
- Modify: `src/lib/validation.ts:1069-1075` (`adminUpdateUserSchema`) — add `adminSetTierSchema`, drop `tier`
- Modify: `src/configs/admin-audit-actions.ts:12-39` — register `"user.tier"`
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` — `admin.audits.actionLabels.user_tier`

**Interfaces:**

- Consumes: `grantTierByAdmin` (Task 3).
- Produces: `PATCH /api/admin/users/[id]/tier` with body `{ tier: "free" | "premium" | "ultra"; months?: 1 | 3 | 6 | 12 }` → `{ success: true, data: { id, tier, tierExpiresAt, tierStartedAt } }`. Task 5's admin UI calls it.

- [ ] **Step 1: Write the failing route test**

Create `src/app/api/admin/users/[id]/tier/route.test.ts`:

```ts
import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../../test/prisma-mock";

/**
 * PATCH /api/admin/users/[id]/tier — admin grants a tier for a fixed number of
 * months. Auth, the audit log and the grant itself are mocked; the zod schema
 * runs for real.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, requireAdmin: vi.fn() };
});
vi.mock("@/lib/admin-audit", () => ({ logAdminAction: vi.fn() }));
vi.mock("@/lib/subscription", () => ({ grantTierByAdmin: vi.fn() }));

import { PATCH } from "./route";
import { AuthError, requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { grantTierByAdmin } from "@/lib/subscription";
import { DomainError } from "@/lib/api-helpers";

const mockedRequireAdmin = vi.mocked(requireAdmin);
const mockedGrant = vi.mocked(grantTierByAdmin);
const mockedAudit = vi.mocked(logAdminAction);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "u1" }) };
const admin = { id: "a1", email: "admin@x.com" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("PATCH /api/admin/users/[id]/tier", () => {
  it("grants the tier for the requested number of months", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "free" });
    const expiresAt = new Date("2026-10-11T00:00:00Z");
    const startedAt = new Date("2026-07-13T00:00:00Z");
    mockedGrant.mockResolvedValue({ tier: "ultra", tierExpiresAt: expiresAt, tierStartedAt: startedAt });

    const res = await PATCH(makeReq({ tier: "ultra", months: 3 }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.tier).toBe("ultra");
    expect(mockedGrant).toHaveBeenCalledWith("u1", "ultra", 3);
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "user.tier", resource: "user", targetId: "u1" }),
    );
  });

  it("resets to free without a duration", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "ultra" });
    mockedGrant.mockResolvedValue({ tier: "free", tierExpiresAt: null, tierStartedAt: null });

    const res = await PATCH(makeReq({ tier: "free" }), params);

    expect(res.status).toBe(200);
    expect(mockedGrant).toHaveBeenCalledWith("u1", "free", undefined);
  });

  it("returns 400 when a paid tier is granted with no duration", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue({ id: "u1", email: "u@x.com", tier: "free" });
    mockedGrant.mockRejectedValue(new DomainError("ADMIN_GRANT_MONTHS_REQUIRED", 400));

    const res = await PATCH(makeReq({ tier: "premium" }), params);
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body).toEqual({ success: false, error: "ADMIN_GRANT_MONTHS_REQUIRED" });
  });

  it("returns 400 on an unknown duration (zod)", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);

    const res = await PATCH(makeReq({ tier: "premium", months: 5 }), params);

    expect(res.status).toBe(400);
    expect(mockedGrant).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown user", async () => {
    mockedRequireAdmin.mockResolvedValue(admin as never);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ tier: "premium", months: 1 }), params);

    expect(res.status).toBe(404);
    expect(mockedGrant).not.toHaveBeenCalled();
  });

  it("returns 403 for a non-admin", async () => {
    mockedRequireAdmin.mockRejectedValue(new AuthError(403, "Admin only"));

    const res = await PATCH(makeReq({ tier: "premium", months: 1 }), params);

    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run --project unit "src/app/api/admin/users/[id]/tier/route.test.ts"`
Expected: FAIL — cannot resolve `./route`.

- [ ] **Step 3: Add the schemas**

In `src/lib/validation.ts`, replace `adminUpdateUserSchema` (currently at :1069) and add the new schema below it:

```ts
// Profile-only. `tier` is deliberately NOT here: a paid tier must always carry an
// expiry, so it can only be set through PATCH /api/admin/users/[id]/tier, which
// routes through grantTierByAdmin. Adding `tier` back here would reintroduce the
// perpetual-grant bug (a paid tier with tierExpiresAt = null).
export const adminUpdateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email(),
  })
  .partial();

export const adminSetTierSchema = z.object({
  tier: z.enum(["free", "premium", "ultra"]),
  months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
});
```

- [ ] **Step 4: Register the audit action**

In `src/configs/admin-audit-actions.ts`, add `"user.tier"` to `ADMIN_AUDIT_ACTIONS`, keeping the list alphabetical (between `"user.delete"` and `"user.unban"`):

```ts
  "user.delete",
  "user.tier",
  "user.unban",
  "user.update",
```

Add the label in both message files, inside `admin.audits.actionLabels` (next to the existing `user_update` entry):

- `src/i18n/messages/vi.ts`: `user_tier: "Đổi gói đăng ký",`
- `src/i18n/messages/en.ts`: `user_tier: "Change subscription",`

- [ ] **Step 5: Write the route**

Create `src/app/api/admin/users/[id]/tier/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { prisma } from "@/lib/prisma";
import { grantTierByAdmin } from "@/lib/subscription";
import { adminSetTierSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/admin/users/[id]/tier ─────────────────────────────────────────
// Grant a subscription tier for a fixed number of months (or reset to free).
// Separate from the profile PATCH on purpose: a paid tier must always be granted
// WITH an expiry, and grantTierByAdmin is the only place that guarantees it.
// Admin-only; audited.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const { tier, months } = adminSetTierSchema.parse(await req.json());

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, tier: true },
    });
    if (!target) return jsonError(404, "User not found");

    const result = await grantTierByAdmin(id, tier, months);

    await logAdminAction({
      actor: admin,
      action: "user.tier",
      resource: "user",
      targetId: id,
      targetLabel: target.email,
      detail: {
        from: target.tier ?? "free",
        to: result.tier,
        months: months ?? null,
        expiresAt: result.tierExpiresAt?.toISOString() ?? null,
      },
    });

    return jsonOk({
      id,
      tier: result.tier,
      tierExpiresAt: result.tierExpiresAt?.toISOString() ?? null,
      tierStartedAt: result.tierStartedAt?.toISOString() ?? null,
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/users/[id]/tier");
  }
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npx vitest run --project unit "src/app/api/admin/users/[id]/tier/route.test.ts"`
Expected: PASS — all six cases.

- [ ] **Step 7: Verify no caller still sends `tier` to the profile PATCH**

Run: `npx tsc --noEmit`
Expected: FAIL in `src/app/admin/users/[id]/UserActionsPanel.tsx` — it still posts `{ name, email, tier }`. That is Task 5's job; leave it. (If typecheck passes because the call site is untyped, confirm by hand that `UserActionsPanel.tsx:97` is the only sender.)

- [ ] **Step 8: Commit**

```bash
git add src/app/api/admin/users/\[id\]/tier src/lib/validation.ts src/configs/admin-audit-actions.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): grant tiers with an expiry via PATCH /api/admin/users/[id]/tier"
```

---

### Task 5: Admin UI — a Subscription section with a duration picker

**Files:**

- Modify: `src/app/admin/users/[id]/UserActionsPanel.tsx` (remove tier from the profile form; add a subscription section)
- Modify: `src/app/admin/users/[id]/page.tsx:37` (select the two new date fields and pass them down)
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` (`admin.detail.*`)

**Interfaces:**

- Consumes: `PATCH /api/admin/users/[id]/tier` (Task 4).

- [ ] **Step 1: Add the i18n keys**

In `src/i18n/messages/vi.ts`, inside `admin.detail`:

```ts
      subscription: "Gói đăng ký",
      subscriptionHint: "Gói trả phí luôn có thời hạn. Cấp thêm khi đang còn hạn sẽ cộng dồn như khi khách tự thanh toán.",
      duration: "Thời hạn",
      months: "{n} tháng",
      currentPeriod: "Kỳ hiện tại: {start} → {end}",
      noPeriod: "Chưa có gói trả phí.",
      saveTier: "Cập nhật gói",
      tierSaved: "Đã cập nhật gói đăng ký.",
```

In `src/i18n/messages/en.ts`, inside `admin.detail`:

```ts
      subscription: "Subscription",
      subscriptionHint: "A paid tier always has an expiry. Granting on top of a live plan stacks the term, exactly as a purchase would.",
      duration: "Duration",
      months: "{n} months",
      currentPeriod: "Current period: {start} → {end}",
      noPeriod: "No paid subscription.",
      saveTier: "Update subscription",
      tierSaved: "Subscription updated.",
```

- [ ] **Step 2: Pass the dates from the server page**

In `src/app/admin/users/[id]/page.tsx`, add to the `select` at :37 (next to `tier: true`):

```ts
      tier: true,
      tierStartedAt: true,
      tierExpiresAt: true,
```

and add to the `user` object handed to `<UserActionsPanel>` (next to `tier: user.tier ?? "free"` at :74):

```tsx
          tier: user.tier ?? "free",
          tierStartedAt: user.tierStartedAt?.toISOString() ?? null,
          tierExpiresAt: user.tierExpiresAt?.toISOString() ?? null,
```

- [ ] **Step 3: Rework the panel**

In `src/app/admin/users/[id]/UserActionsPanel.tsx`:

Extend the user prop type (at :31, next to `tier: string;`):

```ts
  tier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
```

Add the duration state next to the existing `tier` state (:68):

```ts
  const [tier, setTier] = useState(user.tier);
  const [months, setMonths] = useState<number>(1);
```

Declare the duration options at module scope, above the component. Do **not** import `ADMIN_GRANT_MONTHS` from `@/lib/subscription` — that module is `"server-only"`, and importing it into a client component pulls Prisma into the browser bundle and throws at build time:

```ts
/** Mirrors ADMIN_GRANT_MONTHS in @/lib/subscription (server-only, can't be imported here). */
const GRANT_MONTHS = [1, 3, 6, 12] as const;
```

Drop `tier` from the profile save (:95-99):

```ts
  const saveProfile = () =>
    run(
      () => call(`/api/admin/users/${user.id}`, "PATCH", { name, email }),
      t("admin.detail.profileSaved"),
    );

  const saveTier = () =>
    run(
      () =>
        call(`/api/admin/users/${user.id}/tier`, "PATCH", {
          tier,
          ...(tier === "free" ? {} : { months }),
        }),
      t("admin.detail.tierSaved"),
    );
```

Remove the tier `<ModernTextField select>` from the profile `<Paper>` (:204-216), and add a new section immediately after that `</Paper>`:

```tsx
      {/* Subscription — a paid tier is always granted WITH an expiry (see
          grantTierByAdmin); the profile form above can no longer touch it. */}
      <Paper variant="outlined" sx={{ p: 2.5, borderRadius: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 0.5 }}>
          {t("admin.detail.subscription")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("admin.detail.subscriptionHint")}
        </Typography>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {user.tierExpiresAt
            ? t("admin.detail.currentPeriod", {
                start: user.tierStartedAt ? formatDate(user.tierStartedAt, locale) : "—",
                end: formatDate(user.tierExpiresAt, locale),
              })
            : t("admin.detail.noPeriod")}
        </Typography>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <ModernTextField
            select
            label={t("admin.detail.tier")}
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            fullWidth
          >
            {PLAN_KEYS.map((k) => (
              <MenuItem key={k} value={k}>
                {t(`admin.tiers.${k}`)}
              </MenuItem>
            ))}
          </ModernTextField>
          {tier !== "free" && (
            <ModernTextField
              select
              label={t("admin.detail.duration")}
              value={months}
              onChange={(e) => setMonths(Number(e.target.value))}
              fullWidth
            >
              {GRANT_MONTHS.map((m) => (
                <MenuItem key={m} value={m}>
                  {t("admin.detail.months", { n: m })}
                </MenuItem>
              ))}
            </ModernTextField>
          )}
        </Stack>
        <Box sx={{ mt: 2 }}>
          <ModernButton buttonVariant="primary" onClick={saveTier} disabled={busy}>
            {t("admin.detail.saveTier")}
          </ModernButton>
        </Box>
      </Paper>
```

The component already has `const { t } = useTranslation();` — change it to `const { t, locale } = useTranslation();` and add the date helper import:

```ts
import { formatDate } from "@/utils/format";
```

- [ ] **Step 4: Typecheck and lint**

Run: `npm run typecheck && npm run lint`
Expected: exit 0 for both.

- [ ] **Step 5: Verify by hand in the running app**

Run: `npm run dev`, sign in as an admin, open `/admin/users/<id>`, grant ULTRA for 3 months.
Expected: the panel reloads showing `Kỳ hiện tại: <today> → <today + 90d>`, and `/admin/audits` has a `user.tier` row.

- [ ] **Step 6: Commit**

```bash
git add src/app/admin/users/\[id\] src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(admin): grant a tier with a 1/3/6/12-month duration from the user panel"
```

---

### Task 6: `SubscriptionStatusCard` — dates + progress meter

**Files:**

- Create: `src/components/Auth/SubscriptionStatusCard.tsx`
- Create: `src/components/Auth/SubscriptionStatusCard.test.tsx`
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` (`account.payment.*`)

**Interfaces:**

- Produces:

```ts
export interface SubscriptionStatusCardProps {
  tier: string; // effective tier: "free" | "premium" | "ultra"
  tierStartedAt: string | null; // ISO
  tierExpiresAt: string | null; // ISO
}
```

Task 8's `PaymentSection` renders it.

- [ ] **Step 1: Add the i18n keys**

In `src/i18n/messages/vi.ts`, inside `account.payment` (keep the existing keys; `expiresOn`/`daysLeft` stay, they are reused):

```ts
      statusActive: "ĐANG HOẠT ĐỘNG",
      statusExpiring: "SẮP HẾT HẠN",
      statusFree: "MIỄN PHÍ",
      startedOn: "Bắt đầu {date}",
      expiresOnShort: "Hết hạn {date}",
      daysRemaining: "Còn lại {n} ngày",
      renew: "Gia hạn",
      renewNow: "Gia hạn ngay",
      freeForever: "Không giới hạn thời gian sử dụng.",
```

In `src/i18n/messages/en.ts`, inside `account.payment`:

```ts
      statusActive: "ACTIVE",
      statusExpiring: "EXPIRING SOON",
      statusFree: "FREE",
      startedOn: "Started {date}",
      expiresOnShort: "Expires {date}",
      daysRemaining: "{n} days remaining",
      renew: "Renew",
      renewNow: "Renew now",
      freeForever: "No time limit.",
```

- [ ] **Step 2: Write the failing test**

Create `src/components/Auth/SubscriptionStatusCard.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import SubscriptionStatusCard from "./SubscriptionStatusCard";

const iso = (daysFromNow: number) =>
  new Date(Date.now() + daysFromNow * 86_400_000).toISOString();

describe("SubscriptionStatusCard", () => {
  it("shows the plan, days remaining, and both dates when active", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={iso(-43)} tierExpiresAt={iso(47)} />,
      { locale: "en" },
    );

    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.getByText("47 days remaining")).toBeInTheDocument();
    expect(screen.getByText(/^Started /)).toBeInTheDocument();
    expect(screen.getByText(/^Expires /)).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("switches to the expiring state at 7 days or fewer", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="premium" tierStartedAt={iso(-25)} tierExpiresAt={iso(5)} />,
      { locale: "en" },
    );

    expect(screen.getByText("EXPIRING SOON")).toBeInTheDocument();
    expect(screen.getByText("Renew now")).toBeInTheDocument();
  });

  it("renders free with no meter and no dates", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="free" tierStartedAt={null} tierExpiresAt={null} />,
      { locale: "en" },
    );

    expect(screen.getByText("FREE")).toBeInTheDocument();
    expect(screen.getByText("No time limit.")).toBeInTheDocument();
    expect(screen.getByText("Upgrade Now")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("omits the bar and the start date when the start is unknown (legacy row)", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={null} tierExpiresAt={iso(20)} />,
      { locale: "en" },
    );

    expect(screen.getByText("20 days remaining")).toBeInTheDocument();
    expect(screen.getByText(/^Expires /)).toBeInTheDocument();
    expect(screen.queryByText(/^Started /)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows a paid tier with no expiry as active, with no meter (legacy perpetual grant)", () => {
    renderWithProviders(
      <SubscriptionStatusCard tier="ultra" tierStartedAt={null} tierExpiresAt={null} />,
      { locale: "en" },
    );

    expect(screen.getByText("ULTRA")).toBeInTheDocument();
    expect(screen.getByText("ACTIVE")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run --project dom src/components/Auth/SubscriptionStatusCard.test.tsx`
Expected: FAIL — cannot resolve `./SubscriptionStatusCard`.

- [ ] **Step 4: Implement the component**

Create `src/components/Auth/SubscriptionStatusCard.tsx`:

```tsx
"use client";

import { useEffect, useState } from "react";
import { Box, Card, CardContent, LinearProgress, Stack, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import PlanIcon from "@/components/PlanIcon";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { formatDate } from "@/utils/format";

/** Days remaining at or below which we nudge the user to renew — the same
 *  threshold the daily subscription cron emails on. */
const EXPIRING_SOON_DAYS = 7;

export interface SubscriptionStatusCardProps {
  /** Effective tier (already resolved server-side through effectiveTier). */
  tier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
}

/**
 * The plan card on /account/subscription: which plan, how long is left, and the
 * exact period it runs for. Deliberately says nothing about WHERE the plan came
 * from — an admin-granted tier and a purchased one look identical here.
 */
export default function SubscriptionStatusCard({
  tier,
  tierStartedAt,
  tierExpiresAt,
}: SubscriptionStatusCardProps) {
  const { t, locale } = useTranslation();

  // Dates and "days left" are relative to the client clock, so they can't be
  // computed during SSR without a hydration mismatch (the app-wide pattern).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isFree = tier === "free";
  const expiresAt = tierExpiresAt ? new Date(tierExpiresAt) : null;
  const startedAt = tierStartedAt ? new Date(tierStartedAt) : null;

  const daysLeft =
    expiresAt && mounted
      ? Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 86_400_000))
      : 0;
  const expiringSoon = !isFree && expiresAt != null && mounted && daysLeft <= EXPIRING_SOON_DAYS;

  // The meter needs both ends of the period. A legacy row with no start date
  // still gets its day count and expiry — we just don't draw a bar we can't size.
  const showMeter = !isFree && expiresAt != null && mounted;
  const showBar = showMeter && startedAt != null && expiresAt.getTime() > startedAt.getTime();
  const elapsedPct = showBar
    ? Math.min(
        100,
        Math.max(
          0,
          ((Date.now() - (startedAt as Date).getTime()) /
            (expiresAt.getTime() - (startedAt as Date).getTime())) *
            100,
        ),
      )
    : 0;

  const statusLabel = isFree
    ? t("account.payment.statusFree")
    : expiringSoon
      ? t("account.payment.statusExpiring")
      : t("account.payment.statusActive");

  return (
    <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
      <CardContent sx={{ p: 4 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={3}
          sx={{ justifyContent: "space-between", alignItems: { xs: "flex-start", sm: "center" } }}
        >
          <Stack direction="row" spacing={2.5} sx={{ alignItems: "center" }}>
            <Box
              sx={{
                p: 2,
                borderRadius: `${tokens.radius.sm}px`,
                bgcolor: isFree ? "neutral.50" : "warning.50",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <PlanIcon tier={tier} size={40} />
            </Box>
            <Stack spacing={0.5}>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ textTransform: "uppercase", fontWeight: 700 }}
              >
                {t("account.payment.title")}
              </Typography>
              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 800, fontFamily: "var(--font-display)" }}
                >
                  {tier.toUpperCase()}
                </Typography>
                {mounted && (
                  <ModernChip
                    size="small"
                    tone={isFree ? "neutral" : expiringSoon ? "warning" : "success"}
                    label={statusLabel}
                  />
                )}
              </Stack>
              {isFree && (
                <Typography variant="body2" color="text.secondary">
                  {t("account.payment.freeForever")}
                </Typography>
              )}
            </Stack>
          </Stack>

          <Stack direction="row" spacing={1}>
            {isFree ? (
              <ModernButton
                buttonVariant="primary"
                href="/pricing"
                sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
              >
                {t("account.payment.upgradeNow")}
              </ModernButton>
            ) : (
              <>
                <ModernButton
                  buttonVariant="primary"
                  href={`/upgrade?plan=${tier}`}
                  sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
                >
                  {expiringSoon ? t("account.payment.renewNow") : t("account.payment.renew")}
                </ModernButton>
                <ModernButton
                  buttonVariant="secondary"
                  href="/pricing"
                  sx={{ py: 1.2, px: 3, borderRadius: `${tokens.radius.sm}px` }}
                >
                  {t("account.payment.changePlan")}
                </ModernButton>
              </>
            )}
          </Stack>
        </Stack>

        {showMeter && (
          <Box
            sx={{
              mt: 3,
              p: 2,
              borderRadius: `${tokens.radius.sm}px`,
              bgcolor: expiringSoon ? "error.50" : "neutral.50",
            }}
          >
            <Typography
              variant="body1"
              sx={{ fontWeight: 600, color: expiringSoon ? "error.dark" : "text.primary" }}
            >
              {t("account.payment.daysRemaining", { n: daysLeft })}
            </Typography>
            {showBar && (
              <LinearProgress
                variant="determinate"
                value={elapsedPct}
                color={expiringSoon ? "error" : "primary"}
                sx={{ mt: 1, height: 8, borderRadius: 999 }}
              />
            )}
            <Stack direction="row" spacing={3} sx={{ mt: 1.25, flexWrap: "wrap" }}>
              {startedAt && (
                <Typography variant="body2" color="text.secondary">
                  {t("account.payment.startedOn", { date: formatDate(startedAt, locale) })}
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary">
                {t("account.payment.expiresOnShort", {
                  date: formatDate(expiresAt as Date, locale),
                })}
              </Typography>
            </Stack>
          </Box>
        )}
      </CardContent>
    </Card>
  );
}
```

(`ModernButtonVariant` is `"primary" | "secondary" | "ghost" | "son" | "straw"` — `src/components/ModernButton/index.tsx:7` — so `secondary` is the correct lower-emphasis variant next to the primary CTA.)

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run --project dom src/components/Auth/SubscriptionStatusCard.test.tsx`
Expected: PASS — all five cases.

- [ ] **Step 6: Commit**

```bash
git add src/components/Auth/SubscriptionStatusCard.tsx src/components/Auth/SubscriptionStatusCard.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(account): SubscriptionStatusCard with period dates and a progress meter"
```

---

### Task 7: `PlanBenefits` — what the plan includes

**Files:**

- Create: `src/components/Auth/PlanBenefits.tsx`
- Create: `src/components/Auth/PlanBenefits.test.tsx`
- Modify: `src/i18n/messages/vi.ts` + `src/i18n/messages/en.ts` (`account.payment.*`, `features.names.course_backup_restore`)

**Interfaces:**

- Produces:

```ts
export interface PlanBenefit {
  key: string; // FEATURE_REGISTRY key, e.g. "max_private_courses"
  category: string; // FeatureCategory value, e.g. "teaching"
  valueType: "boolean" | "number" | "enum";
  unit: string | null;
  value: boolean | number | string; // resolved for THIS user's plan
}
export interface PlanBenefitsProps {
  tier: string;
  benefits: PlanBenefit[];
}
```

Task 8's page builds the `benefits` array server-side and `PaymentSection` renders it.

- [ ] **Step 1: Add the i18n keys**

`src/i18n/messages/vi.ts` — inside `account.payment`:

```ts
      benefitsTitle: "Gói {plan} của bạn bao gồm",
      benefitNone: "Không có",
      comparePlans: "So sánh các gói",
```

and inside `features.names` (this key exists in the registry but has no label — the benefits list would otherwise render a raw key):

```ts
      course_backup_restore: "Sao lưu & khôi phục khóa học",
```

`src/i18n/messages/en.ts` — inside `account.payment`:

```ts
      benefitsTitle: "Your {plan} plan includes",
      benefitNone: "Not included",
      comparePlans: "Compare plans",
```

and inside `features.names`:

```ts
      course_backup_restore: "Course backup & restore",
```

> Check `features.names` in **both** files for any other registry key that is missing a label (compare against `FEATURE_REGISTRY` in `src/configs/features.ts`) and add it the same way.

- [ ] **Step 2: Write the failing test**

Create `src/components/Auth/PlanBenefits.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import PlanBenefits, { type PlanBenefit } from "./PlanBenefits";

const benefits: PlanBenefit[] = [
  {
    key: "max_private_courses",
    category: "teaching",
    valueType: "number",
    unit: "course",
    value: 1000,
  },
  {
    key: "max_students_per_course",
    category: "teaching",
    valueType: "number",
    unit: "student",
    value: 999999,
  },
  { key: "autosave", category: "authoring", valueType: "boolean", unit: null, value: true },
  {
    key: "quiz_import_docx",
    category: "authoring",
    valueType: "boolean",
    unit: null,
    value: false,
  },
];

describe("PlanBenefits", () => {
  it("renders the plan name in the heading", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    expect(screen.getByText("Your ULTRA plan includes")).toBeInTheDocument();
  });

  it("renders a number value with its unit, and a huge number as unlimited", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    expect(screen.getByText("1000 course")).toBeInTheDocument();
    // `pricing.unlimited` is lowercase in en.ts:2084 ("unlimited") / vi.ts:2052.
    expect(screen.getByText("unlimited")).toBeInTheDocument();
  });

  it("marks a disabled boolean feature as not included", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    expect(screen.getByText("Not included")).toBeInTheDocument();
  });

  it("groups features under their category headings, in registry order", () => {
    renderWithProviders(<PlanBenefits tier="ultra" benefits={benefits} />, { locale: "en" });
    const headings = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Teaching", "Authoring"]);
  });

  it("links to the pricing comparison", () => {
    renderWithProviders(<PlanBenefits tier="free" benefits={benefits} />, { locale: "en" });
    expect(screen.getByRole("link", { name: /Compare plans/ })).toHaveAttribute("href", "/pricing");
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run --project dom src/components/Auth/PlanBenefits.test.tsx`
Expected: FAIL — cannot resolve `./PlanBenefits`.

- [ ] **Step 4: Implement the component**

Create `src/components/Auth/PlanBenefits.tsx`:

```tsx
"use client";

import Link from "next/link";
import CheckIcon from "@mui/icons-material/Check";
import { Box, Card, CardContent, Stack, Typography } from "@mui/material";
import { FEATURE_CATEGORY_ORDER } from "@/configs/features";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";

/** A number this large or larger reads as "unlimited" — the same convention
 *  /pricing uses (PricingTable.tsx), so the two surfaces never disagree. */
const UNLIMITED_THRESHOLD = 999_999;

export interface PlanBenefit {
  key: string;
  category: string;
  valueType: "boolean" | "number" | "enum";
  unit: string | null;
  value: boolean | number | string;
}

export interface PlanBenefitsProps {
  tier: string;
  benefits: PlanBenefit[];
}

/**
 * "What does my plan actually give me" — the feature matrix column for the
 * user's own plan, grouped by category. Values are resolved server-side on the
 * plan (never with the admin bypass), so this shows the PLAN's entitlements.
 */
export default function PlanBenefits({ tier, benefits }: PlanBenefitsProps) {
  const { t } = useTranslation();

  const groups = FEATURE_CATEGORY_ORDER.map((category) => ({
    category,
    items: benefits.filter((b) => b.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <Card variant="outlined" sx={{ borderRadius: `${tokens.radius.md}px` }}>
      <CardContent sx={{ p: 4 }}>
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
          {t("account.payment.benefitsTitle", { plan: tier.toUpperCase() })}
        </Typography>

        {groups.map((group) => (
          <Box key={group.category} sx={{ mt: 2.5 }}>
            <Typography
              variant="subtitle2"
              component="h3"
              color="text.secondary"
              sx={{ textTransform: "uppercase", fontWeight: 800, letterSpacing: "0.06em" }}
            >
              {t(`features.category.${group.category}`)}
            </Typography>
            {group.items.map((b) => (
              <Stack
                key={b.key}
                direction="row"
                spacing={2}
                sx={{
                  justifyContent: "space-between",
                  alignItems: "center",
                  py: 1,
                  borderBottom: "1px dashed",
                  borderColor: "divider",
                  "&:last-of-type": { borderBottom: 0 },
                }}
              >
                <Typography variant="body2">{t(`features.names.${b.key}`)}</Typography>
                <BenefitValue benefit={b} />
              </Stack>
            ))}
          </Box>
        ))}

        <Box sx={{ mt: 3 }}>
          <Typography
            component={Link}
            href="/pricing"
            variant="body2"
            sx={{ fontWeight: 700, color: "primary.main", textDecoration: "none" }}
          >
            {t("account.payment.comparePlans")} →
          </Typography>
        </Box>
      </CardContent>
    </Card>
  );
}

function BenefitValue({ benefit }: { benefit: PlanBenefit }) {
  const { t } = useTranslation();

  if (benefit.valueType === "boolean") {
    return benefit.value ? (
      <CheckIcon color="success" fontSize="small" />
    ) : (
      <Typography variant="body2" color="text.disabled" sx={{ fontWeight: 600 }}>
        {t("account.payment.benefitNone")}
      </Typography>
    );
  }

  if (benefit.valueType === "number") {
    const n = Number(benefit.value);
    return (
      <Typography variant="body2" sx={{ fontWeight: 700, color: "primary.main" }}>
        {n >= UNLIMITED_THRESHOLD
          ? t("pricing.unlimited")
          : `${n}${benefit.unit ? ` ${benefit.unit}` : ""}`}
      </Typography>
    );
  }

  return (
    <Typography variant="body2" sx={{ fontWeight: 700, color: "primary.main" }}>
      {String(benefit.value)}
    </Typography>
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run --project dom src/components/Auth/PlanBenefits.test.tsx`
Expected: PASS — all five cases.

- [ ] **Step 6: Commit**

```bash
git add src/components/Auth/PlanBenefits.tsx src/components/Auth/PlanBenefits.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(account): PlanBenefits — the plan's feature matrix column, grouped by category"
```

---

### Task 8: Wire the page together

**Files:**

- Modify: `src/app/account/subscription/page.tsx` (fetch the catalog, pass the new props)
- Modify: `src/components/Auth/PaymentSection.tsx` (drop the inline tier card, render the two new components)

**Interfaces:**

- Consumes: `SubscriptionStatusCard` (Task 6), `PlanBenefits` + `PlanBenefit` (Task 7), `User.tierStartedAt` (Task 1).

- [ ] **Step 1: Build the benefits server-side**

In `src/app/account/subscription/page.tsx`, add the imports:

```ts
import { FEATURE_REGISTRY, type FeatureDef } from "@/configs/features";
import { getCatalog } from "@/lib/entitlements";
import { resolveValue } from "@/lib/entitlements-core";
import type { PlanBenefit } from "@/components/Auth/PlanBenefits";
```

After `const userTier = …` (:91), resolve every registry feature on the user's plan:

```ts
  // Resolve the whole registry on the user's PLAN — note isAdmin: false even for
  // an admin: this card describes what the plan grants, not the viewer's bypass.
  const { catalog } = await getCatalog();
  const benefits: PlanBenefit[] = (Object.values(FEATURE_REGISTRY) as FeatureDef[]).map((def) => ({
    key: def.key,
    category: def.category,
    valueType: def.type,
    unit: def.unit ?? null,
    value: resolveValue(catalog, def.key, { planKey: userTier, isAdmin: false }),
  }));
```

Then pass the new props to `<PaymentSection>`:

```tsx
      <PaymentSection
        userTier={userTier}
        tierStartedAt={user?.tierStartedAt?.toISOString() ?? null}
        tierExpiresAt={user?.tierExpiresAt?.toISOString() ?? null}
        benefits={benefits}
        orders={orders.map((o) => ({
          id: o.id,
          orderCode: o.orderCode,
          planKey: o.planKey,
          interval: o.interval,
          amount: o.amount,
          provider: o.provider,
          status: o.status,
          createdAt: o.createdAt.toISOString(),
        }))}
      />
```

- [ ] **Step 2: Render the new components in `PaymentSection`**

In `src/components/Auth/PaymentSection.tsx`:

Replace the props interface (:25-29):

```ts
interface PaymentSectionProps {
  userTier: string;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
  benefits: PlanBenefit[];
  orders: OrderData[];
}
```

Update the signature and drop the now-dead tier-card state (`remainingDays`, `daysLeft`, `isUltra`); `mounted` stays — the order table still needs it:

```ts
export default function PaymentSection({
  userTier,
  tierStartedAt,
  tierExpiresAt,
  benefits,
  orders,
}: PaymentSectionProps) {
```

Add the imports and drop the ones that only the old card used (`Box` and `Card`/`CardContent` may still be needed by the table cells — let the linter tell you):

```ts
import PlanBenefits, { type PlanBenefit } from "@/components/Auth/PlanBenefits";
import SubscriptionStatusCard from "@/components/Auth/SubscriptionStatusCard";
```

Replace the whole `{/* Tier status card */}` `<Card>` block (:104-163) with:

```tsx
      <SubscriptionStatusCard
        tier={userTier}
        tierStartedAt={tierStartedAt}
        tierExpiresAt={tierExpiresAt}
      />

      <PlanBenefits tier={userTier} benefits={benefits} />
```

Leave the history heading, the empty state, and `ModernTable` exactly as they are.

- [ ] **Step 3: Typecheck, lint, and run the full suite**

Run: `npm run typecheck && npm run lint && npm run test`
Expected: exit 0 for all three. (`QuizEditor.test.tsx` has one known-flaky pre-existing failure — if that specific test fails, it is unrelated to this work.)

- [ ] **Step 4: Verify in the running app**

Run: `npm run dev`, then as an admin grant yourself ULTRA for 3 months at `/admin/users/<id>`, and open `/account/subscription`.
Expected: the card reads `ULTRA` + `ĐANG HOẠT ĐỘNG`, "Còn lại 90 ngày", a progress bar, `Bắt đầu <today> · Hết hạn <today+90d>`; below it the ULTRA benefits grouped by category; below that the transaction table. Switch the language toggle to EN and confirm every string translates.

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/app/account/subscription/page.tsx src/components/Auth/PaymentSection.tsx
git commit -m "feat(account): show plan period and benefits on /account/subscription"
```

---

### Task 9: Record the decision

**Files:**

- Modify: `docs/learning-platform-redesign.md` (Decision Log — append after the last entry, currently D-174 or later; use the next free number)

- [ ] **Step 1: Append the decision entry**

Match the formatting of the surrounding entries:

```markdown
- **D-<next>. Subscription detail on /account/subscription + admin grants always expire (2026-07-13).**
  A customer on an admin-granted ULTRA saw only the word "ULTRA": `PATCH /api/admin/users/[id]`
  wrote `User.tier` and nothing else, so `tierExpiresAt` stayed null and the account page's expiry
  line (guarded on it) never rendered. Fixed at the root: `tier` is removed from
  `adminUpdateUserSchema`, and the only way to reach a paid tier without an order is now
  `grantTierByAdmin` via `PATCH /api/admin/users/[id]/tier`, which takes a duration (1/3/6/12
  months), reuses `computeGrant` (extended with a `termDays` override) so stacking on a live plan
  prorates exactly like a purchase, writes an `ADMIN` `SubscriptionEvent`, and is audited as
  `user.tier`. A new `User.tierStartedAt` column (backfilled from `SubscriptionEvent`) records the
  start of the current period at every transition — a RENEW keeps the original start, expiry nulls
  it. `/account/subscription` now renders `SubscriptionStatusCard` (plan, status chip, days
  remaining, progress meter, start/expiry dates; warning tone at ≤7 days — the cron's reminder
  threshold) and `PlanBenefits` (the registry resolved on the user's plan, grouped by
  `FEATURE_CATEGORY_ORDER`). Provenance (admin grant vs purchase) is deliberately never shown to
  the user.
```

- [ ] **Step 2: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: record the subscription-detail decision in the Decision Log"
```

---

## Self-review notes

- **Spec coverage:** §3 data model → Task 1 + Task 3. §4 admin grant (core override, `grantTierByAdmin`, route, schema removal, admin UI) → Tasks 2, 3, 4, 5. §5 UI (status card, benefits, degenerate states, i18n) → Tasks 6, 7, 8. §6 testing → tests live inside Tasks 2, 3, 4, 6, 7. §7 risks → `refreshUserSessionCache` is asserted in Task 3's test; the `adminUpdateUserSchema` removal is Task 4 Step 3.
- **Naming consistency:** `grantTierByAdmin(userId, planKey, months)` returns `{ tier, tierExpiresAt, tierStartedAt }` — used identically in Tasks 3, 4. `PlanBenefit` is defined in Task 7 and consumed in Task 8. `GrantInput.termDays` is defined in Task 2 and consumed in Task 3.
- **Not covered on purpose:** per-limit usage counters, a yearly price toggle, and any surfacing of grant provenance — all explicitly out of scope in the spec.
