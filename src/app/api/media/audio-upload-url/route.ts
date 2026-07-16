import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLimit, getLimitForTier } from "@/lib/entitlements";
import { buildAudioKey, presignAudioPut, publicUrlFor } from "@/utils/cloudflare-bucket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Allowed audio MIME types → canonical file extension.
const AUDIO_MIME_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/ogg": "ogg",
};

const bodySchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  courseId: z.string().min(1).nullable().optional(),
});

// ─── POST /api/media/audio-upload-url ─────────────────────────────────────────
// Returns a presigned R2 PUT URL for a teacher/admin audio upload (D-192). Size
// capped by audio_upload_max_mb on the course-OWNER tier (course-scoped upload)
// or the actor tier (question-bank upload); admin bypasses. The client PUTs the
// file directly to `uploadUrl`, then persists `publicUrl` to the lesson/quiz.
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission to upload");

    const { contentType, size, courseId } = bodySchema.parse(await req.json());

    const ext = AUDIO_MIME_EXT[contentType.toLowerCase()];
    if (!ext) return jsonError(400, "Only audio files (mp3, m4a, wav, ogg) are allowed");

    // Cap on the course-owner tier for course uploads; actor tier for bank uploads.
    let capMb: number;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
    } else if (courseId) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true } } },
      });
      if (!course) return jsonError(404, "Course not found");
      capMb = await getLimitForTier(course.owner?.tier, "audio_upload_max_mb");
    } else {
      capMb = await getLimit(req, "audio_upload_max_mb");
    }
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Audio must be ${capMb} MB or smaller on your plan`);
    }

    const key = buildAudioKey({ courseId: courseId ?? undefined, userId: user.id, ext });
    const uploadUrl = await presignAudioPut(key, contentType);
    return jsonOk({ uploadUrl, publicUrl: publicUrlFor(key), key });
  } catch (error) {
    return handleApiError(error, "POST /api/media/audio-upload-url");
  }
}
