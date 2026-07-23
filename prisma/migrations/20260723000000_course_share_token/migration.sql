-- Add nullable shareToken for Guest Mode share links (independent of visibility).
ALTER TABLE "littlehouse"."courses" ADD COLUMN "shareToken" TEXT;
CREATE UNIQUE INDEX "courses_shareToken_key" ON "littlehouse"."courses"("shareToken");
