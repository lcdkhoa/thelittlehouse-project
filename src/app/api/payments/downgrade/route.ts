import { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { requireAuth } from "@/lib/auth";
import { downgradeByCredit } from "@/lib/subscription";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { downgradeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function POST$route(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { planKey } = downgradeSchema.parse(await req.json());
    // downgradeByCredit throws DomainError("DOWNGRADE_*") which handleApiError
    // maps to jsonError(400, code); the client localizes the code.
    const result = await downgradeByCredit(user.id, planKey);
    return jsonOk(result);
  } catch (err) {
    return handleApiError(err, "payments:downgrade");
  }
}

export const POST = withTenant(POST$route);
