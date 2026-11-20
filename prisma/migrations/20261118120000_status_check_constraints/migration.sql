-- Status CHECK constraints (D-460 H6). Additive; values mirror src/lib/status-values.ts.

-- AddCheckConstraint
ALTER TABLE "littlehouse"."orders" ADD CONSTRAINT "orders_status_check" CHECK ("status" IN ('PENDING', 'PAID', 'FAILED', 'CANCELED'));

-- AddCheckConstraint
ALTER TABLE "littlehouse"."discounts" ADD CONSTRAINT "discounts_kind_check" CHECK ("kind" IN ('CODE', 'AUTO'));

-- AddCheckConstraint
ALTER TABLE "littlehouse"."discounts" ADD CONSTRAINT "discounts_type_check" CHECK ("type" IN ('PERCENT', 'FIXED'));

-- AddCheckConstraint
ALTER TABLE "littlehouse"."subscription_events" ADD CONSTRAINT "subscription_events_type_check" CHECK ("type" IN ('GRANT', 'RENEW', 'UPGRADE', 'DOWNGRADE', 'EXPIRE', 'ADMIN'));

-- AddCheckConstraint
ALTER TABLE "littlehouse"."cert_revocation_requests" ADD CONSTRAINT "cert_revocation_requests_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected'));

-- AddCheckConstraint
ALTER TABLE "littlehouse"."device_login_requests" ADD CONSTRAINT "device_login_requests_status_check" CHECK ("status" IN ('PENDING', 'APPROVED', 'CONSUMED', 'EXPIRED'));
