-- Migration: course_certificates
-- Adds CourseCertConfig, Certificate, CertRevocationRequest; drops the demo
-- certificate columns from enrollments. See design spec 2026-07-03.

CREATE TABLE "littlehouse"."course_cert_configs" (
  "id"           TEXT NOT NULL,
  "courseId"     TEXT NOT NULL,
  "enabled"      BOOLEAN NOT NULL DEFAULT false,
  "language"     TEXT NOT NULL DEFAULT 'vi',
  "mode"         TEXT NOT NULL DEFAULT 'builtin',
  "templateId"   TEXT,
  "accentColor"  TEXT,
  "logoKey"      TEXT,
  "signatureKey" TEXT,
  "issuerName"   TEXT,
  "issuerTitle"  TEXT,
  "uploadKey"    TEXT,
  "uploadType"   TEXT,
  "anchors"      JSONB,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ NOT NULL,
  CONSTRAINT "course_cert_configs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "course_cert_configs_courseId_key" ON "littlehouse"."course_cert_configs"("courseId");

CREATE TABLE "littlehouse"."certificates" (
  "id"          TEXT NOT NULL,
  "code"        TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "courseId"    TEXT NOT NULL,
  "studentName" TEXT NOT NULL,
  "courseTitle" TEXT NOT NULL,
  "issuerName"  TEXT,
  "language"    TEXT NOT NULL DEFAULT 'vi',
  "fileKey"     TEXT NOT NULL,
  "issuedAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "revoked"     BOOLEAN NOT NULL DEFAULT false,
  "revokedAt"   TIMESTAMPTZ,
  "revokedById" TEXT,
  CONSTRAINT "certificates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "certificates_code_key" ON "littlehouse"."certificates"("code");
CREATE UNIQUE INDEX "certificates_userId_courseId_key" ON "littlehouse"."certificates"("userId", "courseId");
CREATE INDEX "certificates_courseId_idx" ON "littlehouse"."certificates"("courseId");

CREATE TABLE "littlehouse"."cert_revocation_requests" (
  "id"            TEXT NOT NULL,
  "certificateId" TEXT NOT NULL,
  "requestedById" TEXT NOT NULL,
  "reason"        TEXT NOT NULL,
  "status"        TEXT NOT NULL DEFAULT 'pending',
  "resolvedById"  TEXT,
  "resolvedAt"    TIMESTAMPTZ,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "cert_revocation_requests_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "cert_revocation_requests_certificateId_idx" ON "littlehouse"."cert_revocation_requests"("certificateId");
CREATE INDEX "cert_revocation_requests_status_idx" ON "littlehouse"."cert_revocation_requests"("status");

ALTER TABLE "littlehouse"."course_cert_configs"
  ADD CONSTRAINT "course_cert_configs_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."certificates"
  ADD CONSTRAINT "certificates_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "littlehouse"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."certificates"
  ADD CONSTRAINT "certificates_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "littlehouse"."courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "littlehouse"."cert_revocation_requests"
  ADD CONSTRAINT "cert_revocation_requests_certificateId_fkey"
  FOREIGN KEY ("certificateId") REFERENCES "littlehouse"."certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "littlehouse"."enrollments" DROP COLUMN IF EXISTS "certUrl";
ALTER TABLE "littlehouse"."enrollments" DROP COLUMN IF EXISTS "certIssuedAt";
