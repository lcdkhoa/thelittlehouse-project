import type { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);

    const teacherScope: Prisma.CourseWhereInput =
      user.role === "admin"
        ? {}
        : {
            OR: [
              { ownerId: user.id },
              { teachers: { some: { userId: user.id, status: "ACCEPTED" } } },
            ],
          };

    const [createdCoursesCount, classesCount] = await Promise.all([
      prisma.course.count({ where: teacherScope }),
      prisma.class.count({ where: { course: teacherScope } }),
    ]);

    return jsonOk({
      createdCoursesCount,
      classesCount,
    });
  } catch (error) {
    return handleApiError(error, "GET /api/account/role-stats", req);
  }
}
