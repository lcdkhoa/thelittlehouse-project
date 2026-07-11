-- Classification (drag-and-drop into bins) + Group (composite, multi sub-exercise)
-- question types (D-175). Both are additive QuestionType enum values; the whole
-- payload lives in Question.data (classification / group) — no new tables or columns.
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'CLASSIFICATION';
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'GROUP';
