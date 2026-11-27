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
    const now = new Date();
    let expiredCount = 0;
    let expiredEmailCount = 0;
    let reminderCount = 0;
    let reminderEmailCount = 0;
    let failed = false;

    try {
      ({ expiredCount, expiredEmailCount } = await expireDueSubscriptions(now));
    } catch (err) {
      failed = true;
      console.error("[cron:subscription] Error expiring subscriptions:", err);
      reportError(err, { source: "cron", status: 500, route: "GET /api/cron/subscriptions" });
    }

    try {
      ({ reminderCount, reminderEmailCount } = await sendExpiryReminders(now));
    } catch (err) {
      failed = true;
      console.error("[cron:subscription] Error sending expiry reminders:", err);
      reportError(err, { source: "cron", status: 500, route: "GET /api/cron/subscriptions" });
    }

    if (failed) {
      return NextResponse.json(
        {
          success: false,
          error: "Internal server error",
          expiredCount,
          expiredEmailCount,
          reminderCount,
          reminderEmailCount,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      expiredCount,
      expiredEmailCount,
      reminderCount,
      reminderEmailCount,
    });
  });
}
