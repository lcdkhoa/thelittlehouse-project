import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);

    const [createdCoursesCount, classesCount] = await Promise.all([
      prisma.course.count({ where: { ownerId: user.id } }),
      prisma.class.count({ where: { course: { ownerId: user.id } } }),
    ]);

    return jsonOk({
      createdCoursesCount,
      classesCount,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/account/role-stats");
  }
}
