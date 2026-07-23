import { Prisma } from "@prisma/client";
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { getTenantDb } from "@/lib/tenant/db";
import { withTenant } from "@/lib/tenant/with-tenant";
import { certConfigSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/certificate ────────────────────────────────────────
// The course's certificate configuration (null if never configured). Owner/admin
// + Ultra only.
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const config = await getTenantDb().courseCertConfig.findUnique({ where: { courseId } });
    return jsonOk(config);
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate");
  }
}

// ─── PUT /api/courses/[id]/certificate ────────────────────────────────────────
// Upsert the course's certificate configuration.
async function PUT$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const { anchors, ...rest } = certConfigSchema.parse(await req.json());
    // Prisma requires Prisma.JsonNull (not JS null) to store SQL NULL in a Json
    // column; only include `anchors` when the client actually sent it.
    const payload = {
      ...rest,
      ...(anchors !== undefined
        ? { anchors: anchors === null ? Prisma.JsonNull : (anchors as Prisma.InputJsonValue) }
        : {}),
    };
    const saved = await getTenantDb().courseCertConfig.upsert({
      where: { courseId },
      update: payload,
      create: { courseId, ...payload },
    });
    return jsonOk(saved);
  } catch (error) {
    return handleApiError(error, "PUT /api/courses/[id]/certificate");
  }
}

export const GET = withTenant(GET$route);
export const PUT = withTenant(PUT$route);
