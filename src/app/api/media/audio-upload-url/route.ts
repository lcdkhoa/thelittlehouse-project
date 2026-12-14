import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLimit, getLimitForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { createMediaAsset, resolveOwnerId } from "@/lib/media-assets";
import { assertStorageWithin } from "@/lib/media-storage";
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

const audioUploadUrlBodySchema = z.object({
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().trim().min(1),
  size: z.number().int().positive(),
  courseId: z.string().min(1).nullable().optional(),
  // Độ dài do CLIENT đo (`probeAudioDuration`). Là GỢI Ý, không phải sự thật: nó chỉ
  // để hiện ra và để chặn sớm theo độ dài. Đường ASR ghi đè bằng số của model
  // (`transcription_info.duration`). Trần 24 giờ chỉ để chặn giá trị vô lý.
  durationSec: z
    .number()
    .positive()
    .max(24 * 60 * 60)
    .nullable()
    .optional(),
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

    const { fileName, contentType, size, courseId, durationSec } = audioUploadUrlBodySchema.parse(
      await req.json(),
    );

    const ext = AUDIO_MIME_EXT[contentType.toLowerCase()];
    if (!ext) return jsonError(400, "Only audio files (mp3, m4a, wav, ogg) are allowed");

    // Cap on the course-owner tier for course uploads; actor tier for bank uploads.
    let capMb: number;
    let ownerTier: string | null = null;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
    } else if (courseId) {
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true, tierExpiresAt: true } } },
      });
      if (!course) return jsonError(404, "Course not found");

      const isTeacher = await isCourseTeacher(user.id, courseId);
      if (!isTeacher) {
        return jsonError(403, "You do not have permission for this course");
      }
      // Effective tier: a paid tier that has expired (before the daily cron
      // flips the column) reads as free, so it can't grant a larger cap.
      ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      capMb = await getLimitForTier(ownerTier, "audio_upload_max_mb");
    } else {
      ownerTier = effectiveTier(user.tier, user.tierExpiresAt, new Date());
      capMb = await getLimit(req, "audio_upload_max_mb");
    }
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Audio must be ${capMb} MB or smaller on your plan`);
    }

    // Total-storage quota (D-198), on the resolved owner tier; admin bypasses.
    const ownerId = await resolveOwnerId(user, courseId ?? null);
    if (user.role !== "admin") {
      await assertStorageWithin({ ownerId, ownerTier, addBytes: size });
    }

    const key = buildAudioKey({ courseId: courseId ?? undefined, userId: user.id, ext });
    const uploadUrl = await presignAudioPut(key, contentType);
    const publicUrl = publicUrlFor(key);
    // Register the upload (UPLOADING — the client PUTs directly to R2; Phase 1 has
    // no completion ping, which is acceptable, spec §5).
    const { id: assetId } = await createMediaAsset({
      kind: "AUDIO",
      provider: "R2",
      url: publicUrl,
      providerKey: key,
      name: fileName,
      sizeBytes: size,
      // Ghi độ dài NGAY lúc tạo row, không chờ bước hoàn tất: nếu cú ping hoàn tất
      // bị trượt thì ta vẫn còn con số để hiện ra và để chặn theo độ dài.
      durationSec: durationSec ?? null,
      status: "UPLOADING",
      actor: user,
      courseId: courseId ?? null,
    });
    return jsonOk({ uploadUrl, publicUrl, key, assetId });
  } catch (error) {
    return handleApiError(error, "POST /api/media/audio-upload-url", req);
  }
}
