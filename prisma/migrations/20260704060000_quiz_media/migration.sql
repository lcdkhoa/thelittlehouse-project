-- Migration: quiz_media
-- D-140: image/video attachments on quiz questions & answers (quiz_media feature).
-- Adds a QuizMediaKind enum and nullable mediaUrl/mediaKind columns to
-- questions, question_options, bank_questions, bank_question_options. Matching
-- pair media lives inside the existing JSON `data` column (no schema change).
-- Non-destructive (additive only).

-- How an attachment renders: IMAGE = <img>, VIDEO = YouTube/Vimeo/direct embed.
CREATE TYPE "littlehouse"."QuizMediaKind" AS ENUM ('IMAGE', 'VIDEO');

ALTER TABLE "littlehouse"."questions"
  ADD COLUMN "mediaUrl"  TEXT,
  ADD COLUMN "mediaKind" "littlehouse"."QuizMediaKind";

ALTER TABLE "littlehouse"."question_options"
  ADD COLUMN "mediaUrl"  TEXT,
  ADD COLUMN "mediaKind" "littlehouse"."QuizMediaKind";

ALTER TABLE "littlehouse"."bank_questions"
  ADD COLUMN "mediaUrl"  TEXT,
  ADD COLUMN "mediaKind" "littlehouse"."QuizMediaKind";

ALTER TABLE "littlehouse"."bank_question_options"
  ADD COLUMN "mediaUrl"  TEXT,
  ADD COLUMN "mediaKind" "littlehouse"."QuizMediaKind";
