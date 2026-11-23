import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCronAuthorized } from "@/lib/cron/cron-auth";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { prisma } from "@/lib/prisma";
import { UNVERIFIED_TTL_HOURS } from "@/configs/auth-ttl";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/cron/unverified-accounts ────────────────────────────────────────
// H4 / D-464: anyone can register someone else's email; if the account is never
// verified it holds a squatter-chosen name and role. Remove unverified, empty
// accounts after 72 hours to reduce the window and honour data minimisation
// (Vietnam PDPL). Legacy unverified accounts that hold courses or learning data
// are kept on purpose — a squatter's fresh account has none of those relations.
// Relations cascade from User in the schema; sessions live in Redis and unverified
// users cannot sign in, so no extra cleanup is needed. Admins are never deleted.
// Scheduled by Oracle host crontab (deploy/crontab.oracle). Rejects anything but
// `Authorization: Bearer <CRON_SECRET>` and is denied when CRON_SECRET is unset.
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return jsonError(401, "Unauthorized");
  }

  return withCronRun("unverified-accounts", async () => {
    try {
      const cutoff = new Date(Date.now() - UNVERIFIED_TTL_HOURS * 60 * 60 * 1000);
      const { count } = await prisma.user.deleteMany({
        where: {
          emailVerified: false,
          createdAt: { lt: cutoff },
          role: { not: "admin" },
          courses: { none: {} },
          enrollments: { none: {} },
          orders: { none: {} },
          progress: { none: {} },
          submissions: { none: {} },
          quizAttempts: { none: {} },
        },
      });
      return jsonOk({ deleted: count });
    } catch (error) {
      return handleApiError(error, "GET /api/cron/unverified-accounts", req);
    }
  });
}
