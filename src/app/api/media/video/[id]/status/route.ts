import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { completeMediaAsset } from "@/lib/media-assets";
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
    // Once Bunny finishes/fails, reflect it on the registered asset (D-198) so the
    // multimedia manager shows the real length and READY state on re-edit.
    if (status === 4) await completeMediaAsset(id, { durationSec: length > 0 ? length : null });
    else if (status === 5) await completeMediaAsset(id, { status: "FAILED" });
    return jsonOk({ status, finished: status === 4, failed: status === 5, durationSec: length });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/[id]/status");
  }
}
