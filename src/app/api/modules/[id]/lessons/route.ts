import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { requireWithinForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { lessonCreateSchema } from "@/lib/validation";
import { serializeLockable } from "@/utils/get-course";
import { assertSectionInModule } from "@/lib/section-belongs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/lessons ───────────────────────────────────────────
// Create a lesson under a module. Owner/admin only. Reading bodies are written
// separately via PUT /api/lessons/[id]/content.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const ctx = await getModuleContext(moduleId);
    if (!ctx) return jsonError(404, "Module not found");

    const perm = await requirePermission(req, "create", "lesson", { courseId: ctx.courseId });
    const data = lessonCreateSchema.parse(await req.json());
    await assertSectionInModule(data.sectionId, moduleId);

    // Assignment lessons are capped per course by the OWNER's plan (Phase 11,
    // D-135) — never the acting author's: an ACCEPTED co-teacher passes
    // requirePermission, so gating on the actor would block a free co-teacher
    // from adding assignments the Ultra owner paid for, and let an Ultra
    // co-teacher exceed a Premium owner's cap (D-203). Count existing ASSIGNMENT
    // lessons in the course; over the limit → FEATURE_LOCKED (upgrade modal).
    if (data.type === "ASSIGNMENT") {
      const used = await prisma.lesson.count({
        where: { module: { courseId: ctx.courseId }, type: "ASSIGNMENT" },
      });
      await requireWithinForTier(ctx.ownerTier, FEATURES.MAX_ASSIGNMENTS_PER_COURSE, used, {
        isAdmin: perm.user?.role === "admin",
      });
    }

    // Bài học mới chưa có thân ⇒ CHẮC CHẮN 0 tham chiếu media, nên đóng dấu cầu
    // chì của bất biến #5 ngay (spec §7). Thiếu dòng này, mỗi lần một giáo viên
    // tạo bài học là cầu chì của họ mở lại và cả thư viện media rơi về nhãn
    // "Không xác định" cho tới khi họ lưu thân bài đó.
    const created = await prisma.lesson.create({
      data: { ...data, moduleId, bodyIndexedAt: new Date() },
    });

    // An ASSIGNMENT lesson with no Assignment row makes the player hide the whole
    // submit form without a word — the GET route returns `assignment: null` and
    // the client used to render nothing (D-255). Create the default config now so
    // that state is unreachable; the teacher edits it in the config panel after.
    if (created.type === "ASSIGNMENT") {
      await prisma.assignment.upsert({
        where: { lessonId: created.id },
        update: {},
        create: { lessonId: created.id },
      });
    }
    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "LESSON",
          targetId: created.id,
          targetLabel: created.title,
          action: "CREATE",
          lessonId: created.id,
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk(serializeLockable(created), 201);
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/lessons", req);
  }
}
