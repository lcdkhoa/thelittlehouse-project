# Subscription detail — plan dates + benefits on `/account/subscription`

**Date:** 2026-07-13
**Status:** Design approved, ready for planning
**Trigger:** A customer on ULTRA saw only the word "ULTRA" on `/account/subscription` — no expiry
date, no idea what the plan actually includes.

---

## 1. Problem

Two independent defects produce one bad page.

**a) Admin-granted tiers have no expiry.** `PATCH /api/admin/users/[id]` accepts `tier`
(`adminUpdateUserSchema`, `src/lib/validation.ts:1069`) and forwards it straight to Better Auth's
`adminUpdateUser`, which writes `User.tier` and nothing else. `User.tierExpiresAt` stays `null`.
`effectiveTier` (`src/lib/subscription-core.ts:55`) then treats the tier as perpetual, and
`PaymentSection.tsx:142` hides the whole "Hết hạn … (còn N ngày)" line because it is guarded on
`tierExpiresAt != null`. The customer in the report was granted ULTRA this way: paid tier, no expiry,
no order rows, empty card.

**b) The page never described the plan.** Even with a correct expiry the card shows only the tier
name and an "Đổi gói" button. Nothing says what the plan unlocks or what limits it carries — the user
must leave for `/pricing` to find out.

**Owner's decision (this session):** an admin-granted tier is an ordinary subscription — it starts on
the grant date, it expires, it warns and expires through the same cron. The only difference from a
paid tier is where it came from, **and that provenance is deliberately not shown to the user**.

## 2. Scope

In scope:

1. `User.tierStartedAt` — a new column, so a subscription's start date is a first-class fact we can
   trace across upgrades/downgrades/renewals rather than inferring it.
2. Admin tier grants must set an expiry, computed from a duration the admin picks (1 / 3 / 6 / 12
   months), reusing the same proration math as a paid order.
3. `/account/subscription` renders the full picture: plan, status, start date, expiry date, days
   remaining with a progress meter, and the plan's benefits grouped by category.

Out of scope: showing grant provenance (admin vs payment) to the user; a yearly price toggle;
per-limit usage counters ("3/30 khóa riêng tư"); changes to the payment/IPN flow.

## 3. Data model

Add one nullable column to `User`:

```prisma
tierStartedAt DateTime?   // start of the CURRENT subscription period; null on free
```

Write points — one rule, applied everywhere a tier changes:

| Where                                                | `tierStartedAt`                             |
| ---------------------------------------------------- | ------------------------------------------- |
| `applySubscriptionForOrder` — `GRANT` / `UPGRADE`     | `now` (a new period begins)                 |
| `applySubscriptionForOrder` — `RENEW`                 | unchanged (period continues; `?? now`)      |
| `downgradeByCredit`                                   | `now` (new plan, new period)                |
| `expireDueSubscriptions`                              | `null` (alongside `tier = free`)            |
| new admin grant (§4)                                  | same rule as above, keyed off `eventType`   |

The RENEW case keeps the original start on purpose: the progress meter should span the whole
accumulated period, not restart at each renewal.

**Migration.** Additive + a backfill, hand-authored under
`prisma/migrations/<ts>_add_user_tier_started_at/migration.sql` and applied with
`npm run db:migrate:deploy` (per CLAUDE.md — `migrate dev` is unusable non-interactively). Backfill
for existing paid users: take the `createdAt` of the most recent `SubscriptionEvent` whose `toTier`
matches the user's current tier; where no such event exists, fall back to `tierExpiresAt - 30 days`;
leave `null` when the user has no expiry at all (legacy perpetual grants).

## 4. Admin grant with a duration

**Pure core.** `GrantInput` (`subscription-core.ts:11`) gains an optional `termDays?: number` that
overrides `TERM_DAYS[interval]`. Existing callers and tests are untouched; the admin path passes
`termDays = months * 30`. Everything else — the "is the current tier still active" check, the
RENEW/UPGRADE branch, the leftover-value-to-bonus-days conversion — is reused verbatim, so an admin
grant on top of a live subscription behaves exactly like a purchase.

**Server.** New `grantTierByAdmin(userId, planKey, months)` in `src/lib/subscription.ts`, mirroring
`downgradeByCredit`'s shape: one transaction that reads the user + `getPlanContext`, calls
`computeGrant`, writes `{ tier, tierExpiresAt, tierStartedAt, expiryReminderFor: null }`, records a
`SubscriptionEvent` of type `ADMIN` (a value the schema comment at `prisma/schema.prisma:235` already
reserves — no enum change), and calls `invalidateEntitlements()`; then
`refreshUserSessionCache(userId)` after commit, or Better Auth keeps serving the stale tier from
Redis. Granting `free` is the reset path: `tier = free`, `tierExpiresAt = null`,
`tierStartedAt = null`, still an `ADMIN` event.

**Route.** New `PATCH /api/admin/users/[id]/tier` (its own endpoint, like `role` and `ban` already
have), `requireAdmin` + `logAdminAction({ action: "user.tier", resource: "user" })`. Body:
`{ tier: "free" | "premium" | "ultra", months: 1 | 3 | 6 | 12 }`, `months` required unless
`tier === "free"`.

