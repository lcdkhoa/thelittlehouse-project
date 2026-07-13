-- Quiz proctoring (D-182).
-- Teacher-owned per-course config + the integrity report persisted on each attempt.

-- CreateTable
CREATE TABLE "littlehouse"."course_proctor_configs" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "awayGraceSeconds" INTEGER NOT NULL DEFAULT 90,
    "pledgeText" TEXT NOT NULL DEFAULT 'Đã hiểu và không vi phạm',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_proctor_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "course_proctor_configs_courseId_key" ON "littlehouse"."course_proctor_configs"("courseId");

-- AddForeignKey
ALTER TABLE "littlehouse"."course_proctor_configs" ADD CONSTRAINT "course_proctor_configs_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: proctoring report on each quiz attempt (null = quiz was not proctored)
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "integrity" JSONB;
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "questionTimes" JSONB;
