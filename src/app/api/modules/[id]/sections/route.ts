import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { sectionCreateSchema } from "@/lib/validation";
import { serializeLockable } from "@/utils/get-course";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/modules/[id]/sections ──────────────────────────────────────────
// Create a sub-module (lesson group) under a module. Owner/admin only.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: moduleId } = await params;
    const ctx = await getModuleContext(moduleId);
    if (!ctx) return jsonError(404, "Module not found");

    const perm = await requirePermission(req, "create", "section", { courseId: ctx.courseId });
    const { password, availableFrom, availableUntil, ...rest } = sectionCreateSchema.parse(
      await req.json(),
    );
    const lockData = await resolveLockWrite(
      { password, availableFrom, availableUntil },
      {
        ownerTier: ctx.ownerTier,
        isAdmin: perm.user?.role === "admin",
        loadCurrent: async () => null,
      },
    );

    const created = await prisma.section.create({ data: { ...rest, ...lockData, moduleId } });
    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "SECTION",
          targetId: created.id,
          targetLabel: created.title,
          action: "CREATE",
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk(serializeLockable(created), 201);
  } catch (error) {
    return handleApiError(error, "POST /api/modules/[id]/sections", req);
  }
}
