# Payment Integration — Phase 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the tested backend primitives for MoMo+VNPay billing — DB models, seeded prices, the pure proration/lifecycle core, the DB subscription service, and the two signed gateway adapters — with no user-facing flow yet.

**Architecture:** Additive Prisma models (`PlanPrice`, `Order`, `SubscriptionEvent` + two `User` columns). A **pure** core (`subscription-core.ts`) holds all proration math (Google time-proration via a canonical monthly daily-rate) and is unit-tested with `tsx`. A thin DB service (`subscription.ts`) applies grants/downgrades/expiry. Each gateway is a `PaymentProvider` adapter doing signed URL building + signature verification.

**Tech Stack:** Next.js 16, Prisma 7 (PostgreSQL, schema `littlehouse`, `@prisma/adapter-pg`), TypeScript, Node `crypto` (HMAC), `tsx` test scripts. No test runner — tests are standalone `tsx` scripts.

## Global Constraints

- All new tables/columns live in the `littlehouse` Postgres schema: `@@schema("littlehouse")`, plural snake_case `@@map`.
- Migrations: this DB environment is **non-interactive**. Hand-author migration SQL under `prisma/migrations/<timestamp>_<name>/migration.sql` (additive only here), apply with `npm run db:migrate:deploy`, then `npm run db:generate`.
- Money is **VND integers** (no decimals). Currency string defaults to `"VND"`.
- Path alias `@/*` → `src/*`. Server-only modules start with `import "server-only";` (except files imported by `tsx` test scripts / seed — see notes).
- Proration day-rate convention: **canonical daily rate = plan MONTH price ÷ 30**, used for ALL conversions regardless of interval. Term length: `MONTH = 30` days, `YEAR = 365` days. Conversions round **down** to whole days (user-favorable).
- Keep `npm run lint` and `npm run build` green. Run `npm run format` before each commit.
- Plan keys: `free` (rank 0) < `premium` (rank 1) < `ultra` (rank 2). Intervals: `"MONTH" | "YEAR"`.

---

### Task 1: Prisma models + migration

**Files:**

- Modify: `prisma/schema.prisma` (add 3 models, 2 `User` columns + 2 relations)
- Create: `prisma/migrations/20260630030000_add_payment_models/migration.sql` (timestamp must sort AFTER the existing `20260630020000_quiz_attempt`)

**Interfaces:**

- Produces: Prisma models `PlanPrice`, `Order`, `SubscriptionEvent`; `User.tierExpiresAt: DateTime?`, `User.expiryReminderFor: DateTime?`; relations `User.orders`, `User.subscriptionEvents`, `Plan.prices`.

- [ ] **Step 1: Add the two `User` columns + relations**

In `model User` (after the `tier` field and the existing relations block), add:

```prisma
  tierExpiresAt     DateTime?   // when the paid tier expires; null = free / never
  expiryReminderFor DateTime?   // expiry date a 7-day reminder was already sent for (dedupe)
  orders            Order[]
  subscriptionEvents SubscriptionEvent[]
```

- [ ] **Step 2: Add `prices` relation to `Plan`**

In `model Plan`, alongside `features PlanFeature[]`, add:

```prisma
  prices      PlanPrice[]
```

- [ ] **Step 3: Add the three new models**

Append after the `PlanFeature` model:

```prisma
// Source of truth for purchasable prices, per plan per interval. Free plan has no rows.
// Checkout amount and the canonical daily-rate are read from here (see payment spec §3,§6).
model PlanPrice {
  id        String   @id @default(cuid())
  planId    String
  plan      Plan     @relation(fields: [planId], references: [id], onDelete: Cascade)
  interval  String                          // "MONTH" | "YEAR"
  amount    Int                             // VND
  currency  String   @default("VND")
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([planId, interval])
  @@map("plan_prices")
  @@schema("littlehouse")
}

// One purchase attempt. State machine: PENDING → PAID | FAILED | EXPIRED | CANCELED.
model Order {
  id            String    @id @default(cuid())
  orderCode     String    @unique           // our ref → vnp_TxnRef / momo orderId
  userId        String
  user          User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  planKey       String
  interval      String                       // "MONTH" | "YEAR"
  amount        Int                           // VND, server-computed snapshot
  currency      String    @default("VND")
  provider      String                        // "MOMO" | "VNPAY"
  status        String    @default("PENDING")
  gatewayTxnRef String?
  rawPayload    Json?
  paidAt        DateTime?
  appliedAt     DateTime?                      // set when tier granted — guards double-apply
  expiresAt     DateTime                       // payment-link TTL (~15 min)
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  @@index([userId])
  @@index([status])
  @@map("orders")
  @@schema("littlehouse")
}

// Audit log of every tier/expiry change — including downgrades (which have no Order).
model SubscriptionEvent {
  id            String   @id @default(cuid())
  userId        String
  user          User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  type          String                         // GRANT | RENEW | UPGRADE | DOWNGRADE | EXPIRE | ADMIN
  fromTier      String?
  toTier        String?
  fromExpiresAt DateTime?
  toExpiresAt   DateTime?
  orderId       String?
  createdAt     DateTime @default(now())
  @@index([userId])
  @@map("subscription_events")
  @@schema("littlehouse")
}
```

- [ ] **Step 4: Hand-author the migration SQL**

Create `prisma/migrations/20260630030000_add_payment_models/migration.sql`:

