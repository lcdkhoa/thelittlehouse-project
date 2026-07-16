import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getFeatureValueForTier, getLimitForTier } from "@/lib/entitlements";
import { bunnyHlsUrl, createBunnyVideo, signTusUpload } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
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

    const { title, size, sourceHeight, courseId } = bodySchema.parse(await req.json());

    let capMb: number;
    let allow4k: boolean;
    if (user.role === "admin") {
      capMb = Number.MAX_SAFE_INTEGER;
      allow4k = true;
    } else {
      if (!courseId) return jsonError(400, "Missing courseId");
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { owner: { select: { tier: true } } },
      });
      if (!course) return jsonError(404, "Course not found");
      const tier = course.owner?.tier;
      capMb = await getLimitForTier(tier, "video_upload_max_mb");
      allow4k = (await getFeatureValueForTier(tier, "video_upload_max_resolution")) === "4k";
    }

    if (capMb <= 0) return jsonError(403, "Video upload is not available on your plan");
    if (size > capMb * 1024 * 1024) {
      return jsonError(413, `Video must be ${capMb} MB or smaller on your plan`);
    }
    if (sourceHeight > 1080 && !allow4k) {
      return jsonError(403, "4K upload requires a higher plan");
    }

    const { videoId, libraryId } = await createBunnyVideo(title);
    const { signature, expiration } = signTusUpload(videoId);
    return jsonOk({ videoId, libraryId, signature, expiration, hlsUrl: bunnyHlsUrl(videoId) });
  } catch (error) {
    return handleApiError(error, "POST /api/media/video/create");
  }
}
