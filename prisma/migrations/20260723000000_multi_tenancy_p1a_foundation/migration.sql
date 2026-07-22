-- Multi-tenancy P1a: Tenant/TenantDomain + tenant_id on 34 scoped models, backfill to root.
-- Behaviour-neutral: columns are added + backfilled but read by nothing until P1b.

-- 1. New tables ------------------------------------------------------------
CREATE TABLE "littlehouse"."tenants" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "datasource_key" TEXT NOT NULL DEFAULT 'shared',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenants_slug_key" ON "littlehouse"."tenants"("slug");

CREATE TABLE "littlehouse"."tenant_domains" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "hostname" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "verified_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tenant_domains_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tenant_domains_hostname_key" ON "littlehouse"."tenant_domains"("hostname");
CREATE INDEX "tenant_domains_tenant_id_idx" ON "littlehouse"."tenant_domains"("tenant_id");
ALTER TABLE "littlehouse"."tenant_domains"
  ADD CONSTRAINT "tenant_domains_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Seed the root tenant (no domain rows — root is the fallback) -----------
INSERT INTO "littlehouse"."tenants" ("id","slug","name","status","datasource_key","created_at","updated_at")
VALUES ('root','root','Ngôi Nhà Nhỏ','active','shared',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);

-- 3. Add nullable tenant_id to every scoped table --------------------------
ALTER TABLE "littlehouse"."users" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."categories" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_series" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."courses" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_favorites" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lesson_notes" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_invites" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."admin_audit_logs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_settings" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_proctor_configs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_cert_configs" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."certificates" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."cert_revocation_requests" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."modules" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lessons" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."media_assets" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."sections" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."quizzes" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."questions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."question_options" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."bank_questions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."bank_question_options" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."assignments" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."submissions" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."enrollments" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."lesson_progress" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."quiz_attempts" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."discussion_messages" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."module_unlocks" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notifications" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notification_receipts" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."notification_preferences" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."course_teachers" ADD COLUMN "tenant_id" TEXT;
ALTER TABLE "littlehouse"."live_sessions" ADD COLUMN "tenant_id" TEXT;

-- 4. Backfill every scoped table to root ----------------------------------
UPDATE "littlehouse"."users" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."categories" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_series" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."courses" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_favorites" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lesson_notes" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_invites" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."admin_audit_logs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_settings" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_proctor_configs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_cert_configs" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."certificates" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."cert_revocation_requests" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."modules" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lessons" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."media_assets" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."sections" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."quizzes" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."questions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."question_options" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."bank_questions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."bank_question_options" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."assignments" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."submissions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."enrollments" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."lesson_progress" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."quiz_attempts" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."discussion_messages" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."module_unlocks" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notifications" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notification_receipts" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."notification_preferences" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."course_teachers" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;
UPDATE "littlehouse"."live_sessions" SET "tenant_id" = 'root' WHERE "tenant_id" IS NULL;

-- 5. Enforce NOT NULL + FK (Restrict) + index on every scoped table --------
ALTER TABLE "littlehouse"."users" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."users" ADD CONSTRAINT "users_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "users_tenant_id_idx" ON "littlehouse"."users"("tenant_id");

ALTER TABLE "littlehouse"."categories" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."categories" ADD CONSTRAINT "categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "categories_tenant_id_idx" ON "littlehouse"."categories"("tenant_id");

ALTER TABLE "littlehouse"."course_series" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_series" ADD CONSTRAINT "course_series_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_series_tenant_id_idx" ON "littlehouse"."course_series"("tenant_id");

ALTER TABLE "littlehouse"."courses" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."courses" ADD CONSTRAINT "courses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "courses_tenant_id_idx" ON "littlehouse"."courses"("tenant_id");

ALTER TABLE "littlehouse"."course_favorites" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_favorites" ADD CONSTRAINT "course_favorites_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_favorites_tenant_id_idx" ON "littlehouse"."course_favorites"("tenant_id");

ALTER TABLE "littlehouse"."lesson_notes" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."lesson_notes" ADD CONSTRAINT "lesson_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "lesson_notes_tenant_id_idx" ON "littlehouse"."lesson_notes"("tenant_id");

ALTER TABLE "littlehouse"."course_invites" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_invites" ADD CONSTRAINT "course_invites_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_invites_tenant_id_idx" ON "littlehouse"."course_invites"("tenant_id");

ALTER TABLE "littlehouse"."admin_audit_logs" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "admin_audit_logs_tenant_id_idx" ON "littlehouse"."admin_audit_logs"("tenant_id");

ALTER TABLE "littlehouse"."course_settings" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_settings" ADD CONSTRAINT "course_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_settings_tenant_id_idx" ON "littlehouse"."course_settings"("tenant_id");

ALTER TABLE "littlehouse"."course_proctor_configs" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_proctor_configs" ADD CONSTRAINT "course_proctor_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_proctor_configs_tenant_id_idx" ON "littlehouse"."course_proctor_configs"("tenant_id");

ALTER TABLE "littlehouse"."course_cert_configs" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_cert_configs" ADD CONSTRAINT "course_cert_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_cert_configs_tenant_id_idx" ON "littlehouse"."course_cert_configs"("tenant_id");

ALTER TABLE "littlehouse"."certificates" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."certificates" ADD CONSTRAINT "certificates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "certificates_tenant_id_idx" ON "littlehouse"."certificates"("tenant_id");

ALTER TABLE "littlehouse"."cert_revocation_requests" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."cert_revocation_requests" ADD CONSTRAINT "cert_revocation_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "cert_revocation_requests_tenant_id_idx" ON "littlehouse"."cert_revocation_requests"("tenant_id");

