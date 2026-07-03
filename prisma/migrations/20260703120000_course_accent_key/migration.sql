-- Per-course brand accent chosen by the teacher (plan-gated: customize_appearance).
-- Whitelisted key from src/configs/course-accents.ts; NULL = brand default (pine).
ALTER TABLE "littlehouse"."courses" ADD COLUMN "accentKey" TEXT;
