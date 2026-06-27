-- Migration: add_course_cover_position
-- Adds a focal-point ("x% y%") for the cover image so teachers can reposition
-- how the cover is framed on the course card. null = center (default).

ALTER TABLE "littlehouse"."courses"
  ADD COLUMN IF NOT EXISTS "coverPosition" TEXT;
