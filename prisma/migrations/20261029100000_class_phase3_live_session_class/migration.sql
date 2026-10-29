-- Class phase 3, part 1: per-class live sessions + a real column for live-session reminders.
-- Purely additive and nullable: old code never reads these columns.

ALTER TABLE "littlehouse"."live_sessions" ADD COLUMN "classId" TEXT;
CREATE INDEX "live_sessions_classId_idx" ON "littlehouse"."live_sessions"("classId");
ALTER TABLE "littlehouse"."live_sessions" ADD CONSTRAINT "live_sessions_classId_fkey" FOREIGN KEY ("classId") REFERENCES "littlehouse"."classes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."notifications" ADD COLUMN "liveSessionId" TEXT;

-- Backfill: only rows whose session still exists, so the FK below cannot fail.
UPDATE "littlehouse"."notifications" AS n
SET "liveSessionId" = n."data"->>'liveSessionId'
WHERE n."data"->>'liveSessionId' IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "littlehouse"."live_sessions" AS s WHERE s."id" = n."data"->>'liveSessionId'
  );

CREATE INDEX "notifications_liveSessionId_idx" ON "littlehouse"."notifications"("liveSessionId");
ALTER TABLE "littlehouse"."notifications" ADD CONSTRAINT "notifications_liveSessionId_fkey" FOREIGN KEY ("liveSessionId") REFERENCES "littlehouse"."live_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
