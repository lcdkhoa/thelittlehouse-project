-- Migration: phase13a_course_announcements
-- Phase 13a (D-138): per-course announcements via the notification infra.
-- Adds a COURSE notification audience + Notification.courseId (FK cascade) + index.
-- Non-destructive (additive only).

ALTER TYPE "littlehouse"."NotificationAudience" ADD VALUE IF NOT EXISTS 'COURSE';

ALTER TABLE "littlehouse"."notifications"
  ADD COLUMN "courseId" TEXT;

CREATE INDEX "notifications_courseId_publishAt_idx"
  ON "littlehouse"."notifications"("courseId", "publishAt");

ALTER TABLE "littlehouse"."notifications"
  ADD CONSTRAINT "notifications_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
