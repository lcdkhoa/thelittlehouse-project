-- Migration: lesson_notes
-- Notes & highlights (D-145): learner annotations on lessons. One table;
-- kind derived (anchor => highlight, timestampSec => video note, both null
-- => free-standing note). courseId denormalized with a real FK.
-- Non-destructive (additive only).

CREATE TABLE "littlehouse"."lesson_notes" (
  "id"           TEXT NOT NULL,
  "userId"       TEXT NOT NULL,
  "lessonId"     TEXT NOT NULL,
  "courseId"     TEXT NOT NULL,
  "body"         TEXT NOT NULL DEFAULT '',
  "anchor"       JSONB,
  "color"        TEXT,
  "timestampSec" INTEGER,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ NOT NULL,
  CONSTRAINT "lesson_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "lesson_notes_userId_courseId_idx" ON "littlehouse"."lesson_notes"("userId", "courseId");
CREATE INDEX "lesson_notes_userId_lessonId_idx" ON "littlehouse"."lesson_notes"("userId", "lessonId");
CREATE INDEX "lesson_notes_lessonId_idx" ON "littlehouse"."lesson_notes"("lessonId");

ALTER TABLE "littlehouse"."lesson_notes"
  ADD CONSTRAINT "lesson_notes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_notes"
  ADD CONSTRAINT "lesson_notes_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."lesson_notes"
  ADD CONSTRAINT "lesson_notes_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
