-- Multi-tenancy P1c: give every scoped table's tenant_id a DEFAULT of the
-- root tenant. The Prisma tenant extension injects tenant_id on top-level
-- writes, but NESTED relation creates (e.g. question -> options) are not
-- auto-injected; this DB default makes those land in the root tenant instead
-- of violating NOT NULL. Single root tenant today (D-230/P1c). Non-destructive.

ALTER TABLE "littlehouse"."users" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."categories" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_series" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."courses" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_favorites" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."lesson_notes" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_invites" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."admin_audit_logs" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_settings" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_proctor_configs" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_cert_configs" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."certificates" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."cert_revocation_requests" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."modules" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."lessons" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."media_assets" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."sections" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."quizzes" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."questions" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."question_options" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."bank_questions" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."bank_question_options" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."assignments" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."submissions" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."enrollments" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."lesson_progress" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."quiz_attempts" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."discussion_messages" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."module_unlocks" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."notifications" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."notification_receipts" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."notification_preferences" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."course_teachers" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
ALTER TABLE "littlehouse"."live_sessions" ALTER COLUMN "tenant_id" SET DEFAULT 'root';
