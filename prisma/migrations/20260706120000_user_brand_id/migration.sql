-- D-154 multi-brand white-label: brand the account signed up under.
-- Nullable; NULL = default brand ("nha-nho"). Additive + idempotent-safe.
ALTER TABLE "littlehouse"."users" ADD COLUMN "brand_id" TEXT;
