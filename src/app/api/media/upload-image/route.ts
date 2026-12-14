import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { IMAGE_MAX_BYTES } from "@/lib/image-compress";
import { createMediaAsset, resolveOwnerId } from "@/lib/media-assets";
import { assertStorageWithin } from "@/lib/media-storage";
import { effectiveTier } from "@/lib/subscription-core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ─── POST /api/media/upload-image ─────────────────────────────────────────────
// Authenticated image upload (teacher/admin) to Cloudinary under `courses/`.
// Accepts multipart/form-data with a `file` field. Returns { url, publicId, width, height }.
// (Recreated from the retired /api/learning/upload-image, now RBAC-guarded.)
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission to upload");

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    if (!file) return jsonError(400, "No file provided");
    if (!file.type.startsWith("image/")) return jsonError(400, "Only image files are allowed");
    // Cap size before buffering + base64-encoding into memory (15 MB limit).
    // Client đã nén trước khi gửi; đây là chốt cuối.
    if (file.size > IMAGE_MAX_BYTES) return jsonError(413, "errors.field.imageTooLarge");

    // Total-storage quota (D-198). Image uploads carry no courseId, so the owner
    // is the actor (spec §5 "Known gap"); admin bypasses.
    if (user.role !== "admin") {
      const ownerId = await resolveOwnerId(user, null);
      await assertStorageWithin({
        ownerId,
        ownerTier: effectiveTier(user.tier, user.tierExpiresAt, new Date()),
        addBytes: file.size,
      });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const dataURI = `data:${file.type};base64,${buffer.toString("base64")}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: "courses",
      resource_type: "image",
      public_id: `${Date.now()}-${randomUUID().slice(0, 8)}`,
      overwrite: false,
    });

    // Register the upload (READY — server-side upload knows all fields). The
    // Cloudinary public_id is finally persisted (providerKey) so the image is
    // deletable — the first delete path for images (D-198).
    await createMediaAsset({
      kind: "IMAGE",
      provider: "CLOUDINARY",
      url: result.secure_url,
      providerKey: result.public_id,
      name: file.name,
      sizeBytes: file.size,
      width: result.width,
      height: result.height,
      status: "READY",
      actor: user,
      courseId: null,
    });

    return jsonOk({
      url: result.secure_url,
      publicId: result.public_id,
      width: result.width,
      height: result.height,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/media/upload-image", req);
  }
}
