import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { resolveLockWrite } from "@/lib/access-lock-write";
import { requirePermission } from "@/lib/auth";
import { getSectionContext } from "@/lib/course-access";
import { prisma } from "@/lib/prisma";
import { changedFields, isReorderOnly, recordCourseEdit } from "@/lib/course-edit-log";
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

    const perm = await requirePermission(req, "update", "section", { courseId: ctx.courseId });
    const parsed = sectionUpdateSchema.parse(await req.json());
    const { password, availableFrom, availableUntil, ...rest } = parsed;

    const reorder = isReorderOnly(parsed as Record<string, unknown>);
    const diffKeys = reorder
      ? []
      : Object.keys(parsed).filter(
          (k) => k !== "password" && parsed[k as keyof typeof parsed] !== undefined,
        );
    const existingForDiff =
      diffKeys.length > 0
        ? await prisma.section.findUnique({
            where: { id },
            select: Object.fromEntries(diffKeys.map((k) => [k, true])),
          })
        : null;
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
    if (perm?.user) {
      if (reorder) {
        const course = await prisma.course.findUnique({
          where: { id: ctx.courseId },
          select: { title: true },
        });
        try {
          await recordCourseEdit({
            courseId: ctx.courseId,
            actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
            targetType: "COURSE",
            targetId: ctx.courseId,
            targetLabel: course?.title ?? "",
            action: "REORDER",
            fields: [],
          });
        } catch {
          /* best-effort */
        }
      } else {
        const fields = changedFields(
          (existingForDiff ?? {}) as Record<string, unknown>,
          parsed as Record<string, unknown>,
        );
        if (password !== undefined && !fields.includes("password")) {
          fields.push("password");
        }
        if (fields.length > 0) {
          try {
            await recordCourseEdit({
              courseId: ctx.courseId,
              actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
              targetType: "SECTION",
              targetId: id,
              targetLabel: updated.title,
              action: "UPDATE",
              fields,
            });
          } catch {
            /* best-effort */
          }
        }
      }
    }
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

    const perm = await requirePermission(req, "delete", "section", { courseId: ctx.courseId });
    const sec = await prisma.section.findUnique({ where: { id }, select: { title: true } });
    await prisma.section.delete({ where: { id } });
    if (perm?.user) {
      try {
        await recordCourseEdit({
          courseId: ctx.courseId,
          actor: { id: perm.user.id, impersonatedBy: perm.user.impersonatedBy },
          targetType: "SECTION",
          targetId: id,
          targetLabel: sec?.title ?? "",
          action: "DELETE",
        });
      } catch {
        /* best-effort */
      }
    }
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/sections/[id]", req);
  }
}
