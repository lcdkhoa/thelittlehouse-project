import "server-only";
import { APIError } from "better-auth/api";
import { logAdminAction } from "@/lib/admin-audit";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";

type ImpersonationAuditContext = {
  path?: string;
  context?: { returned?: unknown };
};

type ImpersonateUserReturn = {
  session?: { userId?: unknown; impersonatedBy?: unknown };
  user?: { id?: unknown; email?: unknown };
};

export async function recordImpersonationAudit(ctx: ImpersonationAuditContext): Promise<void> {
  try {
    const returned = ctx.context?.returned;
    if (!returned || returned instanceof APIError || typeof returned !== "object") {
      return;
    }

    if (ctx.path === "/admin/impersonate-user") {
      const result = returned as ImpersonateUserReturn;
      const impersonatedBy = result.session?.impersonatedBy;
      const targetId = result.user?.id;
      const targetLabel = result.user?.email;
      if (
        typeof impersonatedBy !== "string" ||
        typeof targetId !== "string" ||
        typeof targetLabel !== "string"
      ) {
        return;
      }

      const admin = await prisma.user.findUnique({
        where: { id: impersonatedBy },
        select: { id: true, email: true },
      });
      if (!admin) return;

      await logAdminAction({
        actor: admin,
        action: "impersonate.start",
        resource: "user",
        targetId,
        targetLabel,
      });
      return;
    }

    if (ctx.path === "/admin/stop-impersonating") {
      const result = returned as ImpersonateUserReturn;
      const id = result.user?.id;
      const email = result.user?.email;
      if (typeof id !== "string" || typeof email !== "string") return;

      // The stop result only carries the admin's own identity, so the target is
      // INFERRED from the admin's latest `impersonate.start` row — it can be wrong
      // with two browser tabs open or when a start write failed. `detail` records
      // that this half of the pair is a best guess.
      const row = await prisma.adminAuditLog.findFirst({
        where: { actorId: id, action: "impersonate.start" },
        orderBy: { createdAt: "desc" },
        select: { targetId: true, targetLabel: true },
      });

      await logAdminAction({
        actor: { id, email },
        action: "impersonate.stop",
        resource: "user",
        targetId: row?.targetId ?? null,
        targetLabel: row?.targetLabel ?? null,
        detail: { targetInferred: true },
      });
    }
  } catch (err) {
    reportError(err, { source: "admin", fields: { path: ctx.path } });
  }
}
