-- Migration: phase11_assignments_gradebook
-- Phase 11 (D-135): ASSIGNMENT lesson type + Assignment/Submission models.
-- Adds the SubmissionStatus enum, the ASSIGNMENT value to LessonType, and the
-- assignments + submissions tables. Non-destructive (additive only).

-- New lesson type value (used by Lesson.type; column already exists).
ALTER TYPE "littlehouse"."LessonType" ADD VALUE IF NOT EXISTS 'ASSIGNMENT';

-- Submission lifecycle enum.
CREATE TYPE "littlehouse"."SubmissionStatus" AS ENUM ('SUBMITTED', 'GRADED', 'RETURNED');

CREATE TABLE "littlehouse"."assignments" (
  "id"              TEXT NOT NULL,
  "lessonId"        TEXT NOT NULL,
  "maxPoints"       INTEGER NOT NULL DEFAULT 100,
  "dueAt"           TIMESTAMPTZ,
  "allowLate"       BOOLEAN NOT NULL DEFAULT true,
  "submissionTypes" TEXT[] NOT NULL DEFAULT ARRAY['TEXT']::TEXT[],
  "maxFileSizeMB"   INTEGER NOT NULL DEFAULT 10,
  "maxFiles"        INTEGER NOT NULL DEFAULT 3,
  "rubric"          JSONB,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"       TIMESTAMPTZ NOT NULL,
  CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "assignments_lessonId_key" ON "littlehouse"."assignments"("lessonId");

CREATE TABLE "littlehouse"."submissions" (
  "id"           TEXT NOT NULL,
  "assignmentId" TEXT NOT NULL,
  "userId"       TEXT NOT NULL,
  "status"       "littlehouse"."SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
  "attachments"  JSONB,
  "grade"        INTEGER,
  "rubricScores" JSONB,
  "feedback"     TEXT,
  "gradedById"   TEXT,
  "gradedAt"     TIMESTAMPTZ,
  "submittedAt"  TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ NOT NULL,
  CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "submissions_assignmentId_userId_key" ON "littlehouse"."submissions"("assignmentId", "userId");
CREATE INDEX "submissions_userId_idx" ON "littlehouse"."submissions"("userId");

ALTER TABLE "littlehouse"."assignments"
  ADD CONSTRAINT "assignments_lessonId_fkey"
  FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."submissions"
  ADD CONSTRAINT "submissions_assignmentId_fkey"
  FOREIGN KEY ("assignmentId") REFERENCES "littlehouse"."assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."submissions"
  ADD CONSTRAINT "submissions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
