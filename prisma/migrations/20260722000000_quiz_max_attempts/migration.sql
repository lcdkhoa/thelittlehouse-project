-- Teacher-set per-quiz attempt cap (D-226). Additive, nullable — null = unlimited.
-- Replaces the plan-gated `quiz_retries` feature (removed below): retries are now a
-- course-management setting the teacher owns, not a paid entitlement.
ALTER TABLE "littlehouse"."quizzes" ADD COLUMN "maxAttempts" INTEGER;

-- Retire the `quiz_retries` feature entirely (registry + seed already drop it).
-- Delete its per-plan values first, then the feature row. Safe if already absent.
DELETE FROM "littlehouse"."plan_features"
WHERE "featureId" IN (
  SELECT "id" FROM "littlehouse"."features" WHERE "key" = 'quiz_retries'
);
DELETE FROM "littlehouse"."features" WHERE "key" = 'quiz_retries';
