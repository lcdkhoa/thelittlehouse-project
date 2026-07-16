import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getBunnyVideoStatus } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/[id]/status — proxies Bunny encoding status so the editor
// can poll until the upload finishes (status 4) or fails (status 5).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;
    const { status, length } = await getBunnyVideoStatus(id);
    return jsonOk({ status, finished: status === 4, failed: status === 5, durationSec: length });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/[id]/status");
  }
}
