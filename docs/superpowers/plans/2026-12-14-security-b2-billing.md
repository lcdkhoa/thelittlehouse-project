# Security B2 — downgrade target check, retired plans keep subscribers, minimal VietQR payload — implementation plan

Owner decision 2026-12-14 (security triage, option b): B1 → **B2** → B3, one PR each. Decision Log:
**D-499**. Skills: `entitlements`, `rbac`, `database`, `legal-compliance` — agents: `.agents/skills/`.

Issues: #127 (downgrade accepts any `planKey`), #119 (retiring, deleting or re-keying a plan strips
paying subscribers), #126 (VietQR webhook stores the bank balance message).

Owner answers 2026-12-14:

- **#119 = fix the code.** A plan with `isActive: false` stops selling, but users already on it keep
  its values until `tierExpiresAt + GRACE_DAYS` (D-471). `DELETE` a plan ⇒ 409 while the key is in
  use; the `free` plan is never deleted. Changing a plan `key` ⇒ 409.
- **#126 = store only `{ amount, orderCode, timestamp }`** from now on, **and** a data-only
  migration strips the bank text from existing orders (irreversible; the owner runs it after deploy).

> ⚖️ **Cảnh báo pháp lý — B2**
>
> - Webhook VietQR thôi lưu tin báo ngân hàng có số dư → Luật 91/2025 nguyên tắc tối thiểu hoá,
>   Đ.27 (thông tin tài khoản ngân hàng) [TT] — đóng **nửa tối thiểu hoá** của R-12. Nửa **hạn giữ**
>   của R-12 (đơn hàng không có hạn giữ) vẫn mở ở #112, không làm ở đây.
> - Migration xoá `text`/`title`/`package_name` ở đơn cũ là **xoá không hoàn tác**; số tiền + mã đơn +
>   thời điểm còn trên chính dòng `Order` (`amount`, `orderCode`, `paidAt`), đủ cho sổ kế toán. Owner
>   đã đồng ý 2026-12-14.
> - Gói đã tắt vẫn giữ quyền cho người đã trả tiền tới hết hạn → Luật BVQLNTD 19/2023 [TT]: người
>   mua nhận đủ thứ đã trả tiền. Không mở hay nới khoảng trống P0 nào.

## Why (measured on `master` `8567a857`)

- **#127** `downgradeSchema.planKey` is `z.string()` (`src/lib/validation.ts:1738`). In
  `downgradeByCredit` (`src/lib/subscription.ts:155`) an unknown key gets rank `-1`, passes
  `DOWNGRADE_NOT_LOWER`, gets monthly `0` ⇒ `computeDowngrade` gives `0` days ⇒ `User.tier` becomes the
  arbitrary string with `tierExpiresAt = now`. `getPlanContext` (`subscription.ts:36`) does not read
  `Plan.isActive`, so an inactive lower plan converts too. `subscription.test.ts:574` pins
  `tier === "unknown-plan"`. `checkoutSchema.planKey` and `discountValidatePreviewSchema.planKey` are
  unbounded `z.string()` as well (rbac rule: every string has `.max()`); both routes already answer
  `INVALID_PLAN` for a key with no active price.
- **#119** `getCatalog` (`src/lib/entitlements.ts:31`) loads only `isActive: true` plans, and
  `cellFor` (`src/lib/entitlements-core.ts:72`) falls back to the `free` cells when the user's plan key
  has no cells ⇒ a subscriber on a retired plan gets free values at once. `PATCH
  /api/admin/plans/[id]` accepts `key` (the dialog disables the field but sends `key: initial.key`,
  `PlanFormDialog.tsx:126`); `DELETE` deletes unconditionally (`PlanFeature`/`PlanPrice` cascade;
  `User.tier` and `Order.planKey` are plain strings, no FK). `/upgrade?plan=<inactive>` already
  redirects to `/pricing` (`src/app/upgrade/page.tsx:62-69`) — that is "stops selling", kept as is.
- **#126** `src/app/api/payments/vietqr/webhook/route.ts:187-191` writes
  `rawPayload: { ...prev, autoActivatedBy, bankNotification: payload }`; `payload.text` is the VCB
  message `Số dư TK VCB <acct> +<amount> VND lúc … Số dư <balance> …`. Nothing in `src/` reads
  `bankNotification` (grep 2026-12-14). The admin status route (`admin/orders/[orderCode]/status`)
  spreads the previous payload, so it keeps whatever the webhook stored.

## Scope

- **In:** the three issues, plus `.max()` on the two sibling `planKey` schemas.
- **Out (record in D-499, do not touch):** `adminSetTierSchema` stays `free|premium|ultra` (a 4th plan
  cannot be granted by an admin — a feature gap, not a leak, and a key can no longer be renamed);
  MoMo/VNPay IPN `rawPayload: paramsMap` (gateways off since D-497); order retention (#112, R-12 other
  half); a helper text on the `isActive` toggle in `PlanFormDialog`.

