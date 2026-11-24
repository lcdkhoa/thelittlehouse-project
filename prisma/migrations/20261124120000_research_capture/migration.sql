-- Ghi nhận dữ liệu cho mẫu luận văn (spec 2026-11-24-research-export-full). Additive + backfill.

-- CreateTable
CREATE TABLE "littlehouse"."lesson_activities" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "firstOpenedAt" TIMESTAMP(3) NOT NULL,
    "lastOpenedAt" TIMESTAMP(3) NOT NULL,
    "lastBeatAt" TIMESTAMP(3) NOT NULL,
    "visitCount" INTEGER NOT NULL DEFAULT 1,
    "activeSeconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "lesson_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "littlehouse"."submission_versions" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "versionNo" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "contentKey" TEXT,
    "attachments" JSONB,
    "revisionReason" TEXT,
    "grade" INTEGER,
    "rubricScores" JSONB,
    "feedback" TEXT,
    "gradedAt" TIMESTAMP(3),
    "gradedById" TEXT,

    CONSTRAINT "submission_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lesson_activities_userId_lessonId_key" ON "littlehouse"."lesson_activities"("userId", "lessonId");

-- CreateIndex
CREATE INDEX "lesson_activities_lessonId_idx" ON "littlehouse"."lesson_activities"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "submission_versions_submissionId_versionNo_key" ON "littlehouse"."submission_versions"("submissionId", "versionNo");

-- AlterTable
ALTER TABLE "littlehouse"."quizzes" ADD COLUMN "askRetakeReflection" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "retakeReflection" TEXT;

-- AlterTable
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "questionResults" JSONB;

-- AlterTable
ALTER TABLE "littlehouse"."assignments" ADD COLUMN "askRevisionReason" BOOLEAN NOT NULL DEFAULT false;

-- AddForeignKey
ALTER TABLE "littlehouse"."lesson_activities" ADD CONSTRAINT "lesson_activities_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."lesson_activities" ADD CONSTRAINT "lesson_activities_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."submission_versions" ADD CONSTRAINT "submission_versions_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "littlehouse"."submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: mỗi Submission hiện có thành bản 1 (nội dung trỏ khoá R2 cũ).
INSERT INTO "littlehouse"."submission_versions"
  ("id","submissionId","versionNo","submittedAt","contentKey","attachments","grade","rubricScores","feedback","gradedAt","gradedById")
SELECT gen_random_uuid()::text, s."id", 1, s."submittedAt",
       'courses/' || m."courseId" || '/submissions/' || s."assignmentId" || '/' || s."userId" || '.json',
       s."attachments", s."grade", s."rubricScores", s."feedback", s."gradedAt", s."gradedById"
FROM "littlehouse"."submissions" s
JOIN "littlehouse"."assignments" a ON a."id" = s."assignmentId"
JOIN "littlehouse"."lessons" l ON l."id" = a."lessonId"
JOIN "littlehouse"."modules" m ON m."id" = l."moduleId";
