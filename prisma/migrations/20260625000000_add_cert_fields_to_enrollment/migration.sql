-- Migration: add_cert_fields_to_enrollment
-- Adds completion certificate URL and issue timestamp to the enrollments table.
-- Generated for: Phase 9 (Certificate auto-generation), Decision Log D-71.

ALTER TABLE "littlehouse"."enrollments"
  ADD COLUMN IF NOT EXISTS "certUrl"      TEXT,
  ADD COLUMN IF NOT EXISTS "certIssuedAt" TIMESTAMPTZ;
