import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { completeMediaAsset } from "@/lib/media-assets";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { getBunnyVideoStatus } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/[id]/status — proxies Bunny encoding status so the editor
// can poll until the upload finishes (status 4) or fails (status 5), and so the
// lesson editor can read the encoded length when re-editing (D-197).
//
// Scope: a video already attached to a lesson is readable only by that course's
// team; admin bypasses (D-196). A video no lesson references is an upload still
// in flight — the dialog polls it before the lesson row is PATCHed — so any
// teacher may read it (D-199).
async function GET$route(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");
    const { id } = await params;

    if (user.role !== "admin") {
      const rows = await getTenantDb().lesson.findMany({
        where: { bunnyVideoId: id },
        select: { module: { select: { courseId: true } } },
      });
      if (rows.length > 0) {
        const courseIds = [...new Set(rows.map((r) => r.module.courseId))];
        const allowed = await Promise.all(courseIds.map((cid) => isCourseTeacher(user.id, cid)));
        if (!allowed.some(Boolean)) return jsonError(403, "You do not have permission");
      }
    }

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

export const GET = withTenant(GET$route);
