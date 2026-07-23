import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { z } from "zod";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { dismiss, markRead } from "@/lib/notifications";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const actionSchema = z.object({ action: z.enum(["read", "dismiss"]) });

// ─── PATCH /api/notifications/[id] ────────────────────────────────────────────
// Mark a notification read or dismissed for the current user. Writes only the
// caller's own receipt — a user can never touch another user's state.
async function PATCH$route(req: NextRequest, { params }: Params) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 });
    const { id } = await params;
    const { action } = actionSchema.parse(await req.json());
    if (action === "dismiss") {
      await dismiss(user.id, id);
    } else {
      await markRead(user.id, id);
    }
    return jsonOk({ id, action });
  } catch (error) {
    return handleApiError(error, "PATCH /api/notifications/[id]");
  }
}

export const PATCH = withTenant(PATCH$route);
