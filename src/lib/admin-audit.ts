import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Append a row to the admin audit trail (Decision Log D-42). Best-effort: the
 * Better Auth mutation has already committed by the time we log, so a logging
 * failure must not turn a successful action into an error response — we record
 * it to the server console instead.
 */
export async function logAdminAction(params: {
  actor: { id: string; email: string };
  action: string;
  targetUserId?: string | null;
  targetEmail?: string | null;
  detail?: Prisma.InputJsonValue;
}): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        actorId: params.actor.id,
        actorEmail: params.actor.email,
        targetUserId: params.targetUserId ?? null,
        targetEmail: params.targetEmail ?? null,
        action: params.action,
        detail: params.detail ?? Prisma.JsonNull,
      },
    });
  } catch (err) {
    console.error("[admin-audit] failed to record", params.action, err);
  }
}
