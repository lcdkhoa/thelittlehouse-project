import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { getLessonGate } from "@/lib/course-access";
import { discussionImageFolder } from "@/lib/discussion-image";
import { enforceRateLimit } from "@/lib/rate-limit";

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
// Lightweight image attach for discussion messages. Any authenticated user who
// can view the lesson (and whose module is not locked) may attach a single
// 2MB jpg/png/webp/gif image, rate-limited per user, under a server-built key.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    await enforceRateLimit(user.id, { name: "discussion-image", limit: 30, windowSec: 3600 });

    const formData = await req.formData();
    const lessonId = formData.get("lessonId");
    if (typeof lessonId !== "string" || lessonId.length === 0 || lessonId.length > 64) {
      return jsonError(400, "lessonId is required");
    }

    const gate = await getLessonGate(lessonId, user);
    if (!gate || !gate.canView) return jsonError(404, "Lesson not found");
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return jsonError(403, "This module is locked");

    const file = formData.get("file") as File | null;
    if (!file) return jsonError(400, "No file provided");
    if (!ALLOWED.has(file.type)) return jsonError(400, "Only JPG, PNG, WebP or GIF images allowed");
    if (file.size > MAX_BYTES) return jsonError(400, "Image too large (max 2MB)");

    const buffer = Buffer.from(await file.arrayBuffer());
    const dataURI = `data:${file.type};base64,${buffer.toString("base64")}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder: discussionImageFolder(user.id),
      resource_type: "image",
      public_id: `${Date.now()}-${randomUUID().slice(0, 8)}`,
      overwrite: false,
    });

    return jsonOk({ url: result.secure_url });
  } catch (error) {
    return handleApiError(error, "POST /api/discussion/upload-image", req);
  }
}