ALTER TABLE "littlehouse"."modules" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."modules" ADD CONSTRAINT "modules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "modules_tenant_id_idx" ON "littlehouse"."modules"("tenant_id");

ALTER TABLE "littlehouse"."lessons" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."lessons" ADD CONSTRAINT "lessons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "lessons_tenant_id_idx" ON "littlehouse"."lessons"("tenant_id");

ALTER TABLE "littlehouse"."media_assets" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."media_assets" ADD CONSTRAINT "media_assets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "media_assets_tenant_id_idx" ON "littlehouse"."media_assets"("tenant_id");

ALTER TABLE "littlehouse"."sections" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."sections" ADD CONSTRAINT "sections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "sections_tenant_id_idx" ON "littlehouse"."sections"("tenant_id");

ALTER TABLE "littlehouse"."quizzes" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."quizzes" ADD CONSTRAINT "quizzes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "quizzes_tenant_id_idx" ON "littlehouse"."quizzes"("tenant_id");

ALTER TABLE "littlehouse"."questions" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."questions" ADD CONSTRAINT "questions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "questions_tenant_id_idx" ON "littlehouse"."questions"("tenant_id");

ALTER TABLE "littlehouse"."question_options" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."question_options" ADD CONSTRAINT "question_options_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "question_options_tenant_id_idx" ON "littlehouse"."question_options"("tenant_id");

ALTER TABLE "littlehouse"."bank_questions" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."bank_questions" ADD CONSTRAINT "bank_questions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "bank_questions_tenant_id_idx" ON "littlehouse"."bank_questions"("tenant_id");

ALTER TABLE "littlehouse"."bank_question_options" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."bank_question_options" ADD CONSTRAINT "bank_question_options_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "bank_question_options_tenant_id_idx" ON "littlehouse"."bank_question_options"("tenant_id");

ALTER TABLE "littlehouse"."assignments" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."assignments" ADD CONSTRAINT "assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "assignments_tenant_id_idx" ON "littlehouse"."assignments"("tenant_id");

ALTER TABLE "littlehouse"."submissions" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."submissions" ADD CONSTRAINT "submissions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "submissions_tenant_id_idx" ON "littlehouse"."submissions"("tenant_id");

ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."enrollments" ADD CONSTRAINT "enrollments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "enrollments_tenant_id_idx" ON "littlehouse"."enrollments"("tenant_id");

ALTER TABLE "littlehouse"."lesson_progress" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."lesson_progress" ADD CONSTRAINT "lesson_progress_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "lesson_progress_tenant_id_idx" ON "littlehouse"."lesson_progress"("tenant_id");

ALTER TABLE "littlehouse"."quiz_attempts" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."quiz_attempts" ADD CONSTRAINT "quiz_attempts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "quiz_attempts_tenant_id_idx" ON "littlehouse"."quiz_attempts"("tenant_id");

ALTER TABLE "littlehouse"."discussion_messages" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."discussion_messages" ADD CONSTRAINT "discussion_messages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "discussion_messages_tenant_id_idx" ON "littlehouse"."discussion_messages"("tenant_id");

ALTER TABLE "littlehouse"."module_unlocks" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."module_unlocks" ADD CONSTRAINT "module_unlocks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "module_unlocks_tenant_id_idx" ON "littlehouse"."module_unlocks"("tenant_id");

ALTER TABLE "littlehouse"."notifications" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."notifications" ADD CONSTRAINT "notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "notifications_tenant_id_idx" ON "littlehouse"."notifications"("tenant_id");

ALTER TABLE "littlehouse"."notification_receipts" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."notification_receipts" ADD CONSTRAINT "notification_receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "notification_receipts_tenant_id_idx" ON "littlehouse"."notification_receipts"("tenant_id");

ALTER TABLE "littlehouse"."notification_preferences" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."notification_preferences" ADD CONSTRAINT "notification_preferences_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "notification_preferences_tenant_id_idx" ON "littlehouse"."notification_preferences"("tenant_id");

ALTER TABLE "littlehouse"."course_teachers" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."course_teachers" ADD CONSTRAINT "course_teachers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "course_teachers_tenant_id_idx" ON "littlehouse"."course_teachers"("tenant_id");

ALTER TABLE "littlehouse"."live_sessions" ALTER COLUMN "tenant_id" SET NOT NULL;
ALTER TABLE "littlehouse"."live_sessions" ADD CONSTRAINT "live_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "littlehouse"."tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "live_sessions_tenant_id_idx" ON "littlehouse"."live_sessions"("tenant_id");

-- 6. Re-scope the 5 unique constraints ------------------------------------
DROP INDEX "littlehouse"."users_email_key";
DROP INDEX "littlehouse"."users_username_key";
CREATE UNIQUE INDEX "users_tenant_id_email_key" ON "littlehouse"."users"("tenant_id","email");
CREATE UNIQUE INDEX "users_tenant_id_username_key" ON "littlehouse"."users"("tenant_id","username");
DROP INDEX "littlehouse"."categories_slug_key";
CREATE UNIQUE INDEX "categories_tenant_id_slug_key" ON "littlehouse"."categories"("tenant_id","slug");
DROP INDEX "littlehouse"."course_series_slug_key";
CREATE UNIQUE INDEX "course_series_tenant_id_slug_key" ON "littlehouse"."course_series"("tenant_id","slug");
DROP INDEX "littlehouse"."courses_slug_key";
CREATE UNIQUE INDEX "courses_tenant_id_slug_key" ON "littlehouse"."courses"("tenant_id","slug");

-- 7. Promote the owner to super-admin -------------------------------------
UPDATE "littlehouse"."users" SET "role" = 'super-admin' WHERE "email" = 'lcdkhoa@hotmail.com';