## Tasks

### Task 1 — bound `planKey` everywhere (#127)

`src/lib/validation.ts`:

- Move `const planKeyRe = /^[a-z0-9_]+$/;` up, above `checkoutSchema` (it is used at module load; a
  `const` used before its line throws `ReferenceError`).
- New `const planKeyField = z.string().trim().min(1).max(64).regex(planKeyRe);` and use it for
  `checkoutSchema.planKey`, `discountValidatePreviewSchema.planKey`, `downgradeSchema.planKey`.
- `planCreateSchema.key` gains `.max(64)` (keep its custom regex message).

Tests (`src/lib/validation.test.ts`): each of the three schemas rejects `""`, `"A"`, `"pre mium"`,
`"x".repeat(65)`, `"../free"` and accepts `"free"`, `"premium"`, `"plan_2"`; `planCreateSchema`
rejects a 65-char key. Route test `src/app/api/payments/downgrade/route.test.ts`: a body
`{ planKey: "x".repeat(65) }` ⇒ 400 and `downgradeByCredit` is **not** called.

### Task 2 — downgrade only to an active plan (#127)

`src/lib/subscription.ts`:

- `getPlanContext` also selects `isActive` and returns `active: Record<string, boolean>`. Every
  existing caller keeps working (they destructure `ranks`/`monthly`).
- In `downgradeByCredit`, after the grace check and **before** `DOWNGRADE_NOT_LOWER`: when
  `active[targetPlanKey] !== true` (unknown or retired) **or** (`targetPlanKey !== "free"` and
  `(monthly[targetPlanKey] ?? 0) <= 0`) ⇒ `throw new DomainError("errors.subscription.downgradeInvalidPlan")`
  (status 400, the `DomainError` default — check `src/lib/domain-error.ts`). The current plan may be
  retired; that must still work (its rank/monthly come from `getPlanContext`, which keeps reading
  every plan).
- `src/app/upgrade/UpgradeForm.tsx` `getFriendlyError`: add the new key next to
  `errors.subscription.downgradeInGrace` (`return t(code)`).
- i18n vi + en: `errors.subscription.downgradeInvalidPlan` next to `downgradeInGrace`.
  vi: "Gói này không còn để chuyển xuống. Hãy chọn gói khác." en: "This plan is no longer available to
  switch to. Please pick another plan."

Tests (`src/lib/subscription.test.ts`):

- **Replace** the test at line ~566 that expects `tier === "unknown-plan"`: an unknown target now
  rejects with the new key and `user.update` / `subscriptionEvent.create` are **not** called.
- Retired lower plan (`isActive: false`, rank below current) ⇒ same rejection, no write.
- Active lower paid plan with no MONTH price ⇒ same rejection, no write.
- User **on a retired plan** (current tier inactive) downgrading to an active lower plan ⇒ succeeds
  with the converted days (pins that retiring the current plan does not block leaving it).
- Target `"free"` (active row, monthly 0) still succeeds as today.
- `UpgradeForm.test.tsx`: a 400 with `error: "errors.subscription.downgradeInvalidPlan"` shows the
  translated text, not the raw key.

### Task 3 — retired plans keep their subscribers (#119)

`src/lib/entitlements.ts` `getCatalog`:

- Load **every** plan (drop `where: { isActive: true }`), select `isActive`.
- Build `cells` for every plan, so `cellFor` finds a retired plan's cells.
- `catalog.plans` keeps **only active** plans (so `resolveRequiredPlan` never sends an upsell to a
  retired plan, and the admin "most generous" value is computed over plans on sale — unchanged
  behaviour for both).
- Update the JSDoc: "cells: every plan (a retired plan keeps serving its subscribers until expiry,
  D-499); plans: on sale only".

Tests (`src/lib/entitlements.test.ts` + `entitlements-core.test.ts` as fits):

- A user whose `tier` is a retired plan, not expired, gets that plan's values from `requireFeature`
  (passes), `getLimit` (paid number) and `getEntitlementSnapshot` (paid values) — **not** free.
- The same user past `tierExpiresAt + GRACE_DAYS` gets free values (unchanged, via `effectiveTier`).
- Owner-tier path: `hasFeatureForTier(<retired key>, …)` and `getLimitForTier` return the retired
  plan's values (a co-teacher sees the owner's paid padlock state — D-219).
- `resolveRequiredPlan` never returns a retired plan even when it is the cheapest one enabling the
  feature; admin most-generous value ignores a retired plan.
- An unknown key (no row at all) still resolves to free cells (unchanged).

### Task 4 — admin plan routes refuse key change and in-use delete (#119)

`src/app/api/admin/plans/[id]/route.ts`:

