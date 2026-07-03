import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireCertOwner } from "@/lib/cert-config";
import { brandingKey, uploadCertAsset } from "@/utils/cert-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };
const MAX_BYTES = 2 * 1024 * 1024;

// ─── POST /api/courses/[id]/certificate/upload ────────────────────────────────
// Upload a branding asset (logo/signature) for the certificate. PNG only in
// Phase A (custom template files are added in Phase B). Returns the R2 key.
export async function POST(req: NextRequest, { params }: Params) {
  try {
    const { id: courseId } = await params;
    await requireCertOwner(req, courseId);
    const form = await req.formData();
    const file = form.get("file");
    const kind = form.get("kind");
    if (!(file instanceof File)) return jsonError(400, "Missing file");
    if (kind !== "logo" && kind !== "signature") return jsonError(400, "Invalid kind");
    if (file.type !== "image/png") return jsonError(400, "Only PNG images are allowed");
    if (file.size > MAX_BYTES) return jsonError(400, "File too large (max 2MB)");
    const key = brandingKey(courseId, kind, "png");
    await uploadCertAsset(key, Buffer.from(await file.arrayBuffer()), "image/png");
    return jsonOk({ key });
  } catch (error) {
    return handleApiError(error, "POST /api/courses/[id]/certificate/upload");
  }
}
