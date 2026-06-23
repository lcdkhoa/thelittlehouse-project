-- AlterTable: per-lesson completion criteria
ALTER TABLE "littlehouse"."lessons" ADD COLUMN     "completionRule" TEXT NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "littlehouse"."lessons" ADD COLUMN     "completionThreshold" INTEGER;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN     "completionEnforced" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: in-video quiz checkpoint timestamp
ALTER TABLE "littlehouse"."questions" ADD COLUMN     "atSeconds" INTEGER;
