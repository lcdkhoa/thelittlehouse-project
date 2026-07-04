import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getSectionContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { sectionUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/sections/[id] ─────────────────────────────────────────────────
// Rename / reorder a sub-module. Owner/admin only.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getSectionContext(id);
    if (!ctx) return jsonError(404, "Section not found");

    await requirePermission(req, "update", "section", { courseId: ctx.courseId });
    const data = sectionUpdateSchema.parse(await req.json());

    const updated = await prisma.section.update({ where: { id }, data });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "PATCH /api/sections/[id]");
  }
}

// ─── DELETE /api/sections/[id] ────────────────────────────────────────────────
// Delete a sub-module. Its lessons are moved back to ungrouped (FK SetNull),
// not deleted.
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getSectionContext(id);
    if (!ctx) return jsonError(404, "Section not found");

    await requirePermission(req, "delete", "section", { courseId: ctx.courseId });
    await prisma.section.delete({ where: { id } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/sections/[id]");
  }
}