```sql
-- PlanPrice
CREATE TABLE "littlehouse"."plan_prices" (
  "id" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "interval" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'VND',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "plan_prices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "plan_prices_planId_interval_key" ON "littlehouse"."plan_prices"("planId", "interval");
ALTER TABLE "littlehouse"."plan_prices"
  ADD CONSTRAINT "plan_prices_planId_fkey" FOREIGN KEY ("planId")
  REFERENCES "littlehouse"."plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Order
CREATE TABLE "littlehouse"."orders" (
  "id" TEXT NOT NULL,
  "orderCode" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "planKey" TEXT NOT NULL,
  "interval" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'VND',
  "provider" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "gatewayTxnRef" TEXT,
  "rawPayload" JSONB,
  "paidAt" TIMESTAMP(3),
  "appliedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "orders_orderCode_key" ON "littlehouse"."orders"("orderCode");
CREATE INDEX "orders_userId_idx" ON "littlehouse"."orders"("userId");
CREATE INDEX "orders_status_idx" ON "littlehouse"."orders"("status");
ALTER TABLE "littlehouse"."orders"
  ADD CONSTRAINT "orders_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SubscriptionEvent
CREATE TABLE "littlehouse"."subscription_events" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "fromTier" TEXT,
  "toTier" TEXT,
  "fromExpiresAt" TIMESTAMP(3),
  "toExpiresAt" TIMESTAMP(3),
  "orderId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "subscription_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "subscription_events_userId_idx" ON "littlehouse"."subscription_events"("userId");
ALTER TABLE "littlehouse"."subscription_events"
  ADD CONSTRAINT "subscription_events_userId_fkey" FOREIGN KEY ("userId")
  REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- User columns
ALTER TABLE "littlehouse"."users" ADD COLUMN "tierExpiresAt" TIMESTAMP(3);
ALTER TABLE "littlehouse"."users" ADD COLUMN "expiryReminderFor" TIMESTAMP(3);
```

- [ ] **Step 5: Apply migration + regenerate client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: "All migrations have been successfully applied." then "Generated Prisma Client". No errors.

- [ ] **Step 6: Verify the client typechecks the new models**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: exits 0 (no errors). (Confirms `prisma.planPrice`, `prisma.order`, `prisma.subscriptionEvent` exist on the client.)

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(payment): add PlanPrice, Order, SubscriptionEvent models + tier expiry columns"
```

---

### Task 2: Seed `PlanPrice` rows

**Files:**

- Modify: `prisma/seed-content/plans.ts` (add `SEED_PLAN_PRICES`)
- Modify: `prisma/seed.ts` (add `seedPlanPrices()`; call it in `main`)

**Interfaces:**

- Consumes: `SEED_PLANS` (existing), Prisma `planPrice` model (Task 1).
- Produces: `SEED_PLAN_PRICES: { planKey: string; interval: "MONTH" | "YEAR"; amount: number }[]`.

- [ ] **Step 1: Add `SEED_PLAN_PRICES` to `prisma/seed-content/plans.ts`**

Append at the end of the file:

```ts
/** Purchasable prices per plan per interval (VND). Yearly ≈ 20% off (10 months). */
export const SEED_PLAN_PRICES: { planKey: string; interval: "MONTH" | "YEAR"; amount: number }[] = [
  { planKey: "premium", interval: "MONTH", amount: 99000 },
  { planKey: "premium", interval: "YEAR", amount: 990000 }, // 99k × 10
  { planKey: "ultra", interval: "MONTH", amount: 199000 },
  { planKey: "ultra", interval: "YEAR", amount: 1990000 }, // 199k × 10
];
```

- [ ] **Step 2: Add `seedPlanPrices()` to `prisma/seed.ts`**

Update the import line:

```ts
import { SEED_FEATURES, SEED_MATRIX, SEED_PLANS, SEED_PLAN_PRICES } from "./seed-content/plans";
```

Add this function after `seedPlans()`:

```ts
/** Upsert purchasable prices (PlanPrice). Keyed by (planId, interval) → idempotent. */
async function seedPlanPrices() {
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  for (const pr of SEED_PLAN_PRICES) {
    const pid = planId.get(pr.planKey);
    if (!pid) continue;
    const data = { amount: pr.amount, currency: "VND", isActive: true };
    await prisma.planPrice.upsert({
      where: { planId_interval: { planId: pid, interval: pr.interval } },
      create: { planId: pid, interval: pr.interval, ...data },
      update: data,
    });
  }
  console.log(`✓ Seeded ${SEED_PLAN_PRICES.length} plan prices`);
}
```

Update `main()`:

```ts
async function main() {
  await seedAdmin();
  await seedCategories();
  await seedPlans();
  await seedPlanPrices();
}
```

- [ ] **Step 3: Run the seed**

Run: `npm run db:seed`
Expected: ends with "✓ Seeded 4 plan prices" and exits 0.

- [ ] **Step 4: Verify rows exist**

Run:

```bash
npx tsx -e "import {PrismaClient} from '@prisma/client'; import {PrismaPg} from '@prisma/adapter-pg'; import {config} from 'dotenv'; config({path:'.env.local'}); const p=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})}); p.planPrice.findMany({orderBy:[{planId:'asc'},{interval:'asc'}]}).then(r=>{console.log(r.map(x=>({i:x.interval,a:x.amount})));process.exit(0)})"
```

Expected: prints 4 rows with amounts 99000, 990000, 199000, 1990000.

- [ ] **Step 5: Commit**

```bash
git add prisma/seed.ts prisma/seed-content/plans.ts
git commit -m "feat(payment): seed monthly + yearly PlanPrice rows for premium/ultra"
```

---

### Task 3: Pure proration / lifecycle core (TDD)

**Files:**

- Create: `src/lib/subscription-core.ts`
- Test: `scripts/test-subscription-core.ts`
- Modify: `package.json` (add `test:subscription` script)

**Interfaces:**

- Produces (all pure, no DB, no `server-only`):
  - `TERM_DAYS: Record<string, number>` = `{ MONTH: 30, YEAR: 365 }`
  - `canonicalDailyRate(monthlyAmount: number): number`
  - `remainingDays(expiresAt: Date | null, now: Date): number`
  - `effectiveTier(tier: string | null | undefined, expiresAt: Date | null | undefined, now: Date): string`
  - `addDays(d: Date, days: number): Date`
  - `computeGrant(input: GrantInput): GrantResult`
  - `computeDowngrade(input: DowngradeInput): DowngradeResult`
  - Types `GrantInput`, `GrantResult`, `DowngradeInput`, `DowngradeResult` (signatures in Step 3).

- [ ] **Step 1: Write the failing test**

Create `scripts/test-subscription-core.ts`:

```ts
import assert from "node:assert";
import {
  TERM_DAYS,
  canonicalDailyRate,
  remainingDays,
  effectiveTier,
  addDays,
  computeGrant,
  computeDowngrade,
} from "../src/lib/subscription-core";

const NOW = new Date("2026-06-01T00:00:00.000Z");
const MONTHLY = { free: 0, premium: 99000, ultra: 199000 };
const RANKS = { free: 0, premium: 1, ultra: 2 };
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log("✓", name);
}

