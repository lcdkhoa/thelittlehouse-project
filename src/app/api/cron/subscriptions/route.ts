import { NextRequest, NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/cron/cron-auth";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { reportError } from "@/lib/observability";
import { expireDueSubscriptions } from "@/lib/subscription";
import { sendExpiryReminders } from "@/lib/subscription-reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // 1. Guard with CRON_SECRET header (trả 401 trước khi vào withCronRun)
  if (!isCronAuthorized(req)) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  return withCronRun("subscriptions", async () => {
    try {
      const now = new Date();
      const { expiredCount, expiredEmailCount } = await expireDueSubscriptions(now);
      const { reminderCount, reminderEmailCount } = await sendExpiryReminders(now);

      return NextResponse.json({
        success: true,
        expiredCount,
        expiredEmailCount,
        reminderCount,
        reminderEmailCount,
      });
    } catch (err) {
      console.error("[cron:subscription] Error executing subscription cron:", err);
      reportError(err, { source: "cron", status: 500, route: "GET /api/cron/subscriptions" });
      return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
    }
  });
}
