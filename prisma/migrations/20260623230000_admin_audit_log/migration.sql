-- Append-only audit trail for admin actions on users. See Decision Log D-42.

-- CreateTable
CREATE TABLE "littlehouse"."admin_audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "targetUserId" TEXT,
    "targetEmail" TEXT,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "admin_audit_logs_targetUserId_idx" ON "littlehouse"."admin_audit_logs"("targetUserId");

-- CreateIndex
CREATE INDEX "admin_audit_logs_actorId_idx" ON "littlehouse"."admin_audit_logs"("actorId");
