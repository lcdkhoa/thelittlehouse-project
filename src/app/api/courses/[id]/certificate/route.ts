import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { assertCertKeysForCourse, requireCertOwner } from "@/lib/cert-config";
import { prisma } from "@/lib/prisma";
import { recordCourseEdit } from "@/lib/course-edit-log";
import { certConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/certificate ────────────────────────────────────────
// The course's certificate configuration (null if never configured). Owner/admin
// + Ultra only.
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const config = await prisma.courseCertConfig.findUnique({ where: { courseId } });
    return jsonOk(config);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate", req);
  }
}

// ─── PUT /api/courses/[id]/certificate ────────────────────────────────────────
// Upsert the course's certificate configuration.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    const { user } = await requireCertOwner(req, courseId);
    const parsed = certConfigSchema.parse(await req.json());
    assertCertKeysForCourse(courseId, parsed);
    const { anchors, ...rest } = parsed;
    // Prisma requires Prisma.JsonNull (not JS null) to store SQL NULL in a Json
    // column; only include `anchors` when the client actually sent it.
    const payload = {
      ...rest,
      ...(anchors !== undefined
        ? { anchors: anchors === null ? Prisma.JsonNull : (anchors as Prisma.InputJsonValue) }
        : {}),
    };
    const saved = await prisma.courseCertConfig.upsert({
      where: { courseId },
      update: payload,
      create: { courseId, ...payload },
    });
    await recordCourseEdit({
      courseId,
      actor: { id: user.id, impersonatedBy: user.impersonatedBy },
      targetType: "COURSE",
      targetId: courseId,
      targetLabel: async () =>
        (await prisma.course.findUnique({ where: { id: courseId }, select: { title: true } }))
          ?.title,
      action: "UPDATE",
      fields: ["certificate"],
    });
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/certificate", req);
  }
}