check("TERM_DAYS", () => {
  assert.equal(TERM_DAYS.MONTH, 30);
  assert.equal(TERM_DAYS.YEAR, 365);
});

check("canonicalDailyRate = monthly/30", () => {
  assert.equal(canonicalDailyRate(99000), 3300);
});

check("remainingDays floors at 0 for past/null", () => {
  assert.equal(remainingDays(null, NOW), 0);
  assert.equal(remainingDays(new Date("2026-05-01T00:00:00Z"), NOW), 0);
  assert.equal(remainingDays(addDays(NOW, 15), NOW), 15);
});

check("effectiveTier: expired paid → free", () => {
  assert.equal(effectiveTier("premium", addDays(NOW, 5), NOW), "premium");
  assert.equal(effectiveTier("premium", addDays(NOW, -1), NOW), "free");
  assert.equal(effectiveTier("free", null, NOW), "free");
});

check("first buy from free (MONTH)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "free",
    currentExpiresAt: null,
    currentMonthly: null,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "GRANT");
  assert.equal(r.tier, "premium");
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 30).getTime());
});

check("first buy from free (YEAR)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "free",
    currentExpiresAt: null,
    currentMonthly: null,
    purchasedTier: "ultra",
    purchasedMonthly: MONTHLY.ultra,
    interval: "YEAR",
    ranks: RANKS,
  });
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 365).getTime());
});

check("renew same plan stacks onto current expiry", () => {
  const exp = addDays(NOW, 15);
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: exp,
    currentMonthly: MONTHLY.premium,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "RENEW");
  assert.equal(r.expiresAt.getTime(), addDays(exp, 30).getTime()); // 45 days from now
});

check("upgrade premium→ultra: now + 30 + floor(rem * 99/199)", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: addDays(NOW, 15),
    currentMonthly: MONTHLY.premium,
    purchasedTier: "ultra",
    purchasedMonthly: MONTHLY.ultra,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "UPGRADE");
  // bonus = floor(15 * 3300 / 6633.33) = floor(7.46) = 7
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 37).getTime());
});

check("expired current is treated as first buy, not renew", () => {
  const r = computeGrant({
    now: NOW,
    currentTier: "premium",
    currentExpiresAt: addDays(NOW, -3),
    currentMonthly: MONTHLY.premium,
    purchasedTier: "premium",
    purchasedMonthly: MONTHLY.premium,
    interval: "MONTH",
    ranks: RANKS,
  });
  assert.equal(r.eventType, "GRANT");
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 30).getTime());
});

check("downgrade ultra→premium: cheaper ⇒ more days", () => {
  const r = computeDowngrade({
    now: NOW,
    currentExpiresAt: addDays(NOW, 10),
    currentMonthly: MONTHLY.ultra,
    targetMonthly: MONTHLY.premium,
    targetTier: "premium",
  });
  assert.equal(r.tier, "premium");
  // days = floor(10 * 6633.33 / 3300) = floor(20.1) = 20
  assert.equal(r.expiresAt.getTime(), addDays(NOW, 20).getTime());
});

console.log(`\n${passed} checks passed`);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx tsx scripts/test-subscription-core.ts`
Expected: FAIL — `Cannot find module '../src/lib/subscription-core'`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/subscription-core.ts`:

```ts
/**
 * Pure subscription math — no DB, no I/O, no `server-only` (imported by tsx tests).
 * Google Play "time-proration" model: leftover value is converted to extra days,
 * never refunded. Canonical daily rate = plan MONTH price / 30, so month/year
 * mixing reduces to a ratio of monthly prices. See payment design spec §6.
 */

export const DAY_MS = 86_400_000;
export const TERM_DAYS: Record<string, number> = { MONTH: 30, YEAR: 365 };

export interface GrantInput {
  now: Date;
  currentTier: string; // effective tier (caller passes free if expired)
  currentExpiresAt: Date | null;
  currentMonthly: number | null; // MONTH price of current tier; null if free
  purchasedTier: string;
  purchasedMonthly: number; // MONTH price of purchased plan
  interval: string; // "MONTH" | "YEAR"
  ranks: Record<string, number>; // tier → rank
}
export interface GrantResult {
  tier: string;
  expiresAt: Date;
  eventType: "GRANT" | "RENEW" | "UPGRADE";
}
export interface DowngradeInput {
  now: Date;
  currentExpiresAt: Date | null;
  currentMonthly: number;
  targetMonthly: number;
  targetTier: string;
}
export interface DowngradeResult {
  tier: string;
  expiresAt: Date;
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

/** Canonical daily rate (VND/day) = monthly price / 30. */
export function canonicalDailyRate(monthlyAmount: number): number {
  return monthlyAmount / 30;
}

/** Whole days remaining from `now` to `expiresAt`, floored at 0. */
export function remainingDays(expiresAt: Date | null, now: Date): number {
  if (!expiresAt) return 0;
  const ms = expiresAt.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.floor(ms / DAY_MS);
}

/** A paid tier whose `expiresAt` has passed reads as "free". */
export function effectiveTier(
  tier: string | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date,
): string {
  const t = tier ?? "free";
  if (t === "free") return "free";
  if (!expiresAt) return t; // defensive: perpetual/admin grant
  return expiresAt.getTime() > now.getTime() ? t : "free";
}

function isActive(input: GrantInput): boolean {
  return (
    input.currentTier !== "free" &&
    input.currentExpiresAt != null &&
    input.currentExpiresAt.getTime() > input.now.getTime()
  );
}

/** Compute the (tier, expiresAt) a paid order grants. */
export function computeGrant(input: GrantInput): GrantResult {
  const purchasedDays = TERM_DAYS[input.interval];

  if (!isActive(input)) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.now, purchasedDays),
      eventType: "GRANT",
    };
  }

  if (input.currentTier === input.purchasedTier) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.currentExpiresAt as Date, purchasedDays),
      eventType: "RENEW",
    };
  }

  // Upgrade (higher rank — lower rank is blocked at checkout). Convert leftover
  // value to bonus days on the new (pricier) plan: bonus = rem × old/new monthly.
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const newDaily = canonicalDailyRate(input.purchasedMonthly);
  const credit = rem * canonicalDailyRate(input.currentMonthly ?? 0);
  const bonusDays = newDaily > 0 ? Math.floor(credit / newDaily) : 0;
  return {
    tier: input.purchasedTier,
    expiresAt: addDays(input.now, purchasedDays + bonusDays),
    eventType: "UPGRADE",
  };
}

/** Convert leftover value of the current (pricier) plan to days of a cheaper plan. */
export function computeDowngrade(input: DowngradeInput): DowngradeResult {
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const value = rem * canonicalDailyRate(input.currentMonthly);
  const targetDaily = canonicalDailyRate(input.targetMonthly);
  const days = targetDaily > 0 ? Math.floor(value / targetDaily) : 0;
  return { tier: input.targetTier, expiresAt: addDays(input.now, days) };
}
```

