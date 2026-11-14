import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { withCronRun } from "@/lib/cron/with-cron-run";
import { runHealthCheck } from "@/lib/health/run-health-check";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) return jsonError(401, "Unauthorized");

  return withCronRun("health-check", async () => {
    try {
      const summary = await runHealthCheck(new Date());
      return jsonOk(summary);
    } catch (error) {
      return handleApiError(error, "GET /api/cron/health-check", req);
    }
  });
}
