-- D-499 / #126: Strip bank balance text, title, and package_name from existing VietQR orders,
-- keeping only { amount, orderCode, timestamp? } in rawPayload.bankNotification (Luật 91/2025 Đ.27).
-- Idempotent, data-only (no DDL). Do NOT apply before the new code is deployed.
-- Apply AFTER deploying the new code: the old code writes the full bank text again on new payments.

UPDATE "littlehouse"."orders"
SET "rawPayload" = jsonb_set(
  "rawPayload",
  '{bankNotification}',
  (("rawPayload"->'bankNotification') - 'text' - 'title' - 'package_name')
    || jsonb_build_object('amount', "amount", 'orderCode', "orderCode")
)
WHERE jsonb_typeof("rawPayload"->'bankNotification') = 'object'
  AND ("rawPayload"->'bankNotification') ?| ARRAY['text', 'title', 'package_name'];
