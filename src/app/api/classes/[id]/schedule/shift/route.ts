import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { shiftClassSchedule } from "@/lib/class-schedule-write";
import { classScheduleShiftSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/classes/[id]/schedule/shift ────────────────────────────────────
// Class dates = course dates + N days for every dated item (P3-4).
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    const ctx = await requirePermission(req, "update", "class", { courseId });
    const { days } = classScheduleShiftSchema.parse(await req.json());
    return jsonOk(
      await shiftClassSchedule({
        classId,
        days,
        actorId: ctx.user?.id ?? null,
        isAdmin: ctx.user?.role === "admin",
      }),
    );
  } catch (error) {
    return handleApiError(error, "POST /api/classes/[id]/schedule/shift", req);
  }
}