- [ ] **Step 4: Add the npm script**

In `package.json` `"scripts"`, add:

```json
    "test:subscription": "tsx scripts/test-subscription-core.ts",
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run test:subscription`
Expected: prints 11 `✓` lines then "11 checks passed", exits 0.

- [ ] **Step 6: Commit**

```bash
git add src/lib/subscription-core.ts scripts/test-subscription-core.ts package.json
git commit -m "feat(payment): pure proration core (time-proration) + tsx tests"
```

---

### Task 4: DB subscription service

**Files:**

- Create: `src/lib/subscription.ts`
- Test: `scripts/test-apply-subscription.ts` (integration; requires DB)
- Modify: `package.json` (add `test:apply` script)

**Interfaces:**

- Consumes: `computeGrant`, `computeDowngrade`, `effectiveTier`, `TERM_DAYS` (Task 3); `prisma` (`@/lib/prisma`); `invalidateEntitlements` (`@/lib/entitlements`).
- Produces (all `server-only`):
  - `getPlanContext(tx?): Promise<{ ranks: Record<string,number>; monthly: Record<string,number> }>` — plan ranks + MONTH prices keyed by plan key (free monthly = 0).
  - `applySubscriptionForOrder(orderId: string, tx: PrismaTx): Promise<void>` — grants the tier for a PAID order; writes `SubscriptionEvent`. Caller guarantees single-apply (Phase 2 route). Sets `order.appliedAt`.
  - `downgradeByCredit(userId: string, targetPlanKey: string): Promise<{ tier: string; expiresAt: Date }>` — validates target is lower-rank & user active; converts; updates user; writes event.
  - `expireDueSubscriptions(now?: Date): Promise<number>` — flips expired users to free; writes events; returns count.
- Type `PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]` (transactional client).

- [ ] **Step 1: Write the implementation**

Create `src/lib/subscription.ts`:

```ts
import "server-only";
import { prisma } from "@/lib/prisma";
import { invalidateEntitlements } from "@/lib/entitlements";
import { computeDowngrade, computeGrant, effectiveTier, TERM_DAYS } from "@/lib/subscription-core";

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type Db = typeof prisma | PrismaTx;

/** Plan ranks + MONTH prices (VND) keyed by plan key. Free monthly = 0. */
export async function getPlanContext(db: Db = prisma): Promise<{
  ranks: Record<string, number>;
  monthly: Record<string, number>;
}> {
  const plans = await db.plan.findMany({
    select: {
      key: true,
      rank: true,
      prices: { where: { interval: "MONTH" }, select: { amount: true } },
    },
  });
  const ranks: Record<string, number> = {};
  const monthly: Record<string, number> = {};
  for (const p of plans) {
    ranks[p.key] = p.rank;
    monthly[p.key] = p.prices[0]?.amount ?? 0;
  }
  return { ranks, monthly };
}

/**
 * Grant the tier for a PAID order. MUST be called only after the caller has
 * atomically claimed the PENDING→PAID transition (Phase 2 IPN route), inside the
 * same transaction. Idempotency is the caller's responsibility; this function
 * computes + writes once.
 */
export async function applySubscriptionForOrder(orderId: string, tx: PrismaTx): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  const user = await tx.user.findUniqueOrThrow({
    where: { id: order.userId },
    select: { id: true, tier: true, tierExpiresAt: true },
  });
  const { ranks, monthly } = await getPlanContext(tx);
  const now = new Date();

  const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);
  const result = computeGrant({
    now,
    currentTier: curTier,
    currentExpiresAt: curTier === "free" ? null : user.tierExpiresAt,
    currentMonthly: curTier === "free" ? null : (monthly[curTier] ?? 0),
    purchasedTier: order.planKey,
    purchasedMonthly: monthly[order.planKey] ?? 0,
    interval: order.interval,
    ranks,
  });

  await tx.user.update({
    where: { id: user.id },
    data: { tier: result.tier, tierExpiresAt: result.expiresAt, expiryReminderFor: null },
  });
  await tx.order.update({ where: { id: order.id }, data: { appliedAt: now } });
  await tx.subscriptionEvent.create({
    data: {
      userId: user.id,
      type: result.eventType,
      fromTier: user.tier ?? "free",
      toTier: result.tier,
      fromExpiresAt: user.tierExpiresAt,
      toExpiresAt: result.expiresAt,
      orderId: order.id,
    },
  });
  invalidateEntitlements();
}

/** Immediate downgrade by converting leftover value to days of a cheaper plan. No payment. */
export async function downgradeByCredit(
  userId: string,
  targetPlanKey: string,
): Promise<{ tier: string; expiresAt: Date }> {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { id: true, tier: true, tierExpiresAt: true },
    });
    const { ranks, monthly } = await getPlanContext(tx);
    const now = new Date();
    const curTier = effectiveTier(user.tier, user.tierExpiresAt, now);

    if (curTier === "free") throw new Error("DOWNGRADE_NO_ACTIVE_PLAN");
    if ((ranks[targetPlanKey] ?? -1) >= (ranks[curTier] ?? 0))
      throw new Error("DOWNGRADE_NOT_LOWER");

    const result = computeDowngrade({
      now,
      currentExpiresAt: user.tierExpiresAt,
      currentMonthly: monthly[curTier] ?? 0,
      targetMonthly: monthly[targetPlanKey] ?? 0,
      targetTier: targetPlanKey,
    });

    await tx.user.update({
      where: { id: user.id },
      data: { tier: result.tier, tierExpiresAt: result.expiresAt, expiryReminderFor: null },
    });
    await tx.subscriptionEvent.create({
      data: {
        userId: user.id,
        type: "DOWNGRADE",
        fromTier: user.tier ?? "free",
        toTier: result.tier,
        fromExpiresAt: user.tierExpiresAt,
        toExpiresAt: result.expiresAt,
      },
    });
    invalidateEntitlements();
    return result;
  });
}

/** Flip expired paid users to free. Returns how many were expired. */
export async function expireDueSubscriptions(now: Date = new Date()): Promise<number> {
  const due = await prisma.user.findMany({
    where: { tier: { not: "free" }, tierExpiresAt: { lt: now } },
    select: { id: true, tier: true, tierExpiresAt: true },
  });
  for (const u of due) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: u.id },
        data: { tier: "free", tierExpiresAt: null, expiryReminderFor: null },
      });
      await tx.subscriptionEvent.create({
        data: {
          userId: u.id,
          type: "EXPIRE",
          fromTier: u.tier ?? "free",
          toTier: "free",
          fromExpiresAt: u.tierExpiresAt,
          toExpiresAt: null,
        },
      });
    });
  }
  if (due.length) invalidateEntitlements();
  return due.length;
}
```

