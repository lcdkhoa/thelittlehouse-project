import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCourseBackupAccess } from "@/lib/course-backup-access";
import { parseCourseBackupUpload } from "@/lib/course-backup-upload";
import { restoreCourseBackup } from "@/lib/course-backup-restore";
import { summarizeDiff } from "@/lib/course-backup-diff";
import { logAdminAction } from "@/lib/admin-audit";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/backup/restore ────────────────────────────────────
// Re-validates the same file the preview call used (never trusts a client-held
// "already validated" claim), then executes the ID-preserving diff-sync
// restore. Break-glass tool — rate-limited to 3/day per course.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user, course } = await requireCourseBackupAccess(req, courseId);

    await enforceRateLimit(courseId, {
      name: "course-backup-restore",
      limit: 3,
      windowSec: 86_400,
    });

    const backup = await parseCourseBackupUpload(req, courseId);
    const diff = await restoreCourseBackup(courseId, backup);
    const summary = summarizeDiff(diff);

    // Not best-effort-swallowed the same way as download: restore is the
    // destructive action, worth being able to trace even if logging hiccups.
    await logAdminAction({
      actor: user,
      action: "RESTORE",
      resource: "course_backup",
      targetId: courseId,
      targetLabel: course.title,
      detail: summary,
    });
    try {
      await recordCourseEdit({
        courseId,
        actor: { id: user.id, impersonatedBy: user.impersonatedBy },
        targetType: "COURSE",
        targetId: courseId,
        targetLabel: course.title,
        action: "RESTORE",
      });
    } catch {
      /* best-effort */
    }

    return jsonOk({ diff, summary });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/backup/restore", req);
  }
}
