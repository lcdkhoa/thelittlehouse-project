import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/favorite ──────────────────────────────────────────
// Bookmark a course. Guarded by VIEW access (same check as opening the course):
// a user can never favorite — or probe the existence of — a course they cannot
// see, so private/draft courses return 404 exactly like the course page does.
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    const access = await getCourseViewAccess(id, user);
    if (!access?.canView) return jsonError(404, "Course not found");

    await getTenantDb().courseFavorite.upsert({
      where: { userId_courseId: { userId: user.id, courseId: id } },
      create: { userId: user.id, courseId: id },
      update: {},
    });
    return jsonOk({ favorited: true });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/favorite");
  }
}

// ─── DELETE /api/courses/[id]/favorite ────────────────────────────────────────
// Remove one's own bookmark. No view check needed — deleting is scoped to the
// caller's own row and reveals nothing.
async function DELETE$route(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireAuth(req);

    await getTenantDb().courseFavorite.deleteMany({ where: { userId: user.id, courseId: id } });
    return jsonOk({ favorited: false });
  } catch (error) {
    return handleApiError(error, "DELETE /api/courses/[id]/favorite");
  }
}

export const POST = withTenant(POST$route);
export const DELETE = withTenant(DELETE$route);
