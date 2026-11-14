import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { getLogDir } from "@/lib/observability";
import { deriveStatus, needsAttention } from "@/lib/observability/issue-status";
import { groupErrors, readLogLinesWithMeta } from "@/lib/observability/log-reader";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_SOURCES = new Set(["api", "render", "cron", "email", "auth", "payment", "admin"]);

// ─── GET /api/admin/health/errors ─────────────────────────────────────────────
// List aggregated error groups with status, filterable by status/source/q. Admin-only.
export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);

    const logDir = getLogDir();
    const { lines, truncatedBefore } = readLogLinesWithMeta(logDir, "error.log");
    const now = new Date();
    const groups = groupErrors(lines, now, { truncatedBefore });

    const fps = groups.map((g) => g.fp);
    const issues =
      fps.length > 0
        ? await prisma.errorIssue.findMany({
            where: { fingerprint: { in: fps } },
          })
        : [];

    const issueMap = new Map<
      string,
      { status: "OPEN" | "RESOLVED" | "IGNORED"; resolvedAt: Date | null }
    >();
    for (const issue of issues) {
      issueMap.set(issue.fingerprint, issue);
    }

    const groupsWithStatus = groups.map((g) => {
      const issue = issueMap.get(g.fp) ?? null;
      const status = deriveStatus(issue, new Date(g.lastSeen));
      return { ...g, status };
    });

    const url = new URL(req.url);
    const query = url.searchParams.get("q")?.trim().toLowerCase() ?? "";
    const rawSource = url.searchParams.get("source")?.trim();
    const filterSource = rawSource && VALID_SOURCES.has(rawSource) ? rawSource : undefined;

    // Filter by source and q before calculating counts
    const baseGroups = groupsWithStatus.filter((g) => {
      if (filterSource && g.source !== filterSource) return false;
      if (query.length > 0) {
        const matchMsg = g.msg.toLowerCase().includes(query);
        const matchRoute = typeof g.route === "string" && g.route.toLowerCase().includes(query);
        if (!matchMsg && !matchRoute) return false;
      }
      return true;
    });

    let attention = 0;
    let resolved = 0;
    let ignored = 0;
    let all = 0;
    for (const g of baseGroups) {
      all += 1;
      if (needsAttention(g.status)) attention += 1;
      if (g.status === "resolved") resolved += 1;
      if (g.status === "ignored") ignored += 1;
    }
    const counts = { attention, resolved, ignored, all };

    const rawStatus = url.searchParams.get("status")?.trim().toLowerCase();
    const statusFilter =
      rawStatus === "resolved" || rawStatus === "ignored" || rawStatus === "all"
        ? rawStatus
        : "attention";

    const filteredGroups = baseGroups.filter((g) => {
      if (statusFilter === "all") return true;
      if (statusFilter === "resolved") return g.status === "resolved";
      if (statusFilter === "ignored") return g.status === "ignored";
      return needsAttention(g.status);
    });

    // Strip latest.stack in list response to reduce payload size
    const items = filteredGroups.map((g) => {
      const { stack: _stack, ...restLatest } = g.latest;
      return {
        ...g,
        latest: restLatest,
      };
    });

    return jsonOk({ items, counts });
  } catch (error) {
    return handleApiError(error, "GET /api/admin/health/errors", req);
  }
}
