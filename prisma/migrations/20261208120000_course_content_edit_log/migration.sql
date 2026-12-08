-- D-476: ngày sửa nội dung cuối trên courses/lessons và bảng nhật ký chỉnh sửa course_edit_logs. Additive only + backfill.

-- CreateEnum
CREATE TYPE "littlehouse"."CourseEditTarget" AS ENUM ('COURSE', 'MODULE', 'SECTION', 'LESSON', 'LESSON_BODY', 'QUIZ', 'ASSIGNMENT', 'ATTACHMENT');

-- CreateEnum
CREATE TYPE "littlehouse"."CourseEditAction" AS ENUM ('CREATE', 'UPDATE', 'DELETE', 'REORDER', 'IMPORT', 'RESTORE');

-- AlterTable
ALTER TABLE "littlehouse"."courses" ADD COLUMN "contentUpdatedAt" TIMESTAMP(3),
ADD COLUMN "contentUpdatedById" TEXT;

-- AlterTable
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "lastEditedAt" TIMESTAMP(3),
ADD COLUMN "lastEditedById" TEXT;

-- CreateTable
CREATE TABLE "littlehouse"."course_edit_logs" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "actorId" TEXT,
    "impersonatorId" TEXT,
    "targetType" "littlehouse"."CourseEditTarget" NOT NULL,
    "targetId" TEXT,
    "targetLabel" TEXT NOT NULL,
    "action" "littlehouse"."CourseEditAction" NOT NULL,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "count" INTEGER NOT NULL DEFAULT 1,
    "firstAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "course_edit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "courses_contentUpdatedById_idx" ON "littlehouse"."courses"("contentUpdatedById");

-- CreateIndex
CREATE INDEX "courses_contentUpdatedAt_idx" ON "littlehouse"."courses"("contentUpdatedAt");

-- CreateIndex
CREATE INDEX "lessons_lastEditedById_idx" ON "littlehouse"."lessons"("lastEditedById");

-- CreateIndex
CREATE INDEX "course_edit_logs_courseId_lastAt_idx" ON "littlehouse"."course_edit_logs"("courseId", "lastAt");

-- CreateIndex
CREATE INDEX "course_edit_logs_actorId_idx" ON "littlehouse"."course_edit_logs"("actorId");

-- CreateIndex
CREATE INDEX "course_edit_logs_impersonatorId_idx" ON "littlehouse"."course_edit_logs"("impersonatorId");

-- CreateIndex
CREATE INDEX "course_edit_logs_lastAt_idx" ON "littlehouse"."course_edit_logs"("lastAt");

-- AddForeignKey
ALTER TABLE "littlehouse"."courses" ADD CONSTRAINT "courses_contentUpdatedById_fkey" FOREIGN KEY ("contentUpdatedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."lessons" ADD CONSTRAINT "lessons_lastEditedById_fkey" FOREIGN KEY ("lastEditedById") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."course_edit_logs" ADD CONSTRAINT "course_edit_logs_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."course_edit_logs" ADD CONSTRAINT "course_edit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."course_edit_logs" ADD CONSTRAINT "course_edit_logs_impersonatorId_fkey" FOREIGN KEY ("impersonatorId") REFERENCES "littlehouse"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: lần sửa nội dung cuối = mốc muộn nhất trong cây khoá (GREATEST bỏ qua NULL).
UPDATE "littlehouse"."courses" c SET "contentUpdatedAt" = GREATEST(
  c."updatedAt",
  (SELECT MAX(m."updatedAt") FROM "littlehouse"."modules" m WHERE m."courseId" = c.id),
  (SELECT MAX(s."updatedAt") FROM "littlehouse"."sections" s JOIN "littlehouse"."modules" m ON m.id = s."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(l."updatedAt") FROM "littlehouse"."lessons" l JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(q."updatedAt") FROM "littlehouse"."quizzes" q JOIN "littlehouse"."lessons" l ON l.id = q."lessonId" JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(a."updatedAt") FROM "littlehouse"."assignments" a JOIN "littlehouse"."lessons" l ON l.id = a."lessonId" JOIN "littlehouse"."modules" m ON m.id = l."moduleId" WHERE m."courseId" = c.id),
  (SELECT MAX(f."updatedAt") FROM "littlehouse"."lesson_attachments" f WHERE f."courseId" = c.id)
);

UPDATE "littlehouse"."lessons" l SET "lastEditedAt" = GREATEST(
  l."updatedAt",
  (SELECT q."updatedAt" FROM "littlehouse"."quizzes" q WHERE q."lessonId" = l.id),
  (SELECT a."updatedAt" FROM "littlehouse"."assignments" a WHERE a."lessonId" = l.id)
);
