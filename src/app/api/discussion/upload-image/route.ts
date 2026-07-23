import { v2 as cloudinary } from "cloudinary";
import { withTenant } from "@/lib/tenant/with-tenant";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_BYTES = 2 * 1024 * 1024; // 2MB — chat-light, not a media library (D-89/A5)

// ─── POST /api/discussion/upload-image ────────────────────────────────────────
// Lightweight image attach for discussion messages. Unlike the teacher content
// uploader, ANY authenticated user (incl. students) may attach a single small
// image to ask a question. Constrained to a 2MB jpg/png/webp/gif. The message
// POST enforces lesson gating; this endpoint only requires auth.
async function POST$route(req: NextRequest) {
  try {
    await requireAuth(req);

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return jsonError(400, "No file provided");
    if (!ALLOWED.has(file.type)) return jsonError(400, "Only JPG, PNG, WebP or GIF images allowed");
    if (file.size > MAX_BYTES) return jsonError(400, "Image too large (max 2MB)");

    const buffer = Buffer.from(await file.arrayBuffer());
    const dataURI = `data:${file.type};base64,${buffer.toString("base64")}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: "discussion",
      resource_type: "image",
      public_id: `${Date.now()}-${file.name.replace(/\.[^/.]+$/, "").replace(/\s+/g, "-")}`,
      overwrite: false,
    });

    return jsonOk({ url: result.secure_url });
  } catch (error) {
    return handleApiError(error, "POST /api/discussion/upload-image");
  }
}

export const POST = withTenant(POST$route);
