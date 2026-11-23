import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { assertLearner, requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { enforceRateLimit } from "@/lib/rate-limit";
import { videoWatchEventSchema } from "@/lib/validation";
import { recordWatchEvent } from "@/lib/video-watch-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/video-watch ───────────────────────────────────────
// Best-effort: ghi nhận một sự kiện xem video để giáo viên xuất báo cáo nghiên
// cứu. Client nuốt mọi lỗi và không bao giờ để việc này chặn phát video.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: lessonId } = await params;
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "video-watch", limit: 30, windowSec: 60 });
    // Học sinh học, giáo viên dạy (D-150). Admin đi qua assertLearner nhưng chỉ
    // để xem trước — không ai trong nhóm dạy được ghi nhận.
    assertLearner(user);
    if (user.role === "admin") return jsonError(403, "Admins are not tracked");

    const gate = await getLessonGate(lessonId, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked) return jsonError(403, "This module is locked");
    if (gate.isOwnerOrAdmin) return jsonError(403, "The teaching team is not tracked");
    if (gate.type !== "VIDEO") return jsonError(400, "Not a video lesson");

    // Enrollment must already exist (D-151 — never auto-enroll).
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: user.id, courseId: gate.courseId } },
      select: { id: true },
    });
    if (!enrollment) return jsonError(403, "Enroll in this course to track progress");

    const ev = videoWatchEventSchema.parse(await req.json());
    const result = await recordWatchEvent(user.id, lessonId, ev);
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/lessons/[id]/video-watch", req);
  }
}
