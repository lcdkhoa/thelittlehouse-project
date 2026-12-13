import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { isCourseTeacher, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFeatureValueForTier, getLimitForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { createMediaAsset, resolveOwnerId } from "@/lib/media-assets";
import { assertStorageWithin } from "@/lib/media-storage";
import { maxSourceHeight, resolutionLabel } from "@/lib/video-resolution";
import { bunnyHlsUrl, createBunnyVideo, signTusUpload } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createVideoBodySchema = z.object({
  title: z.string().trim().min(1).max(300),
  size: z.number().int().positive(),
  // Source video height in pixels, probed client-side (0 if unknown).
  sourceHeight: z.number().int().nonnegative().default(0),
  courseId: z.string().min(1).nullable().optional(),
});

// POST /api/media/video/create — provisions a Bunny video + signs a TUS upload
// for a teacher/admin. Size capped by video_upload_max_mb and resolution capped
// by video_upload_max_resolution, both on the course-OWNER tier (admin bypass).
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission to upload");

    const { title, size, sourceHeight, courseId } = createVideoBodySchema.parse(await req.json());

    let capMb: number;
    // Tallest source height this plan may upload. Derived from the resolved
    // enum by maxSourceHeight() — never a hardcoded `=== "4k"` (D-272): with
    // three brackets (1080p/1440p/4k) an equality check would reject exactly
    // the resolution the plan grants.
    let maxHeight: number;
    let resolutionValue = "1080p";
    let ownerTier: string | null = null;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
      maxHeight = Number.MAX_SAFE_INTEGER;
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
      // flips the column) reads as free, so it can't grant a larger cap / 4k.
      ownerTier = effectiveTier(course.owner?.tier, course.owner?.tierExpiresAt, new Date());
      capMb = await getLimitForTier(ownerTier, "video_upload_max_mb");
      resolutionValue = await getFeatureValueForTier(ownerTier, "video_upload_max_resolution");
      maxHeight = maxSourceHeight(resolutionValue);
    } else {
      // Library-page upload (no course): resolve on the actor's effective tier,
      // matching audio-upload-url for question-bank uploads (D-246).
      ownerTier = effectiveTier(user.tier, user.tierExpiresAt, new Date());
      capMb = await getLimitForTier(ownerTier, "video_upload_max_mb");
      resolutionValue = await getFeatureValueForTier(ownerTier, "video_upload_max_resolution");
      maxHeight = maxSourceHeight(resolutionValue);
    }

    if (capMb <= 0) return jsonError(403, "Video upload is not available on your plan");
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Video must be ${capMb} MB or smaller on your plan`);
    }
    // sourceHeight 0 = client could not probe it; don't block on unknown.
    if (sourceHeight > maxHeight) {
      return jsonError(
        403,
        `Your plan allows video up to ${resolutionLabel(resolutionValue)} — this file is ${sourceHeight}p`,
      );
    }

    // Total-storage quota (D-198), on the course-owner tier; admin bypasses.
    const ownerId = await resolveOwnerId(user, courseId ?? null);
    if (user.role !== "admin") {
      await assertStorageWithin({ ownerId, ownerTier, addBytes: size });
    }

    const { videoId, libraryId } = await createBunnyVideo(title);
    const { signature, expiration } = signTusUpload(videoId);
    // Register the upload so /teach/multimedia can track it (UPLOADING until the
    // status route sees Bunny finish encoding). URL derived from the id, not stored.
    const { id: assetId } = await createMediaAsset({
      kind: "VIDEO",
      provider: "BUNNY",
      bunnyVideoId: videoId,
      name: title,
      sizeBytes: size,
      status: "UPLOADING",
      actor: user,
      courseId: courseId ?? null,
    });
    // assetId lets the caller reference this new asset (e.g. the /teach/multimedia
    // replace flow) without re-resolving it by bunnyVideoId (D-198).
    return jsonOk({
      videoId,
      libraryId,
      signature,
      expiration,
      hlsUrl: bunnyHlsUrl(videoId),
      assetId,
    });
  } catch (error) {
    return handleApiError(error, "POST /api/media/video/create", req);
  }
}