- [ ] **Step 2: Write the integration test**

Create `scripts/test-apply-subscription.ts`:

```ts
import assert from "node:assert";
import { config } from "dotenv";
config({ path: ".env.local" });
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main() {
  const { applySubscriptionForOrder } = await import("../src/lib/subscription");
  const email = `paytest_${Date.now()}@example.com`;
  const user = await prisma.user.create({ data: { name: "Pay Test", email, tier: "free" } });
  const order = await prisma.order.create({
    data: {
      orderCode: `T${Date.now()}`,
      userId: user.id,
      planKey: "premium",
      interval: "MONTH",
      amount: 99000,
      provider: "VNPAY",
      status: "PAID",
      expiresAt: new Date(Date.now() + 9e5),
    },
  });

  await prisma.$transaction((tx) => applySubscriptionForOrder(order.id, tx));
  const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  assert.equal(after.tier, "premium", "tier granted");
  assert.ok(after.tierExpiresAt, "expiry set");
  const events = await prisma.subscriptionEvent.count({ where: { userId: user.id } });
  assert.equal(events, 1, "one event");
  console.log("✓ applySubscriptionForOrder grants premium + writes one event");

  // cleanup
  await prisma.subscriptionEvent.deleteMany({ where: { userId: user.id } });
  await prisma.order.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
  console.log("✓ cleaned up");
  await prisma.$disconnect();
}
main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
```

- [ ] **Step 3: Run the integration test**

Run: `npx tsx scripts/test-apply-subscription.ts`
Expected: two `✓` lines, exits 0. (Requires a reachable dev DB + seeded PlanPrice from Task 2.)

- [ ] **Step 4: Add npm script**

In `package.json` `"scripts"`, add:

```json
    "test:apply": "tsx scripts/test-apply-subscription.ts",
```

- [ ] **Step 5: Verify build is green**

Run: `npm run build`
Expected: build succeeds (confirms `subscription.ts` typechecks against the generated client).

- [ ] **Step 6: Commit**

```bash
git add src/lib/subscription.ts scripts/test-apply-subscription.ts package.json
git commit -m "feat(payment): subscription service (apply/downgrade/expire) + integration test"
```

---

### Task 5: Payment provider types + env config

**Files:**

- Create: `src/lib/payments/types.ts`
- Create: `src/lib/payments/config.ts`

**Interfaces:**

- Produces:
  - `types.ts`: `PaymentProviderName = "MOMO" | "VNPAY"`; `IpnResult`, `ReturnResult`, `CreatePaymentCtx`, `PaymentProvider` (interface from spec §4).
  - `config.ts` (`server-only`): `vnpayConfig()` → `{ tmnCode, hashSecret, payUrl }`; `momoConfig()` → `{ partnerCode, accessKey, secretKey, endpoint }`. Each throws if its env vars are missing.

- [ ] **Step 1: Create `src/lib/payments/types.ts`**

```ts
export type PaymentProviderName = "MOMO" | "VNPAY";

export interface CreatePaymentCtx {
  returnUrl: string;
  ipnUrl: string;
  clientIp: string;
}

export interface IpnResult {
  valid: boolean; // signature verified
  orderCode: string; // our Order.orderCode
  gatewayTxnRef: string; // gateway's txn id
  amount: number; // VND
  success: boolean; // gateway reports payment success
  raw: Record<string, string>;
}

export interface ReturnResult {
  valid: boolean;
  orderCode: string;
  success: boolean;
}

export interface OrderForPayment {
  orderCode: string;
  amount: number; // VND
  planKey: string;
  interval: string;
}

export interface PaymentProvider {
  name: PaymentProviderName;
  createPayment(order: OrderForPayment, ctx: CreatePaymentCtx): Promise<{ redirectUrl: string }>;
  verifyIpn(params: Record<string, string>): IpnResult;
  verifyReturn(params: Record<string, string>): ReturnResult;
}
```

- [ ] **Step 2: Create `src/lib/payments/config.ts`**

```ts
import "server-only";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} environment variable.`);
  return v;
}

export function vnpayConfig() {
  return {
    tmnCode: req("VNPAY_TMN_CODE"),
    hashSecret: req("VNPAY_HASH_SECRET"),
    payUrl: req("VNPAY_PAY_URL"),
  };
}

