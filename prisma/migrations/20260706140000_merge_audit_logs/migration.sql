-- Merge course_backup_audit_logs into admin_audit_logs into one unified audit
-- trail (D-156). Generalizes targetUserId/targetEmail into targetId/targetLabel,
-- adds a "resource" discriminator, backfills existing rows as resource='user',
-- copies course backup/restore rows across, then drops the narrow table.
-- Hand-authored: `prisma migrate dev` refuses non-interactively when a change
-- drops a non-empty table.

-- Generalize target columns
ALTER TABLE "littlehouse"."admin_audit_logs" RENAME COLUMN "targetUserId" TO "targetId";
ALTER TABLE "littlehouse"."admin_audit_logs" RENAME COLUMN "targetEmail" TO "targetLabel";

-- Add resource discriminator, backfill existing rows, then enforce NOT NULL
ALTER TABLE "littlehouse"."admin_audit_logs" ADD COLUMN "resource" TEXT;
UPDATE "littlehouse"."admin_audit_logs" SET "resource" = 'user' WHERE "resource" IS NULL;
ALTER TABLE "littlehouse"."admin_audit_logs" ALTER COLUMN "resource" SET NOT NULL;

-- Copy course backup/restore rows into the unified table
INSERT INTO "littlehouse"."admin_audit_logs"
  ("id", "actorId", "actorEmail", "resource", "targetId", "targetLabel", "action", "detail", "createdAt")
SELECT "id", "actorId", "actorEmail", 'course_backup', "courseId", "courseTitle", "action", "detail", "createdAt"
FROM "littlehouse"."course_backup_audit_logs";

-- DropTable
DROP TABLE "littlehouse"."course_backup_audit_logs";

-- Rename/add indexes to match the renamed + new columns
DROP INDEX IF EXISTS "littlehouse"."admin_audit_logs_targetUserId_idx";
CREATE INDEX "admin_audit_logs_targetId_idx" ON "littlehouse"."admin_audit_logs"("targetId");
CREATE INDEX "admin_audit_logs_resource_idx" ON "littlehouse"."admin_audit_logs"("resource");
CREATE INDEX "admin_audit_logs_action_idx" ON "littlehouse"."admin_audit_logs"("action");