**`tier` is removed from `adminUpdateUserSchema`** and from the profile PATCH's payload. This is the
fix for defect (a): after this change there is no code path that can put a user on a paid tier
without an expiry.

**Admin UI.** In `UserActionsPanel.tsx`, the tier `<ModernTextField select>` moves out of the profile
form into its own "Gói đăng ký" section with a second select for the duration (1/3/6/12 tháng, hidden
when tier is `free`) and its own save button hitting the new route. The panel also displays the
user's current `tierStartedAt` / `tierExpiresAt` so the admin can see what they are about to change.

## 5. `/account/subscription` UI

Layout **A** (approved from the browser mockup): a status card, then a benefits card, then the
existing transaction table unchanged.

**Status card** — replaces the current tier block in `PaymentSection.tsx`:

- Plan icon (crown for ultra) + `Gói hiện tại` label + plan name.
- A status chip: `ĐANG HOẠT ĐỘNG` / `SẮP HẾT HẠN` (≤ 7 days remaining — the same threshold the
  subscription cron already emails on) / `MIỄN PHÍ` for free.
- A meter block: **"Còn lại N ngày"**, a progress bar, and beneath it **Bắt đầu `<date>` · Hết hạn
  `<date>`**. Progress = elapsed / (expiry − start). At ≤ 7 days the block switches to the warning
  tone (red bar, red text) and the primary button becomes "Gia hạn ngay".
- Buttons: `Gia hạn` → `/upgrade?plan=<current>`, `Đổi gói` → `/pricing`. Free tier shows a single
  `Nâng cấp ngay`.
- **Provenance is not rendered.** The card never says whether the tier came from a payment or an
  admin grant.

Degenerate states:

- **Free** — no meter (free does not expire); subtitle "Không giới hạn thời gian sử dụng".
- **Paid with `tierExpiresAt = null`** (legacy rows only, unreachable for new grants after §4) — show
  the plan and an active chip, no meter. Do not invent a date.
- **`tierStartedAt = null` but an expiry exists** — show "Còn lại N ngày" and the expiry date, omit
  the bar and the start date rather than faking a period length.

**Benefits card** — new `PlanBenefits` component. The server page already has everything needed:
`getCatalog()` (`src/lib/entitlements.ts:31`) resolves the full typed feature matrix; we pass the
user's plan column down as `{ key, category, valueType, unit, value }[]`. Rendering rules, all reused
from `/pricing` so the two surfaces agree:

- Group by `FEATURE_CATEGORY_ORDER`; group heading from `features.category.<value>`.
- Feature label from `features.names.<key>` (i18n, code-owned — **not** the DB `Feature.name`, which
  CLAUDE.md marks legacy). `features.names.course_backup_restore` is currently missing from vi/en and
  must be added.
- boolean → `✓` when enabled, a dimmed "Không có" when not (a free user seeing what they're missing
  is the upsell; no banner needed).
- number → value + unit, with `≥ 999999` rendered as "Không giới hạn" (same rule as
  `PricingTable.tsx:396`).
- enum → the raw value.
- Footer link "So sánh các gói →" to `/pricing`.

**Client conventions.** `PaymentSection` is already a client component with a `mounted` guard around
date formatting to avoid hydration mismatch — the new date/day-count rendering keeps that guard.
Dates go through `formatDate(iso, locale)` from `@/utils/format`. All strings are i18n (vi + en),
under `account.payment.*` and `features.*`. Colors/radii come from the theme, never hardcoded.

## 6. Testing

- `subscription-core.test.ts` — `termDays` override: a 3-month admin grant on a fresh user, on a live
  same-tier subscription (RENEW extends from the old expiry), and on a lower tier (UPGRADE converts
  leftover value to bonus days).
- New `grantTierByAdmin` unit test (mocked Prisma, the repo's BE pattern): writes tier + both dates,
  emits an `ADMIN` `SubscriptionEvent`, resets `expiryReminderFor`, and the `free` reset path nulls
  both dates.
- Route test for `PATCH /api/admin/users/[id]/tier` — 403 for non-admins, 400 when `months` is
  missing on a paid tier, audit row written.
- RTL for the status card: active / ≤ 7 days warning / free / null-expiry legacy / null-start, and
  for `PlanBenefits`: grouping order, unlimited rendering, dimmed "Không có".

## 7. Risks

- **Stale sessions.** Any tier write that skips `refreshUserSessionCache` leaves Better Auth serving
  the old tier from Redis. `grantTierByAdmin` must call it after the transaction commits, exactly as
  `downgradeByCredit` does.
- **Silent perpetual grants elsewhere.** Removing `tier` from `adminUpdateUserSchema` is what closes
  the hole; a future endpoint that writes `User.tier` directly would reopen it. `grantTierByAdmin` is
  the intended single chokepoint.
- **Backfill accuracy.** The `SubscriptionEvent`-derived start date is exact for anyone who went
  through checkout; the `expiry − 30 days` fallback is an estimate for legacy rows. Acceptable — it
  only affects the width of a progress bar, never an entitlement.
