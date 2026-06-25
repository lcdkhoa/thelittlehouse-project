import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/account/courses ─────────────────────────────────────────────────
// Get all courses the current logged-in user is enrolled in, including cert
// status so the Certificates tab can render without an extra fetch.
export async function GET(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);

    const enrollments = await prisma.enrollment.findMany({
      where: { userId: authUser.id },
      select: {
        certUrl: true,
        certIssuedAt: true,
        enrolledAt: true,
        course: {
          select: {
            id: true,
            title: true,
            slug: true,
            coverImage: true,
            category: true,
            excerpt: true,
          },
        },
      },
      orderBy: { enrolledAt: "desc" },
    });

    const courses = enrollments.map((e) => ({
      ...e.course,
      certUrl: e.certUrl,
      certIssuedAt: e.certIssuedAt,
      enrolledAt: e.enrolledAt,
    }));
    return jsonOk(courses);
  } catch (error) {
    return handleApiError(error, "GET /api/account/courses");
  }
}

