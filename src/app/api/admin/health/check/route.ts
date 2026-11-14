import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { checkLogDir, getAlertRecipients, pingDb } from "@/lib/health";
import { getLogDir } from "@/lib/observability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/admin/health/check ─────────────────────────────────────────────
// Live on-demand health check (DB ping + log dir status). Admin-only.
// Does NOT send email alerts and does NOT write CronRun.
export async function POST(req: NextRequest) {
  try {
    await requireAdmin(req);

    const db = await pingDb();
    const logDir = checkLogDir(getLogDir());
    const version = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
    const uptimeSec = Math.floor(process.uptime());
    const alertEmailsConfigured = getAlertRecipients().length > 0;

    return jsonOk({ db, logDir, version, uptimeSec, alertEmailsConfigured });
  } catch (error) {
    return handleApiError(error, "POST /api/admin/health/check", req);
  }
}
