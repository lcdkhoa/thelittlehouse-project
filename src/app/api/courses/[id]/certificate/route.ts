import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { prisma } from "@/lib/prisma";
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
    return handleApiError(error, "GET /api/courses/[id]/certificate");
  }
}

// ─── PUT /api/courses/[id]/certificate ────────────────────────────────────────
// Upsert the course's certificate configuration.
export async function PUT(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const data = certConfigSchema.parse(await req.json());
    const saved = await prisma.courseCertConfig.upsert({
      where: { courseId },
      update: data,
      create: { courseId, ...data },
    });
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/certificate");
  }
}
