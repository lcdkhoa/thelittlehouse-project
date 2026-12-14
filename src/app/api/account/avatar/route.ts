import { v2 as cloudinary } from "cloudinary";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { enforceRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SIZE_BYTES = 1 * 1024 * 1024; // 1 MB

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ─── POST /api/account/avatar ─────────────────────────────────────────────────
// Upload a new avatar for the authenticated user. Accepts multipart/form-data
// with a `file` field (image/*, max 5 MB). Saves to Cloudinary under `avatars/`
// and writes the resulting URL back to user.image.
export async function POST(req: NextRequest) {
  try {
    const authUser = await requireAuth(req);
    await enforceRateLimit(authUser.id, { name: "account-avatar", limit: 10, windowSec: 3600 });

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return jsonError(400, "No file provided");
    if (!file.type.startsWith("image/")) return jsonError(400, "Only image files are allowed");
    if (file.size > MAX_SIZE_BYTES) return jsonError(400, "File size must be 1 MB or less");

    const buffer = Buffer.from(await file.arrayBuffer());
    const dataURI = `data:${file.type};base64,${buffer.toString("base64")}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: "avatars",
      resource_type: "image",
      public_id: `${authUser.id}-${Date.now()}`,
      overwrite: true,
      transformation: [{ width: 400, height: 400, crop: "fill", gravity: "face" }],
    });

    // Update using Better Auth API to invalidate/update session cache (Redis)
    await auth.api.updateUser({
      body: { image: result.secure_url },
      headers: req.headers,
    });

    return jsonOk({ url: result.secure_url });
  } catch (error) {
    return handleApiError(error, "POST /api/account/avatar", req);
  }
}
