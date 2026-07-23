import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { parseCourseBackupUpload } from "@/lib/course-backup-upload";
import { previewCourseBackupRestore } from "@/lib/course-backup-restore";
import { summarizeDiff } from "@/lib/course-backup-diff";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/backup/restore/preview ────────────────────────────
// Validate an uploaded backup file and return a diff summary. Writes nothing —
// the teacher reviews this before calling the commit route with the same file.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCourseBackupAccess(req, courseId);

    // Generous limit — this doesn't mutate, but still bounded so it can't be
    // used as a free diffing oracle against the live course structure.
    await enforceRateLimit(courseId, {
      name: "course-backup-restore-preview",
      limit: 20,
      windowSec: 86_400,
    });

    const backup = await parseCourseBackupUpload(req, courseId);
    const diff = await previewCourseBackupRestore(courseId, backup);

    return jsonOk({ diff, summary: summarizeDiff(diff) });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/backup/restore/preview");
  }
}

export const POST = withTenant(POST$route);
