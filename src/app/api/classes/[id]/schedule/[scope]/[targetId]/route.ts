import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { setClassOverride } from "@/lib/class-schedule-write";
import type { LockScope } from "@/lib/module-gating";
import { classOverrideSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; scope: string; targetId: string }> };

const SCOPES: readonly LockScope[] = ["module", "section", "lesson"];

// ─── PUT /api/classes/[id]/schedule/[scope]/[targetId] ────────────────────────
// Set / clear this class's own window, due date and password for one item.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: classId, scope, targetId } = await params;
    if (!SCOPES.includes(scope as LockScope)) return jsonError(404, "Not found");
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "update", "class", { courseId });
    const body = classOverrideSchema.parse(await req.json());
    const result = await setClassOverride({
      classId,
      scope: scope as LockScope,
      targetId,
      actorId: ctx.user?.id ?? null,
      isAdmin: ctx.user?.role === "admin",
      ...body,
    });
    return jsonOk(result);
  } catch (error) {
    return handleApiError(error, "PUT /api/classes/[id]/schedule/[scope]/[targetId]", req);
  }
}
