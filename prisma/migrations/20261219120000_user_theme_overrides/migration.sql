-- D-505 / Theme 2.0 step 5: Add nullable JSONB column for personal shape & layout overrides.
-- Additive DDL only. Apply BEFORE deploying the new code (Prisma selects every scalar column).

ALTER TABLE "littlehouse"."users" ADD COLUMN "theme_overrides" JSONB;
