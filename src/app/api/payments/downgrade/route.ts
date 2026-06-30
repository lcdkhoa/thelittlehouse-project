import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { downgradeByCredit } from "@/lib/subscription";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const downgradeSchema = z.object({
  planKey: z.string(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const body = await req.json();
    const { planKey } = downgradeSchema.parse(body);

    try {
      const result = await downgradeByCredit(user.id, planKey);
      return jsonOk(result);
    } catch (err: unknown) {
      if (err instanceof Error) {
        if (err.message === "DOWNGRADE_NO_ACTIVE_PLAN") {
          return jsonError(400, "You do not have an active subscription to downgrade");
        }
        if (err.message === "DOWNGRADE_NOT_LOWER") {
          return jsonError(400, "Target plan must be of a lower tier than your current plan");
        }
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err, "payments:downgrade");
  }
}
