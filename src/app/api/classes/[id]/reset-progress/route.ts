import type { NextRequest } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resetLearnerProgress } from "@/lib/class-lifecycle";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { prisma } from "@/lib/prisma";
import { classResetProgressSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/reset-progress ────────────────────────────────────
// "Đặt lại tiến độ" cho một học viên (Đ11) — công tắc TÁCH RIÊNG khỏi "đặt lại mốc
// lịch". Xoá LessonProgress + QuizAttempt + ModuleUnlock + bỏ dấu tốt nghiệp;
// GIỮ Submission (hồ sơ) + LessonNote + Certificate. Audited: nó phá dữ liệu học tập.
//
// Khác `POST /api/admin/courses/[id]/reset-progress` (admin-only, chỉ xoá
// LessonProgress, có scope theo lessonId) — đó là công cụ hẹp hơn, giữ nguyên.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "delete", "class", { courseId });
    const { userId } = classResetProgressSchema.parse(await req.json().catch(() => ({})));

    const result = await resetLearnerProgress({ courseId, userId });

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    await logAdminAction({
      actor: { id: ctx.user?.id as string, email: ctx.user?.email as string },
      action: "class.progress.reset",
      resource: "class",
      targetId: userId,
      targetLabel: target?.email ?? null,
      detail: { courseId, classId, ...result },
    });

    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/reset-progress");
  }
}
