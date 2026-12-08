import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { requireProctorOwner } from "@/lib/proctor-config";
import { proctorConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/proctor ────────────────────────────────────────────
// The course's proctoring config (null if never configured). Owner/admin only.
// NOT feature-gated: a downgraded owner must still be able to read — and then
// clear — a config they can no longer create.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireProctorOwner(req, courseId, { gate: false });
    const config = await prisma.courseProctorConfig.findUnique({ where: { courseId } });
    return jsonOk(config);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/proctor", req);
  }
}

// ─── PUT /api/courses/[id]/proctor ────────────────────────────────────────────
// Upsert the config. The quiz_proctoring gate (resolved on the OWNER's tier) runs
// ONLY when enabling — disabling is always allowed.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const body = proctorConfigSchema.parse(await req.json());
    const { user } = await requireProctorOwner(req, courseId, { gate: body.enabled });
    const saved = await prisma.courseProctorConfig.upsert({
      where: { courseId },
      update: body,
      create: { courseId, ...body },
    });
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { title: true },
    });
    try {
      await recordCourseEdit({
        courseId,
        actor: { id: user.id, impersonatedBy: user.impersonatedBy },
        targetType: "COURSE",
        targetId: courseId,
        targetLabel: course?.title ?? "",
        action: "UPDATE",
        fields: ["proctor"],
      });
    } catch {
      /* best-effort */
    }
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/proctor", req);
  }
}
