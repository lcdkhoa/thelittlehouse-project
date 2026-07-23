import type { NextRequest } from "next/server";
import { withTenant } from "@/lib/tenant/with-tenant";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { brandingKey, templateKey, uploadCertAsset } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const BRANDING_MAX = 2 * 1024 * 1024;
const TEMPLATE_MAX = 10 * 1024 * 1024;
const TEMPLATE_TYPES: Record<string, { ext: string; type: "image" | "pdf" }> = {
  "image/png": { ext: "png", type: "image" },
  "image/jpeg": { ext: "jpg", type: "image" },
  "application/pdf": { ext: "pdf", type: "pdf" },
};

// ─── POST /api/courses/[id]/certificate/upload ────────────────────────────────
// Upload a certificate asset. `kind`:
//   - "logo" | "signature": branding PNG (built-in templates), max 2MB → { key }
//   - "template": custom template PNG/JPG/PDF (advanced mode), max 10MB
//                 → { key, type: "image" | "pdf" }
async function POST$route(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const form = await req.formData();
    const file = form.get("file");
    const kind = form.get("kind");
    if (!(file instanceof File)) return jsonError(400, "Missing file");

    if (kind === "template") {
      const meta = TEMPLATE_TYPES[file.type];
      if (!meta) return jsonError(400, "Only PNG, JPG, or PDF templates are allowed");
      if (file.size > TEMPLATE_MAX) return jsonError(400, "File too large (max 10MB)");
      const key = templateKey(courseId, meta.ext);
      await uploadCertAsset(key, Buffer.from(await file.arrayBuffer()), file.type);
      return jsonOk({ key, type: meta.type });
    }

    if (kind === "logo" || kind === "signature") {
      if (file.type !== "image/png") return jsonError(400, "Only PNG images are allowed");
      if (file.size > BRANDING_MAX) return jsonError(400, "File too large (max 2MB)");
      const key = brandingKey(courseId, kind, "png");
      await uploadCertAsset(key, Buffer.from(await file.arrayBuffer()), "image/png");
      return jsonOk({ key });
    }

    return jsonError(400, "Invalid kind");
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/upload");
  }
}

export const POST = withTenant(POST$route);
