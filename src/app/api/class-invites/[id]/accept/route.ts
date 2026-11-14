import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { acceptClassInvite } from "@/lib/class-invite-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/class-invites/[id]/accept ──────────────────────────────────────
// Chấp nhận lời mời vào lớp ⇒ TIÊU GHẾ (§5.1). Ba bẫy S7 nằm trong
// `acceptClassInvite` — route chỉ gác đăng nhập rồi ủy thác.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);
    const result = await acceptClassInvite(id, user);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/class-invites/[id]/accept", req);
  }
}
