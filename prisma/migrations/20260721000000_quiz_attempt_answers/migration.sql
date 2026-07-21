-- Persist the learner's submitted answer map on each quiz attempt so a completed
-- QUIZ lesson can be reopened for per-question review (additive, nullable) — D-220.
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "answers" JSONB;
