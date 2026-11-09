-- Integrity "reviewed" state (D-441). Additive only.
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "integrityReviewedAt" TIMESTAMP(3),
ADD COLUMN "integrityReviewedById" TEXT;
