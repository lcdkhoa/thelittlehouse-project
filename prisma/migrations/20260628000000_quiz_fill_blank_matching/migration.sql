-- Migration: quiz_fill_blank_matching
-- Adds two new question types (fill-in-the-blank, matching) and a flexible
-- per-question `data` payload (accepted answers / matching pairs). Choice types
-- keep using the question_options table; the new types use `data`.

ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'FILL_BLANK';
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'MATCHING';

ALTER TABLE "littlehouse"."questions"
  ADD COLUMN IF NOT EXISTS "data" JSONB;
