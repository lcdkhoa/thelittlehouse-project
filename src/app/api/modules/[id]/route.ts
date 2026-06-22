import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { getAuthContext, requirePermission } from "@/lib/auth";
import { getModuleContext } from "@/lib/course-access";
import { hashModulePassword } from "@/lib/module-password";
import { prisma } from "@/lib/prisma";
import { moduleUpdateSchema } from "@/lib/validation";
import { serializeModule } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/modules/[id] ────────────────────────────────────────────────────
// Module + ordered lessons (passwordHash → hasPassword). Drafts: owner/admin only.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const mod = await prisma.module.findUnique({
      where: { id },
      include: {
        lessons: { orderBy: { sortOrder: "asc" } },
        course: { select: { published: true, ownerId: true } },
      },
    });
    if (!mod) return jsonError(404, "Module not found");

    if (!mod.course.published) {
      const ctx = await getAuthContext(req);
      const allowed = ctx.user && (ctx.user.role === "admin" || ctx.user.id === mod.course.ownerId);
      if (!allowed) return jsonError(404, "Module not found");
    }

    const { course: _course, ...rest } = mod;
    return jsonOk(serializeModule(rest));
  } catch (error) {
    return handleApiError(error, "GET /api/modules/[id]");
  }
}

// ─── PATCH /api/modules/[id] ──────────────────────────────────────────────────
// `password`: undefined leaves the gate unchanged, null clears it, a string sets it.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "update", "module", { ownerId: ctx.ownerId });
    const { password, ...rest } = moduleUpdateSchema.parse(await req.json());

    const passwordData: Prisma.ModuleUpdateInput =
      password === undefined
        ? {}
        : { passwordHash: password === null ? null : hashModulePassword(password) };

    const updated = await prisma.module.update({
      where: { id },
      data: { ...rest, ...passwordData },
    });
    return jsonOk(serializeModule(updated));
  } catch (error) {
    return handleApiError(error, "PATCH /api/modules/[id]");
  }
}

// ─── DELETE /api/modules/[id] ─────────────────────────────────────────────────
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getModuleContext(id);
    if (!ctx) return jsonError(404, "Module not found");

    await requirePermission(req, "delete", "module", { ownerId: ctx.ownerId });

    const lessons = await prisma.lesson.findMany({ where: { moduleId: id }, select: { id: true } });
    await prisma.module.delete({ where: { id } });

    let filesDeleted = true;
    for (const lesson of lessons) {
      try {
        await deleteLessonContent(ctx.courseId, lesson.id);
      } catch (err) {
        filesDeleted = false;
        console.error("[DELETE /api/modules/[id]] R2 delete failed:", lesson.id, err);
      }
    }
    return jsonOk({ id, filesDeleted });
  } catch (error) {
    return handleApiError(error, "DELETE /api/modules/[id]");
  }
}
