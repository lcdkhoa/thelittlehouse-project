-- D-471: mốc nhắc gia hạn cuối cùng đã gửi cho users.expiryReminderFor. Additive only, cột nullable.
-- CreateEnum
CREATE TYPE "littlehouse"."ExpiryReminderStage" AS ENUM ('T7', 'T3', 'T1', 'GRACE_START', 'GRACE_LAST');

-- AlterTable
ALTER TABLE "littlehouse"."users" ADD COLUMN "expiryReminderStage" "littlehouse"."ExpiryReminderStage";
