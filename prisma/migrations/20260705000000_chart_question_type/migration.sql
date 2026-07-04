-- Interactive chart question (D-141): additive QuestionType value. The whole
-- chart config (kind/tasks/grading/answer key) lives in Question.data.chart —
-- no new tables or columns.
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'CHART';
