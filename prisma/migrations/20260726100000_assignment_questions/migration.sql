-- Multi-question writing assignments (D-256).
-- Additive + nullable: nothing is dropped, existing assignments keep working as
-- the legacy single free-form box (questions IS NULL).
ALTER TABLE "littlehouse"."assignments" ADD COLUMN "questions" JSONB;
