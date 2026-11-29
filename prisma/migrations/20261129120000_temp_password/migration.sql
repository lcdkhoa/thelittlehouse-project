-- D-474: thêm cờ mật khẩu tạm trên users và cờ buộc đổi mật khẩu trên sessions. Additive only.
-- AlterTable
ALTER TABLE "littlehouse"."users" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "tempPasswordExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "littlehouse"."sessions" ADD COLUMN "forcePasswordChange" BOOLEAN NOT NULL DEFAULT false;
