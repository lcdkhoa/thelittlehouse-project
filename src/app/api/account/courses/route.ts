import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── GET /api/account/courses ─────────────────────────────────────────────────
// Get all courses the current logged-in user is enrolled in.
export async function GET(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);

    const enrollments = await prisma.enrollment.findMany({
      where: { userId: authUser.id },
      include: {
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

    const courses = enrollments.map((e) => e.course);
    return jsonOk(courses);
  } catch (error) {
    return handleApiError(error, "GET /api/account/courses");
  }
}
