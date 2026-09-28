import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess, getCourseOwner } from "@/lib/course-access";
import { contentDispositionAttachment } from "@/lib/attachment-mime";
import { buildClassroomWorkbook } from "@/lib/classroom-excel";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/gradebook/export ───────────────────────────────────
// Export gradebook as multi-sheet Excel (.xlsx) or legacy CSV.
// Gated on `gradebook_export` (Ultra) on the course OWNER's tier (D-219, D-406).
// Owner/co-teacher/admin only; admin bypasses feature check.
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access?.isOwnerOrAdmin) {
      return jsonError(403, "Only the course owner or teaching staff can export grades");
    }

    if (user.role !== "admin") {
      const owner = await getCourseOwner(courseId);
      await requireFeatureForTier(owner?.ownerTier, FEATURES.GRADEBOOK_EXPORT);
    }

    const classId = req.nextUrl.searchParams.get("class");
    const format = req.nextUrl.searchParams.get("format");

    // Multi-sheet Excel (.xlsx) export
    if (format === "xlsx") {
      if (!classId) {
        return jsonError(400, "Vui lòng chọn lớp học để xuất báo cáo Excel");
      }

      const cls = await resolveClassForCourse(classId, courseId);
      if (!cls) return jsonError(404, "Class not found");
      if (cls.kind === "OPEN") {
        return jsonError(400, "Chỉ lớp học được quản lý (MANAGED) mới có sổ điểm để xuất dữ liệu");
      }

      const wb = await buildClassroomWorkbook(courseId, classId);
      const buffer = await wb.xlsx.writeBuffer();
      const safeClassName = cls.title ? cls.title.trim() : "lop";
      const filename = `so-diem-${courseId}-${safeClassName}.xlsx`;

      return new Response(buffer, {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": contentDispositionAttachment(filename),
        },
      });
    }

    // Legacy / CSV export path
    let gb;
    if (classId) {
      // Anti-IDOR: never trust a client classId without scoping to this course.
      const cls = await resolveClassForCourse(classId, courseId);
      if (!cls) return jsonError(404, "Class not found");
      gb = await buildGradebook(courseId, { classId });
    } else {
      gb = await buildGradebook(courseId);
    }
    const csv = gradebookToCsv(gb);
    // Prepend a UTF-8 BOM so Excel opens Vietnamese names correctly.
    const bom = String.fromCharCode(0xfeff);
    return new Response(`${bom}${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="gradebook-${courseId}.csv"`,
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/gradebook/export");
  }
}
