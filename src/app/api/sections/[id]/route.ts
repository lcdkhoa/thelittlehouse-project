import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { requirePermission } from "@/lib/auth";
import { getSectionContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { sectionUpdateSchema } from "@/lib/validation";
import { serializeLockable } from "@/utils/get-course";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── PATCH /api/sections/[id] ─────────────────────────────────────────────────
// Rename / reorder / lock (D-410) a sub-module. Owner/admin only.
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const ctx = await getSectionContext(id);
    if (!ctx) return jsonError(404, "Section not found");

    await requirePermission(req, "update", "section", { courseId: ctx.courseId });
    const { password, availableFrom, availableUntil, ...rest } = sectionUpdateSchema.parse(
      await req.json(),
    );
    const lockData = await resolveLockWrite(
      { password, availableFrom, availableUntil },
      {
        ownerTier: ctx.ownerTier,
        loadCurrent: () =>
          prisma.section.findUnique({
            where: { id },
            select: { availableFrom: true, availableUntil: true },
          }),
      },
    );

    const updated = await prisma.section.update({ where: { id }, data: { ...rest, ...lockData } });
    return jsonOk(serializeLockable(updated));
  } catch (error) {
    return handleApiError(error, "PATCH /api/sections/[id]", req);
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
    return handleApiError(error, "DELETE /api/sections/[id]", req);
  }
}
