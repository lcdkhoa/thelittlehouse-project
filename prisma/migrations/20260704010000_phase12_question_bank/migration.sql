-- Migration: phase12_question_bank
-- Phase 12 (D-137): teacher question bank + quiz exam features.
-- Adds bank_questions + bank_question_options, quiz exam columns, and quiz-attempt
-- snapshot columns. Non-destructive (additive only).

-- Quiz exam features.
ALTER TABLE "littlehouse"."quizzes"
  ADD COLUMN "timeLimitSeconds" INTEGER,
  ADD COLUMN "shuffleQuestions" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "shuffleOptions"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "poolSize"         INTEGER;

-- Quiz attempt snapshot (served question set + countdown origin).
ALTER TABLE "littlehouse"."quiz_attempts"
  ADD COLUMN "servedQuestions" JSONB,
  ADD COLUMN "startedAt"       TIMESTAMPTZ;

-- Teacher-owned question bank.
CREATE TABLE "littlehouse"."bank_questions" (
  "id"          TEXT NOT NULL,
  "ownerId"     TEXT NOT NULL,
  "prompt"      TEXT NOT NULL,
  "type"        "littlehouse"."QuestionType" NOT NULL DEFAULT 'SINGLE_CHOICE',
  "explanation" TEXT,
  "points"      INTEGER NOT NULL DEFAULT 1,
  "data"        JSONB,
  "tags"        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"   TIMESTAMPTZ NOT NULL,
  CONSTRAINT "bank_questions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "bank_questions_ownerId_idx" ON "littlehouse"."bank_questions"("ownerId");

CREATE TABLE "littlehouse"."bank_question_options" (
  "id"             TEXT NOT NULL,
  "bankQuestionId" TEXT NOT NULL,
  "text"           TEXT NOT NULL,
  "isCorrect"      BOOLEAN NOT NULL DEFAULT false,
  "sortOrder"      INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "bank_question_options_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "bank_question_options_bankQuestionId_idx" ON "littlehouse"."bank_question_options"("bankQuestionId");

ALTER TABLE "littlehouse"."bank_questions"
  ADD CONSTRAINT "bank_questions_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."bank_question_options"
  ADD CONSTRAINT "bank_question_options_bankQuestionId_fkey"
  FOREIGN KEY ("bankQuestionId") REFERENCES "littlehouse"."bank_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
