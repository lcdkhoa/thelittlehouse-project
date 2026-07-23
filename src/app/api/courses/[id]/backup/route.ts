import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError } from "@/lib/api-helpers";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { buildCourseBackup } from "@/lib/course-backup-export";
import { logAdminAction } from "@/lib/admin-audit";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/backup ─────────────────────────────────────────────
// Download a full course backup (structure + content, no learner data) as a
// JSON attachment. Owner-only + Ultra gate; a disaster-recovery tool, not a
// routine save — rate-limited to 5/day per course.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user, course } = await requireCourseBackupAccess(req, courseId);

    await enforceRateLimit(courseId, {
      name: "course-backup-download",
      limit: 5,
      windowSec: 86_400,
    });

    const backup = await buildCourseBackup(courseId);

    await logAdminAction({
      actor: user,
      action: "DOWNLOAD",
      resource: "course_backup",
      targetId: courseId,
      targetLabel: course.title,
    });

    const date = new Date().toISOString().slice(0, 10);
    return new Response(JSON.stringify(backup), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="course-${courseId}-backup-${date}.json"`,
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/backup");
  }
}

export const GET = withTenant(GET$route);
