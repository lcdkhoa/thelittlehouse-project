import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { resolveClassCourse } from "@/lib/class-route-guard";
import { getClassScheduleTree } from "@/lib/class-schedule-write";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/classes/[id]/schedule ───────────────────────────────────────────
// Course schedule + this class's overrides. Management data ⇒ guarded like a write
// (`read` is public in requirePermission). S4: courseId comes FROM the class.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: classId } = await params;
    const { courseId } = await resolveClassCourse(classId);
    await requirePermission(req, "update", "class", { courseId });
    return jsonOk(await getClassScheduleTree(classId));
  } catch (error) {
    return handleApiError(error, "GET /api/classes/[id]/schedule", req);
  }
}
