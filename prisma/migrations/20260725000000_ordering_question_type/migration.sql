-- Ordering (drag sentences into the correct sequence) question type (D-254).
-- Additive QuestionType enum value; the whole payload lives in Question.data.ordering
-- — no new tables or columns.
--
-- `AFTER 'CLASSIFICATION'` keeps the database's enum sort order identical to the order
-- declared in schema.prisma. A bare ADD VALUE appends, which would leave the DB at
-- (… CLASSIFICATION, GROUP, ORDERING) while the schema reads
-- (… CLASSIFICATION, ORDERING, GROUP) — harmless today, but pointless drift.
ALTER TYPE "littlehouse"."QuestionType" ADD VALUE IF NOT EXISTS 'ORDERING' AFTER 'CLASSIFICATION';
