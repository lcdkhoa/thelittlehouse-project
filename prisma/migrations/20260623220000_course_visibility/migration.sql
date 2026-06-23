-- Course visibility (DRAFT/PRIVATE/PUBLIC) replaces the `published` boolean.
-- Invite allowlist for PRIVATE courses. See Decision Log D-41.

-- CreateEnum
CREATE TYPE "littlehouse"."Visibility" AS ENUM ('DRAFT', 'PRIVATE', 'PUBLIC');

-- AlterTable: add visibility, backfill from published, drop published.
ALTER TABLE "littlehouse"."courses"
  ADD COLUMN "visibility" "littlehouse"."Visibility" NOT NULL DEFAULT 'DRAFT';

UPDATE "littlehouse"."courses"
  SET "visibility" = CASE WHEN "published" = true THEN 'PUBLIC'::"littlehouse"."Visibility"
                          ELSE 'DRAFT'::"littlehouse"."Visibility" END;

ALTER TABLE "littlehouse"."courses" DROP COLUMN "published";

-- CreateTable: invite allowlist for PRIVATE courses
CREATE TABLE "littlehouse"."course_invites" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "invitedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "course_invites_courseId_email_key" ON "littlehouse"."course_invites"("courseId", "email");

-- CreateIndex
CREATE INDEX "course_invites_email_idx" ON "littlehouse"."course_invites"("email");

-- AddForeignKey
ALTER TABLE "littlehouse"."course_invites" ADD CONSTRAINT "course_invites_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
