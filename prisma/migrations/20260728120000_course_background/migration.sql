-- Content background moves from the per-learner CourseSetting row to the course
-- itself: the teacher owns the look of their course (2026-07-28).
ALTER TABLE "littlehouse"."courses"
  ADD COLUMN "bgType" TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN "bgColor" TEXT,
  ADD COLUMN "bgImage" TEXT;

-- Backfill from the OWNER's own settings row, so every live course keeps the
-- exact background its author is looking at today.
UPDATE "littlehouse"."courses" c
SET "bgType" = cs."bgType",
    "bgColor" = cs."bgColor",
    "bgImage" = cs."bgImage"
FROM "littlehouse"."course_settings" cs
WHERE cs."courseId" = c."id"
  AND cs."userId" = c."ownerId";

ALTER TABLE "littlehouse"."course_settings"
  DROP COLUMN "bgType",
  DROP COLUMN "bgColor",
  DROP COLUMN "bgImage";
