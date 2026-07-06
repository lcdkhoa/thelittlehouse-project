-- Narrow audit trail for course backup download / restore actions. See
-- docs/superpowers/specs/2026-07-06-course-backup-restore-design.md.

-- CreateTable
CREATE TABLE "littlehouse"."course_backup_audit_logs" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "courseTitle" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "course_backup_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_backup_audit_logs_courseId_idx" ON "littlehouse"."course_backup_audit_logs"("courseId");

-- CreateIndex
CREATE INDEX "course_backup_audit_logs_actorId_idx" ON "littlehouse"."course_backup_audit_logs"("actorId");

-- CreateIndex
CREATE INDEX "course_backup_audit_logs_action_idx" ON "littlehouse"."course_backup_audit_logs"("action");
