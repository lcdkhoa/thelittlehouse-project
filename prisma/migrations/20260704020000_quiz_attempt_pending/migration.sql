-- Migration: quiz_attempt_pending
-- Phase 12 (D-137): a timed/pooled quiz attempt is created at `start` (score not
-- yet known) and finalized at `submit`. Allow score/passed to be null while an
-- attempt is in progress. Non-destructive (drops NOT NULL only).

ALTER TABLE "littlehouse"."quiz_attempts" ALTER COLUMN "score" DROP NOT NULL;
ALTER TABLE "littlehouse"."quiz_attempts" ALTER COLUMN "passed" DROP NOT NULL;
