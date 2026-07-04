-- Migration: phase13c_live_sessions
-- Phase 13c (D-138): scheduled live sessions (calendar + external join URL).
-- Reminders reuse the COURSE-audience notification from 13a (no new cron).
-- Non-destructive (additive only).

CREATE TABLE "littlehouse"."live_sessions" (
  "id"              TEXT NOT NULL,
  "courseId"        TEXT NOT NULL,
  "title"           TEXT NOT NULL,
  "url"             TEXT NOT NULL,
  "note"            TEXT,
  "startsAt"        TIMESTAMPTZ NOT NULL,
  "durationMinutes" INTEGER NOT NULL DEFAULT 60,
  "createdById"     TEXT,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"       TIMESTAMPTZ NOT NULL,
  CONSTRAINT "live_sessions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "live_sessions_courseId_startsAt_idx" ON "littlehouse"."live_sessions"("courseId", "startsAt");

ALTER TABLE "littlehouse"."live_sessions"
  ADD CONSTRAINT "live_sessions_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."live_sessions"
  ADD CONSTRAINT "live_sessions_createdById_fkey"
  FOREIGN KEY ("createdById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
