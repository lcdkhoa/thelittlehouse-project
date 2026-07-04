-- Migration: phase13b_co_teachers
-- Phase 13b (D-138): co-teachers (trợ giảng). Adds the CourseTeacher membership
-- table + TeacherInviteStatus enum. Non-destructive (additive only).

CREATE TYPE "littlehouse"."TeacherInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');

CREATE TABLE "littlehouse"."course_teachers" (
  "id"          TEXT NOT NULL,
  "courseId"    TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "invitedById" TEXT,
  "status"      "littlehouse"."TeacherInviteStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"   TIMESTAMPTZ NOT NULL,
  CONSTRAINT "course_teachers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "course_teachers_courseId_userId_key" ON "littlehouse"."course_teachers"("courseId", "userId");
CREATE INDEX "course_teachers_userId_idx" ON "littlehouse"."course_teachers"("userId");

ALTER TABLE "littlehouse"."course_teachers"
  ADD CONSTRAINT "course_teachers_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."course_teachers"
  ADD CONSTRAINT "course_teachers_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."course_teachers"
  ADD CONSTRAINT "course_teachers_invitedById_fkey"
  FOREIGN KEY ("invitedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
