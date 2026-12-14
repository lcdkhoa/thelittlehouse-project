import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { logAdminAction } from "@/lib/admin-audit";
import { requireAdmin } from "@/lib/auth";
import { getLogDir } from "@/lib/observability";
import { deriveStatus } from "@/lib/observability/issue-status";
import { groupErrors, readLogLinesWithMeta } from "@/lib/observability/log-reader";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ fp: string }> };

const FP_REGEX = /^[0-9a-f]{16}$/;
const errorIssuePatchSchema = z.object({
  status: z.enum(["RESOLVED", "IGNORED", "OPEN"]),
});

// ─── GET /api/admin/health/errors/[fp] ─────────────────────────────────────────
// Detailed error group info for a given fingerprint. Admin-only.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    await requireAdmin(req);
    const { fp } = await params;

    if (!FP_REGEX.test(fp)) {
      return jsonError(400, "Invalid fingerprint format");
    }

    const logDir = getLogDir();
    const { lines, truncatedBefore } = readLogLinesWithMeta(logDir, "error.log");
    const groups = groupErrors(lines, new Date(), { truncatedBefore });
    const group = groups.find((g) => g.fp === fp);

    if (!group) {
      return jsonError(404, "Error group not found");
    }

    const issue = await prisma.errorIssue.findUnique({
      where: { fingerprint: fp },
    });
    const status = deriveStatus(issue, new Date(group.lastSeen));

    return jsonOk({
      ...group,
      status,
      issue: issue
        ? {
            status: issue.status,
            resolvedAt: issue.resolvedAt,
            resolvedVersion: issue.resolvedVersion,
          }
        : null,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/admin/health/errors/[fp]", req);
  }
}

// ─── PATCH /api/admin/health/errors/[fp] ───────────────────────────────────────
// Update error issue tracking status (RESOLVED/IGNORED/OPEN). Admin-only.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const admin = await requireAdmin(req);
    const { fp } = await params;

    if (!FP_REGEX.test(fp)) {
      return jsonError(400, "Invalid fingerprint format");
    }

    const body = errorIssuePatchSchema.parse(await req.json());
    const now = new Date();
    const isResolved = body.status === "RESOLVED";
    const resolvedAt = isResolved ? now : null;
    const resolvedVersion = isResolved ? (process.env.NEXT_PUBLIC_APP_VERSION ?? "dev") : null;

    const issue = await prisma.errorIssue.upsert({
      where: { fingerprint: fp },
      create: {
        fingerprint: fp,
        status: body.status,
        resolvedAt,
        resolvedVersion,
        updatedById: admin.id,
      },
      update: {
        status: body.status,
        resolvedAt,
        resolvedVersion,
        updatedById: admin.id,
      },
    });

    const action =
      body.status === "RESOLVED"
        ? "error_issue.resolved"
        : body.status === "IGNORED"
          ? "error_issue.ignored"
          : "error_issue.open";

    await logAdminAction({
      actor: admin,
      action,
      resource: "error_issue",
      targetId: fp,
    });

    return jsonOk({
      fingerprint: fp,
      status: issue.status,
    });
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/health/errors/[fp]", req);
  }
}