export function momoConfig() {
  return {
    partnerCode: req("MOMO_PARTNER_CODE"),
    accessKey: req("MOMO_ACCESS_KEY"),
    secretKey: req("MOMO_SECRET_KEY"),
    endpoint: req("MOMO_ENDPOINT"),
  };
}
```

- [ ] **Step 3: Verify typecheck**

Run: `npx tsc --noEmit -p tsconfig.json`
Expected: exits 0.

- [ ] **Step 4: Commit**

```bash
git add src/lib/payments/types.ts src/lib/payments/config.ts
git commit -m "feat(payment): provider interface + gateway env config"
```

---

### Task 6: VNPay adapter (TDD on signing)

**Files:**

- Create: `src/lib/payments/vnpay.ts`
- Test: `scripts/test-vnpay-signing.ts`
- Modify: `package.json` (add `test:vnpay`)

**Interfaces:**

- Consumes: `vnpayConfig` (Task 5), `PaymentProvider`/`IpnResult`/`ReturnResult`/`OrderForPayment`/`CreatePaymentCtx` (Task 5), Node `crypto`.
- Produces:
  - `signVnpParams(params: Record<string,string>, secret: string): string` — HMAC-SHA512 hex over alphabetically-sorted, URL-encoded `key=value&…` (exported for testing).
  - `vnpayProvider: PaymentProvider`.

- [ ] **Step 1: Write the failing test**

Create `scripts/test-vnpay-signing.ts`:

```ts
import assert from "node:assert";
import { signVnpParams, vnpayProvider } from "../src/lib/payments/vnpay";

const SECRET = "TESTSECRET";
let passed = 0;
function check(n: string, f: () => void) {
  f();
  passed++;
  console.log("✓", n);
}

check("signVnpParams sorts keys before signing (order-independent)", () => {
  const a = signVnpParams({ vnp_Amount: "100", vnp_TxnRef: "T1" }, SECRET);
  const b = signVnpParams({ vnp_TxnRef: "T1", vnp_Amount: "100" }, SECRET);
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{128}$/); // SHA512 hex
});

check("verifyIpn accepts a correctly-signed success payload", () => {
  const params: Record<string, string> = {
    vnp_TxnRef: "ORDER123",
    vnp_Amount: "9900000",
    vnp_ResponseCode: "00",
    vnp_TransactionNo: "GW999",
    vnp_TransactionStatus: "00",
  };
  params.vnp_SecureHash = signVnpParams(params, SECRET);
  const r = vnpayProvider.verifyIpn(params);
  assert.equal(r.valid, true);
  assert.equal(r.success, true);
  assert.equal(r.orderCode, "ORDER123");
  assert.equal(r.amount, 99000); // VND = vnp_Amount / 100
  assert.equal(r.gatewayTxnRef, "GW999");
});

check("verifyIpn rejects a tampered payload", () => {
  const params: Record<string, string> = {
    vnp_TxnRef: "ORDER123",
    vnp_Amount: "9900000",
    vnp_ResponseCode: "00",
  };
  params.vnp_SecureHash = signVnpParams(params, SECRET);
  params.vnp_Amount = "100"; // tamper after signing
  assert.equal(vnpayProvider.verifyIpn(params).valid, false);
});

check("verifyIpn marks non-00 response as not success", () => {
  const params: Record<string, string> = {
    vnp_TxnRef: "ORDER123",
    vnp_Amount: "9900000",
    vnp_ResponseCode: "24",
    vnp_TransactionStatus: "02",
  };
  params.vnp_SecureHash = signVnpParams(params, SECRET);
  const r = vnpayProvider.verifyIpn(params);
  assert.equal(r.valid, true);
  assert.equal(r.success, false);
});

console.log(`\n${passed} checks passed`);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `VNPAY_TMN_CODE=x VNPAY_HASH_SECRET=TESTSECRET VNPAY_PAY_URL=http://x npx tsx scripts/test-vnpay-signing.ts`
Expected: FAIL — cannot find module `../src/lib/payments/vnpay`.

> Note: the test imports the provider, whose `createPayment` reads config lazily; signing/verify functions take the secret explicitly, so verify tests don't need real env. The env vars above just satisfy any eager import.

- [ ] **Step 3: Write the implementation**

Create `src/lib/payments/vnpay.ts`:

```ts
import crypto from "node:crypto";
import { vnpayConfig } from "./config";
import type {
  CreatePaymentCtx,
  IpnResult,
  OrderForPayment,
  PaymentProvider,
  ReturnResult,
} from "./types";

/** Sort keys, build `k=urlencode(v)&…`, HMAC-SHA512 hex. VNPay's canonical scheme. */
export function signVnpParams(params: Record<string, string>, secret: string): string {
  const signData = Object.keys(params)
    .filter((k) => k !== "vnp_SecureHash" && k !== "vnp_SecureHashType" && params[k] !== "")
    .sort()
    .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, "+")}`)
    .join("&");
  return crypto.createHmac("sha512", secret).update(Buffer.from(signData, "utf-8")).digest("hex");
}

function isSuccess(p: Record<string, string>): boolean {
  return p.vnp_ResponseCode === "00" && (p.vnp_TransactionStatus ?? "00") === "00";
}

export const vnpayProvider: PaymentProvider = {
  name: "VNPAY",

  async createPayment(order: OrderForPayment, ctx: CreatePaymentCtx) {
    const { tmnCode, hashSecret, payUrl } = vnpayConfig();
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const ts =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

    const params: Record<string, string> = {
      vnp_Version: "2.1.0",
      vnp_Command: "pay",
      vnp_TmnCode: tmnCode,
      vnp_Amount: String(order.amount * 100), // VNPay expects amount ×100
      vnp_CurrCode: "VND",
      vnp_TxnRef: order.orderCode,
      vnp_OrderInfo: `Thanh toan goi ${order.planKey} ${order.interval}`,
      vnp_OrderType: "other",
      vnp_Locale: "vn",
      vnp_ReturnUrl: ctx.returnUrl,
      vnp_IpAddr: ctx.clientIp,
      vnp_CreateDate: ts,
    };
    params.vnp_SecureHash = signVnpParams(params, hashSecret);
    const query = Object.keys(params)
      .sort()
      .map((k) => `${k}=${encodeURIComponent(params[k]).replace(/%20/g, "+")}`)
      .join("&");
    return { redirectUrl: `${payUrl}?${query}` };
  },

  verifyIpn(params: Record<string, string>): IpnResult {
    const { hashSecret } = vnpayConfig();
    const valid = params.vnp_SecureHash === signVnpParams(params, hashSecret);
    return {
      valid,
      orderCode: params.vnp_TxnRef ?? "",
      gatewayTxnRef: params.vnp_TransactionNo ?? "",
      amount: Number(params.vnp_Amount ?? "0") / 100,
      success: valid && isSuccess(params),
      raw: params,
    };
  },

  verifyReturn(params: Record<string, string>): ReturnResult {
    const { hashSecret } = vnpayConfig();
    const valid = params.vnp_SecureHash === signVnpParams(params, hashSecret);
    return { valid, orderCode: params.vnp_TxnRef ?? "", success: valid && isSuccess(params) };
  },
};
```

> The verify test path calls `vnpayProvider.verifyIpn`, which calls `vnpayConfig()` for the secret. The test sets `VNPAY_HASH_SECRET=TESTSECRET` in its run command (Step 2), matching the `SECRET` constant the test signs with.

- [ ] **Step 4: Run the test to verify it passes**

Run: `VNPAY_TMN_CODE=x VNPAY_HASH_SECRET=TESTSECRET VNPAY_PAY_URL=http://x npx tsx scripts/test-vnpay-signing.ts`
Expected: 4 `✓` lines then "4 checks passed".

