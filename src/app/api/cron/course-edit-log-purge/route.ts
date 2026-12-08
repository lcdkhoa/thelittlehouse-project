import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { purgeCourseEditLog } from "@/lib/course-edit-log";
import { isCronAuthorized } from "@/lib/cron/cron-auth";
import { withCronRun } from "@/lib/cron/with-cron-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/cron/course-edit-log-purge — dọn nhật ký chỉnh sửa khoá > 12 tháng (D-476).
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) {
    return jsonError(401, "Unauthorized");
  }

  return withCronRun("course-edit-log-purge", async () => {
    try {
      const deleted = await purgeCourseEditLog(new Date());
      return jsonOk({ deleted });
    } catch (error) {
      return handleApiError(error, "GET /api/cron/course-edit-log-purge", req);
    }
  });
}
