-- Add profile fields to users table
-- username (unique), phone, dateOfBirth, gender
-- All nullable so existing rows are unaffected.

ALTER TABLE "littlehouse"."users" ADD COLUMN "username" TEXT;
ALTER TABLE "littlehouse"."users" ADD COLUMN "phone" TEXT;
ALTER TABLE "littlehouse"."users" ADD COLUMN "dateOfBirth" TIMESTAMP(3);
ALTER TABLE "littlehouse"."users" ADD COLUMN "gender" TEXT;

CREATE UNIQUE INDEX "users_username_key" ON "littlehouse"."users"("username");
