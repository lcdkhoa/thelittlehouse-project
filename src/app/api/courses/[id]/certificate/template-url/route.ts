import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { getCertAssetUrl } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── GET /api/courses/[id]/certificate/template-url?key=... ────────────────────
// Returns a short-lived presigned URL for an uploaded custom-template asset so
// the anchor editor can render it. Owner/admin + Ultra only. The key must belong
// to this course's certs/templates path (prevents reading arbitrary objects).
async function GET$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const key = req.nextUrl.searchParams.get("key");
    if (!key || !key.startsWith(`certs/templates/${courseId}/`)) {
      return jsonError(400, "Invalid key");
    }
    const url = await getCertAssetUrl(key);
    if (!url) return jsonError(404, "Template not found");
    return jsonOk({ url });
  } catch (error) {
    return handleApiError(error, "GET /api/courses/[id]/certificate/template-url");
  }
}

export const GET = withTenant(GET$route);