- [ ] **Step 5: Add npm script**

In `package.json` `"scripts"`, add:

```json
    "test:vnpay": "tsx scripts/test-vnpay-signing.ts",
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/payments/vnpay.ts scripts/test-vnpay-signing.ts package.json
git commit -m "feat(payment): VNPay adapter with HMAC-SHA512 signing + round-trip tests"
```

---

### Task 7: MoMo adapter (TDD on signing)

**Files:**

- Create: `src/lib/payments/momo.ts`
- Test: `scripts/test-momo-signing.ts`
- Modify: `package.json` (add `test:momo`)

**Interfaces:**

- Consumes: `momoConfig` (Task 5), provider types (Task 5), Node `crypto`, `fetch` (global).
- Produces:
  - `signMomo(raw: string, secret: string): string` — HMAC-SHA256 hex (exported for testing).
  - `buildIpnSignatureBase(p: Record<string,string>, accessKey: string): string` — the ordered field string MoMo signs on IPN (exported for testing).
  - `momoProvider: PaymentProvider`.

- [ ] **Step 1: Write the failing test**

Create `scripts/test-momo-signing.ts`:

```ts
import assert from "node:assert";
import { signMomo, buildIpnSignatureBase, momoProvider } from "../src/lib/payments/momo";

const ACCESS = "ACCESSKEY";
const SECRET = "SECRETKEY";
let passed = 0;
function check(n: string, f: () => void) {
  f();
  passed++;
  console.log("✓", n);
}

check("signMomo is HMAC-SHA256 hex", () => {
  const s = signMomo("amount=99000&orderId=O1", SECRET);
  assert.match(s, /^[0-9a-f]{64}$/);
});

check("verifyIpn accepts a correctly-signed success payload (resultCode 0)", () => {
  const p: Record<string, string> = {
    partnerCode: "MOMOTEST",
    orderId: "ORDER123",
    requestId: "REQ1",
    amount: "99000",
    orderInfo: "goi premium",
    orderType: "momo_wallet",
    transId: "MT777",
    resultCode: "0",
    message: "ok",
    payType: "qr",
    responseTime: "1700000000000",
    extraData: "",
  };
  p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
  const r = momoProvider.verifyIpn(p);
  assert.equal(r.valid, true);
  assert.equal(r.success, true);
  assert.equal(r.orderCode, "ORDER123");
  assert.equal(r.amount, 99000);
  assert.equal(r.gatewayTxnRef, "MT777");
});

check("verifyIpn rejects tampered amount", () => {
  const p: Record<string, string> = {
    partnerCode: "MOMOTEST",
    orderId: "ORDER123",
    requestId: "REQ1",
    amount: "99000",
    orderInfo: "x",
    orderType: "momo_wallet",
    transId: "MT777",
    resultCode: "0",
    message: "ok",
    payType: "qr",
    responseTime: "1700000000000",
    extraData: "",
  };
  p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
  p.amount = "1";
  assert.equal(momoProvider.verifyIpn(p).valid, false);
});

check("verifyIpn marks nonzero resultCode as not success", () => {
  const p: Record<string, string> = {
    partnerCode: "MOMOTEST",
    orderId: "ORDER123",
    requestId: "REQ1",
    amount: "99000",
    orderInfo: "x",
    orderType: "momo_wallet",
    transId: "0",
    resultCode: "1006",
    message: "denied",
    payType: "",
    responseTime: "1700000000000",
    extraData: "",
  };
  p.signature = signMomo(buildIpnSignatureBase(p, ACCESS), SECRET);
  const r = momoProvider.verifyIpn(p);
  assert.equal(r.valid, true);
  assert.equal(r.success, false);
});

console.log(`\n${passed} checks passed`);
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `MOMO_PARTNER_CODE=MOMOTEST MOMO_ACCESS_KEY=ACCESSKEY MOMO_SECRET_KEY=SECRETKEY MOMO_ENDPOINT=http://x npx tsx scripts/test-momo-signing.ts`
Expected: FAIL — cannot find module `../src/lib/payments/momo`.

- [ ] **Step 3: Write the implementation**

Create `src/lib/payments/momo.ts`:

