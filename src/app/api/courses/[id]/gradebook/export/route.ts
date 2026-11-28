import type { NextRequest } from "next/server";
import { handleApiError, jsonError } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { resolveClassForCourse } from "@/lib/class-roster";
import { getCourseViewAccess, getCourseOwner } from "@/lib/course-access";
import { contentDispositionAttachment } from "@/lib/attachment-mime";
import { buildClassroomWorkbook, formatDateStamp, slugifyFilePart } from "@/lib/classroom-excel";
import { parseSheetSelection } from "@/lib/export-sheets";
import { buildGradebook, gradebookToCsv } from "@/lib/gradebook";
import { requireFeatureForTier } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { appBaseUrl } from "@/lib/payments/config";
import { getRequestBrand, getRequestBrandOrigin } from "@/brands/server";
import { getRequestT } from "@/i18n/server";
import { FEATURES } from "@/configs/features";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/gradebook/export?class=<id>[&format=xlsx] ──────────
// Export ONE managed class's gradebook as a multi-sheet Excel (.xlsx) or the
// legacy single-sheet CSV. Gated on `gradebook_export` (Ultra) on the course
// OWNER's tier (D-219, D-406); owner / accepted co-teacher / admin only; admin
// bypasses the feature gate. Errors carry i18n KEYS (form-error spec, D-407).
//
// §13.8 rule 3: an OPEN class has no gradebook. Both formats require `?class=`
// of a MANAGED class of THIS course — the CSV path used to accept no class (the
// whole course) or an OPEN class, which bypassed the rule (D-407).
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { id: courseId } = await params;
    const user = await requireAuth(req);
    const access = await getCourseViewAccess(courseId, user);
    if (!access?.isOwnerOrAdmin) return jsonError(403, "errors.forbidden");

    if (user.role !== "admin") {
      const owner = await getCourseOwner(courseId);
      await requireFeatureForTier(owner?.ownerTier, FEATURES.GRADEBOOK_EXPORT);
    }

    const classId = req.nextUrl.searchParams.get("class");
    if (!classId) return jsonError(400, "errors.gradebookExport.classRequired");
    // Anti-IDOR: never trust a client classId without scoping to this course.
    const cls = await resolveClassForCourse(classId, courseId);
    if (!cls) return jsonError(404, "errors.gradebookExport.classNotFound");
    if (cls.kind === "OPEN") return jsonError(400, "errors.gradebookExport.openClass");

    if (req.nextUrl.searchParams.get("format") === "xlsx") {
      // spec 2026-11-24 §7: `sheets` picks the worksheets; none known ⇒ 400.
      const sheets = parseSheetSelection(req.nextUrl.searchParams.get("sheets"));
      if (!sheets) return jsonError(400, "errors.gradebookExport.noSheets");

      const finalModuleParam = req.nextUrl.searchParams.get("finalModule");
      let finalTestModuleId: string | null = null;
      if (finalModuleParam) {
        const found = await prisma.module.findFirst({
          where: { id: finalModuleParam, courseId },
          select: { id: true },
        });
        if (!found) return jsonError(400, "errors.gradebookExport.finalModuleNotFound");
        finalTestModuleId = found.id;
      }

      const t = getRequestT(req);
      const { origin } = await getRequestBrandOrigin();
      const [course, brand] = await Promise.all([
        prisma.course.findUnique({ where: { id: courseId }, select: { slug: true } }),
        getRequestBrand(),
      ]);
      const wb = await buildClassroomWorkbook(courseId, cls.id, {
        t,
        creator: brand.siteName,
        sheets,
        origin: origin ?? appBaseUrl(),
        finalTestModuleId,
      });
      const buffer = await wb.xlsx.writeBuffer();
      // so-diem-[slug]-[className]-[YYYYMMDD].xlsx (spec §2.4.6).
      const filename = [
        t("teach.gradebook.excel.filePrefix"),
        slugifyFilePart(course?.slug, courseId),
        slugifyFilePart(cls.title, "lop"),
        formatDateStamp(new Date()),
      ].join("-");

      return new Response(buffer, {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": contentDispositionAttachment(`${filename}.xlsx`),
        },
      });
    }

    const csv = gradebookToCsv(await buildGradebook(courseId, { classId: cls.id }));
    // Prepend a UTF-8 BOM so Excel opens Vietnamese names correctly.
    const bom = String.fromCharCode(0xfeff);
    return new Response(`${bom}${csv}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="gradebook-${courseId}.csv"`,
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/gradebook/export", req);
  }
}
