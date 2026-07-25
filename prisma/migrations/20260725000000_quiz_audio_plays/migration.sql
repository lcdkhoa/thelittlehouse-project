-- Quiz audio play budget (D-250). Additive: 1 table, nothing existing is touched.
-- Server-side source of truth for "listen at most N times" on a quiz question's
-- audio. N lives in Question.data.audioMaxPlays (0/absent = unlimited).
--
-- attemptKey = QuizAttempt.id for an exam quiz, or '' when the quiz creates no
-- attempt. '' rather than NULL on purpose: Postgres treats every NULL as distinct
-- in a unique index, so NULL would let the upsert create duplicate rows.

-- CreateTable
CREATE TABLE "littlehouse"."quiz_audio_plays" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "attemptKey" TEXT NOT NULL DEFAULT '',
    "plays" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quiz_audio_plays_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quiz_audio_plays_userId_questionId_attemptKey_key" ON "littlehouse"."quiz_audio_plays"("userId", "questionId", "attemptKey");
CREATE INDEX "quiz_audio_plays_lessonId_idx" ON "littlehouse"."quiz_audio_plays"("lessonId");

-- AddForeignKey
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD CONSTRAINT "quiz_audio_plays_userId_fkey" FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."quiz_audio_plays" ADD CONSTRAINT "quiz_audio_plays_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "littlehouse"."lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
