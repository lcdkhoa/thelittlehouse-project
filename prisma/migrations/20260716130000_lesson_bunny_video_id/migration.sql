-- Add Bunny Stream video GUID to lessons (additive, nullable) — D-193.
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "bunnyVideoId" TEXT;