```ts
import crypto from "node:crypto";
import { momoConfig } from "./config";
import type {
  CreatePaymentCtx,
  IpnResult,
  OrderForPayment,
  PaymentProvider,
  ReturnResult,
} from "./types";

/** HMAC-SHA256 hex over a raw `key=value&…` string. */
export function signMomo(raw: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(raw).digest("hex");
}

/** MoMo's IPN signature base: fixed field order per MoMo AIO docs. */
export function buildIpnSignatureBase(p: Record<string, string>, accessKey: string): string {
  return (
    `accessKey=${accessKey}` +
    `&amount=${p.amount ?? ""}` +
    `&extraData=${p.extraData ?? ""}` +
    `&message=${p.message ?? ""}` +
    `&orderId=${p.orderId ?? ""}` +
    `&orderInfo=${p.orderInfo ?? ""}` +
    `&orderType=${p.orderType ?? ""}` +
    `&partnerCode=${p.partnerCode ?? ""}` +
    `&payType=${p.payType ?? ""}` +
    `&requestId=${p.requestId ?? ""}` +
    `&responseTime=${p.responseTime ?? ""}` +
    `&resultCode=${p.resultCode ?? ""}` +
    `&transId=${p.transId ?? ""}`
  );
}

export const momoProvider: PaymentProvider = {
  name: "MOMO",

  async createPayment(order: OrderForPayment, ctx: CreatePaymentCtx) {
    const { partnerCode, accessKey, secretKey, endpoint } = momoConfig();
    const requestId = `${order.orderCode}-${Date.now()}`;
    const orderInfo = `Thanh toan goi ${order.planKey} ${order.interval}`;
    const requestType = "captureWallet";
    const extraData = "";
    // Create-request signature base: fixed field order per MoMo AIO docs.
    const raw =
      `accessKey=${accessKey}&amount=${order.amount}&extraData=${extraData}` +
      `&ipnUrl=${ctx.ipnUrl}&orderId=${order.orderCode}&orderInfo=${orderInfo}` +
      `&partnerCode=${partnerCode}&redirectUrl=${ctx.returnUrl}` +
      `&requestId=${requestId}&requestType=${requestType}`;
    const signature = signMomo(raw, secretKey);

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partnerCode,
        accessKey,
        requestId,
        amount: String(order.amount),
        orderId: order.orderCode,
        orderInfo,
        redirectUrl: ctx.returnUrl,
        ipnUrl: ctx.ipnUrl,
        extraData,
        requestType,
        signature,
        lang: "vi",
      }),
    });
    const data = (await res.json()) as { payUrl?: string; message?: string };
    if (!data.payUrl) throw new Error(`MoMo create failed: ${data.message ?? "no payUrl"}`);
    return { redirectUrl: data.payUrl };
  },

  verifyIpn(params: Record<string, string>): IpnResult {
    const { accessKey, secretKey } = momoConfig();
    const expected = signMomo(buildIpnSignatureBase(params, accessKey), secretKey);
    const valid = params.signature === expected;
    return {
      valid,
      orderCode: params.orderId ?? "",
      gatewayTxnRef: params.transId ?? "",
      amount: Number(params.amount ?? "0"),
      success: valid && params.resultCode === "0",
      raw: params,
    };
  },

  verifyReturn(params: Record<string, string>): ReturnResult {
    const { accessKey, secretKey } = momoConfig();
    const valid =
      params.signature === signMomo(buildIpnSignatureBase(params, accessKey), secretKey);
    return { valid, orderCode: params.orderId ?? "", success: valid && params.resultCode === "0" };
  },
};
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `MOMO_PARTNER_CODE=MOMOTEST MOMO_ACCESS_KEY=ACCESSKEY MOMO_SECRET_KEY=SECRETKEY MOMO_ENDPOINT=http://x npx tsx scripts/test-momo-signing.ts`
Expected: 4 `✓` lines then "4 checks passed".

- [ ] **Step 5: Add npm script**

In `package.json` `"scripts"`, add:

```json
    "test:momo": "tsx scripts/test-momo-signing.ts",
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/payments/momo.ts scripts/test-momo-signing.ts package.json
git commit -m "feat(payment): MoMo adapter with HMAC-SHA256 signing + round-trip tests"
```

---

### Task 8: Provider registry

**Files:**

- Create: `src/lib/payments/index.ts`
- Modify: `package.json` (add a `test:payments` aggregate script)

**Interfaces:**

- Consumes: `vnpayProvider` (Task 6), `momoProvider` (Task 7), `PaymentProviderName` (Task 5).
- Produces: `getProvider(name: PaymentProviderName): PaymentProvider` (throws on unknown); re-exports the provider types.

- [ ] **Step 1: Create `src/lib/payments/index.ts`**

```ts
import { momoProvider } from "./momo";
import { vnpayProvider } from "./vnpay";
import type { PaymentProvider, PaymentProviderName } from "./types";

export * from "./types";

const PROVIDERS: Record<PaymentProviderName, PaymentProvider> = {
  MOMO: momoProvider,
  VNPAY: vnpayProvider,
};

export function getProvider(name: PaymentProviderName): PaymentProvider {
  const p = PROVIDERS[name];
  if (!p) throw new Error(`Unknown payment provider: ${name}`);
  return p;
}
```

- [ ] **Step 2: Add aggregate test script to `package.json`**

In `"scripts"`, add:

```json
    "test:payments": "npm run test:subscription && npm run test:vnpay && npm run test:momo",
```

> `test:vnpay` / `test:momo` need the dummy env vars from Tasks 6–7. For convenience, set them in your shell before running `test:payments`, or run the three scripts individually as documented.

- [ ] **Step 3: Verify full build + lint**

Run: `npm run lint && npm run build`
Expected: both succeed with no errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/payments/index.ts package.json
git commit -m "feat(payment): provider registry (getProvider)"
```

---

## Self-Review

**Spec coverage (Phase 1 scope):**

- Data model §3 → Task 1 (models + columns), Task 2 (PlanPrice seed). ✓
- Proration §6 (canonical rate, renew/upgrade/downgrade/first-buy, effectiveTier) → Task 3 (pure) + Task 4 (DB). ✓
- Adapter layer §4 (interface, VNPay SHA512, MoMo SHA256, registry, env-validated config) → Tasks 5–8. ✓
- Security §8 idempotency: `applySubscriptionForOrder` sets `appliedAt` and documents the caller-owned atomic claim (the claim itself is Phase 2's IPN route). ✓
- Out of Phase 1 (deferred to Phase 2/3, intentionally): checkout/IPN/status routes, cron, frontend, admin. Noted in the plan header. ✓

**Placeholder scan:** No TBD/TODO; every code step has complete code. ✓

**Type consistency:** `computeGrant`/`computeDowngrade` signatures match between Task 3 definition and Task 4 usage. `PaymentProvider` interface (Task 5) matches `vnpayProvider`/`momoProvider` (Tasks 6–7) and `getProvider` (Task 8). `signVnpParams`/`signMomo`/`buildIpnSignatureBase` names match between impl and test. ✓

**Notes for the executor:**

- `subscription-core.ts` must stay free of `server-only` and DB imports (it is imported by a `tsx` test).
- Real gateway signature field orders should be re-confirmed against the live MoMo/VNPay sandbox docs during Phase 2 end-to-end testing; Task 6/7 tests prove round-trip correctness of our own signer, which is what matters for verification.
