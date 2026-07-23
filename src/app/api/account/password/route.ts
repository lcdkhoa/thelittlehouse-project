import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { auth } from "@/lib/auth-server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { changePasswordSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/account/password ───────────────────────────────────────────────
// Self-service password change. Requires: currentPassword, newPassword (≥8 chars).
// Delegates verification + update to Better Auth's changePassword API.
async function POST$route(req: NextRequest) {
  try {
    await requireAuth(req);

    const body = await req.json();
    const { currentPassword, newPassword } = changePasswordSchema.parse(body);

    // Better Auth's changePassword reads the session from the request headers.
    await auth.api.changePassword({
      headers: req.headers,
      body: { currentPassword, newPassword, revokeOtherSessions: false },
    });

    return jsonOk({ message: "Password updated successfully" });
  } catch (error) {
    return handleApiError(error, "POST /api/account/password");
  }
}

export const POST = withTenant(POST$route);
