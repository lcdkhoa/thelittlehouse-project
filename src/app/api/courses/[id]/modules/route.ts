import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { FEATURES } from "@/configs/features";
import { getCourseOwner } from "@/lib/course-access";
import { requireFeatureForTier } from "@/lib/entitlements";
import { hashModulePassword } from "@/lib/module-password";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { moduleCreateSchema } from "@/lib/validation";
import { serializeModule } from "@/utils/get-course";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/courses/[id]/modules ───────────────────────────────────────────
// Create a module under a course. Owner/admin only. `password` (plaintext) is
// hashed to `passwordHash`.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const course = await getCourseOwner(courseId);
    if (!course) return jsonError(404, "Course not found");

    const perm = await requirePermission(req, "create", "module", { courseId });
    const { password, ...rest } = moduleCreateSchema.parse(await req.json());

    // Setting a password or a scheduled-release window is a gated capability
    // (module_access_lock). Clearing/omitting the lock is always allowed.
    if (password || rest.availableFrom != null || rest.availableUntil != null) {
      // Resolved on the course OWNER's tier, not the acting author's (D-203);
      // admin opts into bypassing module_access_lock (D-487).
      await requireFeatureForTier(course.ownerTier, FEATURES.MODULE_ACCESS_LOCK, {
        isAdmin: perm.user?.role === "admin",
      });
    }

    const created = await prisma.module.create({
      data: {
        ...rest,
        courseId,
        ...(password ? { passwordHash: hashModulePassword(password) } : {}),
      },
    });
    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "MODULE",
          targetId: created.id,
          targetLabel: created.title,
          action: "CREATE",
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk(serializeModule(created), 201);
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/modules", req);
  }
}
