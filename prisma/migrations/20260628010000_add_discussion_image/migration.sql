-- Migration: add_discussion_image
-- Adds an optional single chat-light image attachment to discussion messages
-- (Cloudinary URL). Additive + nullable — non-destructive. See D-89/A5.

ALTER TABLE "littlehouse"."discussion_messages"
  ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
