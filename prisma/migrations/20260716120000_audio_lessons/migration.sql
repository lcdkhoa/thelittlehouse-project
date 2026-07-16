-- Add AUDIO to the lesson type + quiz media kind enums, and Lesson.audioUrl (D-188).
-- Safe as a single file: the new enum values are not USED in any statement here
-- (only a TEXT column is added), so no same-transaction enum-use restriction applies.
ALTER TYPE "littlehouse"."LessonType" ADD VALUE IF NOT EXISTS 'AUDIO';
ALTER TYPE "littlehouse"."QuizMediaKind" ADD VALUE IF NOT EXISTS 'AUDIO';

ALTER TABLE "littlehouse"."lessons" ADD COLUMN IF NOT EXISTS "audioUrl" TEXT;
