import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess } from "@/lib/course-access";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { withFeature } from "@/lib/with-feature";
import { FEATURES } from "@/configs/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/gradebook/export ───────────────────────────────────
// CSV export of the whole gradebook. Gated on `gradebook_export` (Ultra) via the
// withFeature HOF; owner/admin only. Returns an attachment.
export const GET = withFeature(
  FEATURES.GRADEBOOK_EXPORT,
  async (req: NextRequest, { params }: Ctx) => {
    try {
      const { id: courseId } = await params;
      const user = await requireAuth(req);
      const access = await getCourseViewAccess(courseId, user);
      if (!access?.isOwnerOrAdmin) return jsonError(403, "Only the course owner can export grades");

      const classId = req.nextUrl.searchParams.get("class");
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
  },
);
