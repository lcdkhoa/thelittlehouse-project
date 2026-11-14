import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getUsageSummary } from "@/lib/usage-metering";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/teach/usage ─────────────────────────────────────────────────────
// The signed-in teacher's own consumption vs their plan's allowances (D-272).
// Strictly self-scoped: there is no `userId` parameter, so this can never be
// used to read another teacher's commercial position. Students get 403 — they
// own no courses, so every line would be zero.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "Teachers only");
    return jsonOk(await getUsageSummary(user.id));
  } catch (err) {
    return handleApiError(err, "teach:usage", req);
  }
}
