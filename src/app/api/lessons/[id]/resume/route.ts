import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/resume ────────────────────────────────────────────
// Move the learner's resume pointer to this lesson when they open it. Lightweight
// "last session" tracking: it only updates Enrollment.lastLessonId (auto-enrolling
// like the progress route), without creating/changing LessonProgress. Locked or
// unviewable lessons are rejected; owners/admins browse untracked.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);

    const gate = await getLessonGate(lessonId, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");
    // Don't enroll/track owners or admins viewing their own course as learners,
    // and never auto-enroll a teacher-role viewer at all (D-150) — this passive
    // tracker skips silently instead of erroring.
    if (gate.isOwnerOrAdmin || user.role === "teacher") return jsonOk({ tracked: false });

    // Only move the pointer on an EXISTING enrollment (D-151) — auto-creating
    // one here used to bypass the capacity cap. Unenrolled viewers just browse.
    const { count } = await getTenantDb().enrollment.updateMany({
      where: { userId: user.id, courseId: gate.courseId },
      data: { lastLessonId: lessonId },
    });
    return jsonOk({ tracked: count > 0 });
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/resume");
  }
}

export const POST = withTenant(POST$route);
