-- Performance and security hardening indexes
--   admin_audit_logs.createdAt             ⇐ /api/admin/audit-logs pagination & date range filter
--   class_memberships(courseId, userId)     ⇐ active cohort check & enrollment lookup
--   device_login_requests.expiresAt         ⇐ expired device link cleanup query
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "littlehouse"."admin_audit_logs"("createdAt");
CREATE INDEX "class_memberships_courseId_userId_idx" ON "littlehouse"."class_memberships"("courseId", "userId");
CREATE INDEX "device_login_requests_expiresAt_idx" ON "littlehouse"."device_login_requests"("expiresAt");