- **PATCH:** read the plan first (`findUnique`; missing ⇒ let the existing `update` P2025 path give 404,
  or return 404 the same way). When the body has `key` and it differs from the stored key ⇒
  `jsonError(409, "errors.plan.keyImmutable")` (or a `DomainError(…, 409)`), nothing written, no audit
  row. Same key ⇒ proceeds (the dialog always sends it). `isActive: false` ⇒ proceeds.
- **DELETE:** read the plan; then ⇒ 409 `errors.plan.inUse` when `plan.key === "free"`, or
  `prisma.user.count({ where: { tier: plan.key } }) > 0`, or
  `prisma.order.count({ where: { planKey: plan.key } }) > 0`. Nothing deleted, no audit row, no
  `invalidateEntitlements`. Otherwise delete as today.
- i18n vi + en, next to the other admin plan errors (find where `admin.plans.deleteFailed` lives;
  error keys go under `errors.plan.*` — create the group if absent):
  - `errors.plan.keyImmutable` — vi "Không đổi được mã gói sau khi tạo." en "A plan key cannot be
    changed after the plan is created."
  - `errors.plan.inUse` — vi "Gói đang có người dùng hoặc đơn hàng, không xoá được. Hãy tắt gói để
    ngừng bán." en "This plan has users or orders and cannot be deleted. Turn it off to stop selling
    it."

Tests (`src/app/api/admin/plans/[id]/route.test.ts`), each asserting status + body + that
`plan.update` / `plan.delete` / `logAdminAction` / `invalidateEntitlements` are **not** called on a
409:

- PATCH key changed ⇒ 409; PATCH same key + `isActive: false` ⇒ 200 and `isActive` written.
- DELETE `free` ⇒ 409; DELETE with 1 user on the key ⇒ 409; with 0 users and 1 order ⇒ 409; unused ⇒
  200 as today. Non-admin ⇒ 403 unchanged.
- `src/app/admin/plans/PlansManager.test.tsx`: the DELETE answering 409 `errors.plan.inUse` shows the
  translated text (check how `useFormErrors` routes the envelope; the banner must not show the raw
  key and must not be the generic `deleteFailed` fallback).

### Task 5 — VietQR webhook keeps only the minimum (#126)

`src/app/api/payments/vietqr/webhook/route.ts`: replace `bankNotification: payload` with
`bankNotification: { amount, orderCode, ...(payload.timestamp !== undefined ? { timestamp: payload.timestamp } : {}) }`
(`amount` and `orderCode` are the values already parsed above). Update the comment on
`vietqrWebhookSchema` in `validation.ts` ("title/timestamp are kept for the audit trail" is no longer
true: only `timestamp` is kept; `title` stays accepted, not stored).

Tests (`route.test.ts`): on a successful match the `order.updateMany` data has
`rawPayload.bankNotification` **equal** to `{ amount, orderCode, timestamp }` (exact `toEqual`), and
`JSON.stringify(rawPayload)` contains neither the balance figure from the fixture text nor
`"text"` / `"title"` / `"package_name"`. Without `timestamp` in the body the key is absent.
`prevPayload` fields are still kept.

### Task 6 — migration: strip the bank text from old orders (#126)

New `prisma/migrations/20261214120000_strip_vietqr_bank_text/migration.sql`, data-only, header comment
in the style of `20261211120000_returned_submissions_clear_grade` (D-499 / #126; idempotent; no DDL;
**apply AFTER the new code is deployed** — old code writes the text again):

```sql
UPDATE "littlehouse"."orders"
SET "rawPayload" = jsonb_set(
  "rawPayload",
  '{bankNotification}',
  (("rawPayload"->'bankNotification') - 'text' - 'title' - 'package_name')
    || jsonb_build_object('amount', "amount", 'orderCode', "orderCode")
)
WHERE jsonb_typeof("rawPayload"->'bankNotification') = 'object'
  AND ("rawPayload"->'bankNotification') ?| ARRAY['text', 'title', 'package_name'];
```

(`amount` equals the bank amount: the webhook activates only on an exact match.) No schema change, no
`db:generate`. **Do not run it.** Test: none in vitest (SQL); the controller checks it read-only.

## Docs (controller / later brief — not the code brief)

`docs/api` regenerated by `npm run docs:check` tooling as the repo does; `docs/product/features/`
F-051 (OQ-051-1 closed), F-059 (OQ-059-1 closed), F-057 (OQ-057-2 closed); legal register §2.2 row
"Thanh toán", §3 Đ.27 row, §6 R-12 = "MỘT PHẦN — tối thiểu hoá ĐÃ LÀM (D-499); hạn giữ mở (#112)",
§9 history, then `node .claude/skills/legal-compliance/build-html.mjs`. D-499 entry.

## Release notes (for D-499 and the PR)

- Run `npm run db:migrate:deploy` **after** deploy (Task 6). Idempotent.
- No env change. No layout-guard file touched.
