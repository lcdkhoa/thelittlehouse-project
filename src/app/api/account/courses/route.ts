import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/account/courses ─────────────────────────────────────────────────
// All courses the current user is enrolled in, plus certificate status (sourced
// from the Certificate table) so the Certificates tab renders without an extra
// fetch. A revoked certificate reports as not-earned (no download).
async function GET$route(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);

    const [enrollments, certs] = await Promise.all([
      getTenantDb().enrollment.findMany({
        // DRAFT is owner/admin-only (canViewCourse) — a course drafted after
        // enrollment must not keep surfacing its certificate/history here.
        where: {
          userId: authUser.id,
          course:
            authUser.role === "admin"
              ? {}
              : { OR: [{ visibility: { not: "DRAFT" } }, { ownerId: authUser.id }] },
        },
        select: {
          enrolledAt: true,
          course: {
            select: { id: true, title: true, slug: true, coverImage: true, excerpt: true },
          },
        },
        orderBy: { enrolledAt: "desc" },
      }),
      getTenantDb().certificate.findMany({
        where: { userId: authUser.id },
        select: { courseId: true, code: true, issuedAt: true, revoked: true },
      }),
    ]);

    const certByCourse = new Map(certs.map((c) => [c.courseId, c]));
    const courses = enrollments.map((e) => {
      const cert = certByCourse.get(e.course.id);
      const earned = cert && !cert.revoked;
      return {
        ...e.course,
        enrolledAt: e.enrolledAt,
        code: earned ? cert!.code : null,
        issuedAt: earned ? cert!.issuedAt : null,
        revoked: cert?.revoked ?? false,
      };
    });
    return jsonOk(courses);
  } catch (error) {
    return handleApiError(error, "GET /api/account/courses");
  }
}

export const GET = withTenant(GET$route);
