import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { recordLessonActivity } from "@/lib/lesson-activity";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { lessonActivitySchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/activity ──────────────────────────────────────────
// Best-effort: ghi nhận nhịp thời gian trong bài để giáo viên xuất báo cáo
// nghiên cứu (spec 2026-11-24 §6.2). Client nuốt mọi lỗi và không bao giờ để
// việc này chặn việc học.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);
    // Hai giới hạn: theo user+bài (12/phút) để mở nhiều bài trong một phút vẫn ghi
    // được, và mức thô theo user (60/phút) để chặn spam. Máy chủ tự giới hạn giây.
    await enforceRateLimit(`${user.id}:${lessonId}`, {
      name: "lesson-activity",
      limit: 12,
      windowSec: 60,
    });
    await enforceRateLimit(user.id, { name: "lesson-activity-user", limit: 60, windowSec: 60 });
    // Học sinh học, giáo viên dạy (D-150). Admin đi qua assertLearner nhưng chỉ
    // để xem trước — không ai trong nhóm dạy được ghi nhận.
    assertLearner(user);
    if (user.role === "admin") return jsonError(403, "Admins are not tracked");

    const gate = await getLessonGate(lessonId, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");
    if (gate.isOwnerOrAdmin) return jsonError(403, "The teaching team is not tracked");
    // Mọi loại bài đều ghi nhận nhịp hoạt động — không chặn theo `gate.type`.

    // Enrollment must already exist (D-151 — never auto-enroll).
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonError(403, "Enroll in this course to track progress");

    const body = lessonActivitySchema.parse(await req.json());
    const result = await recordLessonActivity(user.id, lessonId, body.kind);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/activity", req);
  }
}
