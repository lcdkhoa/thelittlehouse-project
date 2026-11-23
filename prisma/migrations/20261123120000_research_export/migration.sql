-- Xuất theo mẫu luận văn (spec 2026-11-23). Additive only.

-- CreateTable
CREATE TABLE "littlehouse"."video_watches" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "durationSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxWatchedSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fullWatchedAt" TIMESTAMP(3),
    "rewatchCount" INTEGER NOT NULL DEFAULT 0,
    "lastSessionId" TEXT,
    "lastBeatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "video_watches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "littlehouse"."checkpoint_first_answers" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "questionId" TEXT NOT NULL,
    "atSeconds" INTEGER NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checkpoint_first_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "video_watches_userId_lessonId_key" ON "littlehouse"."video_watches"("userId", "lessonId");

-- CreateIndex
CREATE INDEX "video_watches_lessonId_idx" ON "littlehouse"."video_watches"("lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_first_answers_userId_lessonId_ordinal_key" ON "littlehouse"."checkpoint_first_answers"("userId", "lessonId", "ordinal");

-- CreateIndex
CREATE INDEX "checkpoint_first_answers_lessonId_idx" ON "littlehouse"."checkpoint_first_answers"("lessonId");

-- AlterTable
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "discussionFields" JSONB;

-- AlterTable
ALTER TABLE "littlehouse"."discussion_messages" ADD COLUMN "fields" JSONB;

-- AddForeignKey
ALTER TABLE "littlehouse"."video_watches" ADD CONSTRAINT "video_watches_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."video_watches" ADD CONSTRAINT "video_watches_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."checkpoint_first_answers" ADD CONSTRAINT "checkpoint_first_answers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "littlehouse"."checkpoint_first_answers" ADD CONSTRAINT "checkpoint_first_answers_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
