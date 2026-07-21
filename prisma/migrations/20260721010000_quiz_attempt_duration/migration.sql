-- Persist wall-clock seconds spent on each quiz attempt (start → submit) so the
-- completed-quiz card can show "Time taken" (additive, nullable) — D-225.
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "durationSeconds" INTEGER;
