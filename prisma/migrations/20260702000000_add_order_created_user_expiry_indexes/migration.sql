-- Performance indexes (audit PERF-H5). Non-destructive.
-- Order: admin orders list sorts by createdAt desc.
CREATE INDEX IF NOT EXISTS "orders_createdAt_idx" ON "littlehouse"."orders"("createdAt");

-- User: the daily subscription cron scans paid users by tierExpiresAt
-- (expire-due and 7-day-reminder queries).
CREATE INDEX IF NOT EXISTS "users_tierExpiresAt_idx" ON "littlehouse"."users"("tierExpiresAt");
