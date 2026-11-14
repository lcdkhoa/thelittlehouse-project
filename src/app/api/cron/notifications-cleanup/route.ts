import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { cleanupExpiredNotifications } from "@/lib/notifications";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/cron/notifications-cleanup ──────────────────────────────────────
// Scheduled by Oracle host crontab (deploy/crontab.oracle). Deletes expired notifications to
// keep the table bounded. The caller attaches `Authorization: Bearer <CRON_SECRET>`
// automatically when CRON_SECRET is set; we reject anything else. The endpoint
// is denied entirely when CRON_SECRET is unset (never leave a destructive cron
// endpoint open).
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return jsonError(401, "Unauthorized");
  }

  return withCronRun("notifications-cleanup", async () => {
    try {
      const deleted = await cleanupExpiredNotifications();
      return jsonOk({ deleted });
    } catch (error) {
      return handleApiError(error, "GET /api/cron/notifications-cleanup", req);
    }
  });
}
