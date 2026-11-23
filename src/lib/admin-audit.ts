import "server-only";
import { Prisma } from "@prisma/client";
import { logEvent, reportError } from "@/lib/observability";
import { prisma } from "./prisma";
import type { AdminAuditAction, AdminAuditResource } from "@/configs/admin-audit-actions";

/**
 * Append a row to the unified admin audit trail (Decision Log D-42, D-156).
 * Best-effort: the underlying mutation has already committed by the time we
 * log, so a logging failure must not turn a successful action into an error
 * response — we report it to the error log (`reportError`, surfaced on
 * `/admin/health`) instead.
 *
 * `action`/`resource` are typed against `ADMIN_AUDIT_ACTIONS`/
 * `ADMIN_AUDIT_RESOURCES` (src/configs/admin-audit-actions.ts) so a new call
 * site fails to compile until it's registered there — keeping the
 * `/admin/audits` filter dropdown from silently drifting out of sync.
 */
export async function logAdminAction(params: {
  actor: { id: string; email: string };
  action: AdminAuditAction;
  resource: AdminAuditResource;
  targetId?: string | null;
  targetLabel?: string | null;
  detail?: Prisma.InputJsonValue;
}): Promise<void> {
  logEvent("info", "admin", params.action, {
    resource: params.resource,
    ...(params.targetId ? { targetId: params.targetId } : {}),
  });
  try {
    await prisma.adminAuditLog.create({
      data: {
        actorId: params.actor.id,
        actorEmail: params.actor.email,
        resource: params.resource,
        targetId: params.targetId ?? null,
        targetLabel: params.targetLabel ?? null,
        action: params.action,
        detail: params.detail ?? Prisma.JsonNull,
      },
    });
  } catch (err) {
    reportError(err, {
      source: "admin",
      fields: { action: params.action, resource: params.resource },
    });
  }
}
