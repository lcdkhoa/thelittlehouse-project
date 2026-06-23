-- AlterTable: whether passing the quiz gates lesson completion
ALTER TABLE "littlehouse"."quizzes" ADD COLUMN     "required" BOOLEAN NOT NULL DEFAULT true;
