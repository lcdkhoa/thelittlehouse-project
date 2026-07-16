import type { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { bunnySignedThumbUrl } from "@/utils/bunny-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/media/video/library — distinct Bunny videos available to reuse when
// authoring a lesson, so a new lesson can reuse one instead of re-uploading.
// Teachers are strictly owner-scoped (a teacher never sees another teacher's
// uploads); admins bypass the scope and see every uploaded video.
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    if (user.role === "student") return jsonError(403, "You do not have permission");

    const rows = await prisma.lesson.findMany({
      where: {
        bunnyVideoId: { not: null },
        // Admin bypasses ownership (project rule); teachers see only their own.
        ...(user.role === "admin" ? {} : { module: { course: { ownerId: user.id } } }),
      },
      select: {
        bunnyVideoId: true,
        videoUrl: true,
        title: true,
        estimatedMinutes: true,
        updatedAt: true,
        module: { select: { course: { select: { title: true } } } },
      },
      orderBy: { updatedAt: "desc" },
      take: 300,
    });

    // Dedupe by bunnyVideoId (a video reused across lessons appears once).
    const seen = new Set<string>();
    const videos = [];
    for (const r of rows) {
      if (!r.bunnyVideoId || seen.has(r.bunnyVideoId)) continue;
      seen.add(r.bunnyVideoId);
      videos.push({
        bunnyVideoId: r.bunnyVideoId,
        url: r.videoUrl ?? "",
        title: r.title,
        courseTitle: r.module?.course?.title ?? "",
        thumbnailUrl: bunnySignedThumbUrl(r.bunnyVideoId),
        // So reusing a video carries its duration over instead of blanking it.
        durationMinutes: r.estimatedMinutes ?? null,
        updatedAt: r.updatedAt.toISOString(),
      });
      if (videos.length >= 100) break;
    }
    return jsonOk({ videos });
  } catch (error) {
    return handleApiError(error, "GET /api/media/video/library");
  }
}
