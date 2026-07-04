# VietQR webhook auto-confirm — design spec

**Date:** 2026-07-04 · **Decision Log:** D-134 · **Status:** approved by owner

## Problem

VietQR orders (D-114) are confirmed manually: the buyer scans the QR, the admin checks the bank
account and clicks Activate in `/admin/orders`. The owner runs a **self-built Android app** on his
phone that reads VCB balance notifications and can POST them to a URL. Goal: a public webhook that
matches the notification against a pending order and auto-activates it, demoting the admin from
"approver" to "auditor".

Sample notification payload:

```json
{
  "package_name": "com.VCB",
  "title": "Thông báo VCB",
  "text": "Số dư TK VCB 1033229653 +99,000 VND lúc 04-07-2026 00:38:41. Số dư 197,798 VND. Ref PARTNER.DIRECT_DEBITS_VCB.MSE.136054473639.20260704.136054473639-0818596747_LH17831002754801849",
  "timestamp": 1783100322
}
```

The `Ref …` tail contains the transfer memo, which the order page sets to the `orderCode`
(`LH` + 17 digits, `src/app/api/payments/checkout/route.ts:56`; QR `addInfo` in
`src/app/order/page.tsx`).

## Threat model (drove every decision below)

1. **Forged requests.** The payload carries no bank signature — anyone who knows the URL can POST a
   fake "+99,000 VND … \_LH<own code>" and get a free plan. → the webhook is worthless without
   authentication; all security rests on a shared secret.
2. **Attacker-controlled memo inside a REAL notification.** The `Ref` part contains the _sender's_
   free-text memo. An attacker can transfer 1,000 VND with memo `+99,000 VND luc ... _LH<code>`;
   the genuine VCB notification then contains two `+xxx VND` strings. A naive "find `+xxx VND`
   anywhere" regex activates a 99k plan for 1k. → the amount MUST be parsed from the bank-generated
   prefix only, anchored at the start of `text`.
3. **Replay.** A captured payload re-POSTed later. → signature covers a timestamp; stale requests
   rejected; PENDING→PAID claim is atomic (idempotent).
4. **Secret leakage / brute force.** → secret in env, constant-time compare, per-IP rate limit,
   admin email on every auto-activation as a detection tripwire, manual admin path kept as fallback.

## Decisions (owner-confirmed 2026-07-04)

- **Auth = HMAC-SHA256 signature** (owner codes the phone app, so no static-Bearer compromise):
  - Header `X-LH-Signature: t=<unix seconds>,v1=<hex>` where
    `v1 = HMAC_SHA256(VIETQR_WEBHOOK_SECRET, `${t}.${rawBody}`)`.
  - Verify with `crypto.timingSafeEqual`; reject when `|now − t| > 15 min` (freshness/anti-replay).
  - Secret: ≥32 random bytes, env `VIETQR_WEBHOOK_SECRET` (Vercel + phone app). No secret configured
    → endpoint disabled (503), never fails open.
- **Amount match: exact only.** Under/overpayment → no auto-activation, order stays PENDING for the
  admin (existing manual flow unchanged).
- **Admin email on every auto-activation** + `AdminAuditLog` row (`order.auto-activate`, system actor).
- **Freshness window: 15 minutes.**

## Endpoint

`POST /api/payments/vietqr/webhook` — `runtime="nodejs"`, `dynamic="force-dynamic"`, public (no session).

Processing order (fail fast, cheapest checks first):

1. **503** if `VIETQR_WEBHOOK_SECRET` unset.
2. **Rate limit** per client IP (`enforceRateLimit`, name `vietqr-webhook`, 30/60s) — brakes
   signature brute force before any crypto.
3. Read **raw body text** (needed for HMAC), parse `X-LH-Signature` → **401** on missing/bad format,
   bad signature (timing-safe), or stale `t` (>15 min skew either way).
4. `JSON.parse` + zod (`vietqrWebhookSchema`: `package_name`, `text` required; `title`, `timestamp`
   passthrough) → **400**.
5. **Parse the notification** (`matched:false` ack when any step fails — the only caller is the
   owner's app, so reasons are returned for debugging, not hidden):
   - `package_name === "com.VCB"`.
   - Amount from the **anchored, bank-generated prefix only**:
     `^Số dư TK VCB 1033229653 \+([\d.,]+) VND lúc` (account must match `VIETQR_ACCOUNT`; strip
     separators → integer). Never scan for `+xxx VND` globally (threat #2). A debit (`-`) fails the
     anchor and is ignored.
   - Order code: first `LH\d{17}` match in `text` (position-independent — Ref format varies by
     sending bank/channel; `_` prefix not required).
6. **Match order:** `findUnique` by orderCode; require `provider === "VIETQR"`,
   `status === "PENDING"`, `amount === parsed` (exact). Already PAID → idempotent `alreadyPaid` ack.
7. **Activate** (same pattern as the gateway IPN route `src/app/api/payments/[provider]/ipn/route.ts`):
   atomic `updateMany({ id, status: "PENDING" } → PAID)` + `applySubscriptionForOrder` in one
   transaction; `rawPayload` gains the notification + `autoActivatedBy: "vietqr-webhook"`;
   `refreshUserSessionCache(userId)` post-commit (D-122).
8. **Audit + alert:** `logAdminAction` with system actor
   (`{ id: "system:vietqr-webhook", email: "vietqr-webhook@system" }` — `AdminAuditLog.actorId` has
   no FK) + `adminOrderAutoActivatedEmail` to `ADMIN_EMAIL` (best-effort, never fails the request).

Response is always `jsonOk({ matched, ... })` once authenticated; the app treats non-2xx as retryable.

## Phone-app contract (owner implements)

```
t    = current unix time in seconds
sig  = hex(HMAC_SHA256(secret, t + "." + body))   // body = exact JSON string sent
POST /api/payments/vietqr/webhook
  Content-Type: application/json
  X-LH-Signature: t=<t>,v1=<sig>
  <body>
```

Body must be byte-identical to the signed string (sign the serialized string, then send that string).

## Out of scope / kept as-is

- Manual admin confirmation (`PATCH /api/admin/orders/[orderCode]/status`) stays — fallback when the
  phone is offline/killed. The atomic claim makes the two paths race-safe.
- MoMo/VNPay IPN flow untouched.
- No new DB models; `rawPayload`/`AdminAuditLog` reused.

## Accepted trade-offs

- Availability hinges on one phone being online with the forwarder app alive (Android may kill it);
  mitigated by the manual fallback, not solved.
- The VCB text format is load-bearing: if VCB rewords the notification, parsing degrades to
  `matched:false` (safe — falls back to manual), never to a wrong activation.
- `VIETQR_ACCOUNT` ("1033229653") is also hardcoded in `src/app/order/page.tsx`; keep in sync.
