import { NextRequest, NextResponse } from "next/server";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";
import { expireDueSubscriptions } from "@/lib/subscription";
import { en } from "@/i18n/messages/en";
import { vi } from "@/i18n/messages/vi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // 1. Guard with CRON_SECRET header (trả 401 trước khi vào withCronRun)
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  return withCronRun("subscriptions", async () => {
    try {
      // 2. Expire due subscriptions
      const expiredCount = await expireDueSubscriptions();

      // 3. Find users whose tier expires in <= 7 days and reminder has not been sent for this expiry date
      const now = new Date();
      const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      const upcomingExpiries = await prisma.user.findMany({
        where: {
          tier: { not: "free" },
          tierExpiresAt: {
            gt: now,
            lte: sevenDaysLater,
          },
        },
        select: {
          id: true,
          tier: true,
          tierExpiresAt: true,
          expiryReminderFor: true,
        },
      });

      const toNotify = upcomingExpiries.filter((u) => {
        if (!u.tierExpiresAt) return false;
        if (!u.expiryReminderFor) return true;
        return u.expiryReminderFor.getTime() !== u.tierExpiresAt.getTime();
      });

      let reminderCount = 0;
      for (const u of toNotify) {
        try {
          const expiryDateStr = u.tierExpiresAt!.toLocaleDateString("vi-VN", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            // Pin to Vietnam time — the cron runs on a UTC host (Vercel), so an
            // unqualified format would show users a date up to a day off.
            timeZone: "Asia/Ho_Chi_Minh",
          });
          const tierName = (u.tier ?? "free").toUpperCase();

          const titleVi = vi.notifications.expiry.title.replace("{tier}", tierName);
          const titleEn = en.notifications.expiry.title.replace("{tier}", tierName);
          const bodyVi = vi.notifications.expiry.body
            .replace("{tier}", tierName)
            .replace("{date}", expiryDateStr);
          const bodyEn = en.notifications.expiry.body
            .replace("{tier}", tierName)
            .replace("{date}", expiryDateStr);

          const title = `${titleVi} / ${titleEn}`;
          const body = `${bodyVi} / ${bodyEn}`;

          await prisma.$transaction(async (tx) => {
            // Create transactional notification
            await tx.notification.create({
              data: {
                type: "TRANSACTIONAL",
                audience: "USER",
                userId: u.id,
                title,
                body,
                ctaUrl: "/pricing",
              },
            });

            // Mark reminder as sent for this expiry date
            await tx.user.update({
              where: { id: u.id },
              data: {
                expiryReminderFor: u.tierExpiresAt,
              },
            });
          });

          reminderCount++;
        } catch (err) {
          console.error(`[cron:subscription] Failed to send reminder to user ${u.id}:`, err);
        }
      }

      return NextResponse.json({
        success: true,
        expiredCount,
        reminderCount,
      });
    } catch (err) {
      console.error("[cron:subscription] Error executing subscription cron:", err);
      reportError(err, { source: "cron", status: 500, route: "GET /api/cron/subscriptions" });
      return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
    }
  });
}
