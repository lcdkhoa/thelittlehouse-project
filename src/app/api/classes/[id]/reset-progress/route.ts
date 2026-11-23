import type { NextRequest } from "next/server";
import { logAdminAction } from "@/lib/admin-audit";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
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
// lịch". Xoá LessonProgress + QuizAttempt + mở khoá mật khẩu ba tầng (Module/Section/
// LessonUnlock — D-410) + VideoWatch + CheckpointFirstAnswer (D-468) + bỏ dấu tốt
// nghiệp; GIỮ Submission (hồ sơ) + LessonNote + Certificate. Audited: nó phá dữ liệu học tập.
//
// Khác `POST /api/admin/courses/[id]/reset-progress` (admin-only, chỉ xoá
// LessonProgress, có scope theo lessonId) — đó là công cụ hẹp hơn, giữ nguyên.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "delete", "class", { courseId });
    const { userId } = classResetProgressSchema.parse(await req.json().catch(() => ({})));

    // Chặn sớm: reset một userId không thuộc khóa này là thao tác vô nghĩa (no-op
    // im lặng). Chấp nhận cả người đã rời lớp — họ vẫn có ClassMembership.
    const [enrolled, member] = await Promise.all([
      prisma.enrollment.findFirst({ where: { courseId, userId }, select: { id: true } }),
      prisma.classMembership.findFirst({ where: { courseId, userId }, select: { id: true } }),
    ]);
    if (!enrolled && !member) return jsonError(404, "Learner not found in this course");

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
    return handleApiError(error, "POST /api/classes/[id]/reset-progress", req);
  }
}
